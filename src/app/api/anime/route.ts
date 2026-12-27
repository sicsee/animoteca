import { NextResponse } from "next/server";
import { AnilistError, searchAnilistAnime, type AnilistAnime } from "@/lib/anilist";
import {
  addAnimeByAnilistId,
  addAnimeByTmdb,
  anilistErrorStatus,
  InvalidEntryDateRangeError,
  normalizeAnilistAnime,
  type AnimeRegistrationInput,
} from "@/lib/anime-catalog-service";
import { isAnimeListStatus } from "@/lib/anime-status";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";

async function userId() {
  const { data, error } = await auth.getSession();
  return error ? null : data?.user?.id ?? null;
}

function catalogResult(anime: AnilistAnime) {
  const normalized = normalizeAnilistAnime(anime);
  return {
    anilistId: normalized.anilistId,
    kind: normalized.format === "MOVIE" ? ("MOVIE" as const) : ("SERIES" as const),
    title: normalized.displayTitle,
    originalTitle: normalized.titleNative ?? normalized.titleRomaji,
    overview: normalized.description,
    coverImageUrl: normalized.coverImageUrl,
    bannerImageUrl: normalized.bannerImageUrl,
    format: normalized.format,
    seasonYear: normalized.seasonYear,
    releaseDate: normalized.startDate?.toISOString() ?? null,
    averageScore: normalized.averageScore,
    episodeCount: normalized.episodeCount,
    genres: normalized.genres,
  };
}

// A busca do AniList com query vazia retorna [] (sem trending na lib), então
// a tela inicial do Descobrir monta sugestões a partir de títulos populares,
// pegando o melhor resultado de cada busca (cacheadas por 5 min na lib).
const SUGGESTION_TITLES = [
  "Frieren",
  "Jujutsu Kaisen",
  "One Piece",
  "Shingeki no Kyojin",
  "Kimetsu no Yaiba",
  "Spy x Family",
  "Chainsaw Man",
  "Vinland Saga",
];

async function suggestedAnime(): Promise<AnilistAnime[]> {
  // Concorrência 2, não 8 de uma vez: medido em 2026-12-27, disparar
  // as 8 buscas em paralelo tomou 429 de burst em 2 delas mesmo com
  // cota sobrando na janela, e o Descobrir abria faltando sugestões.
  const settled: Array<PromiseSettledResult<AnilistAnime[]>> = [];
  for (let index = 0; index < SUGGESTION_TITLES.length; index += 2) {
    settled.push(
      ...(await Promise.allSettled(
        SUGGESTION_TITLES.slice(index, index + 2).map((title) =>
          searchAnilistAnime(title, 1, 1),
        ),
      )),
    );
  }
  const results: AnilistAnime[] = [];
  const seen = new Set<number>();
  let firstError: unknown = null;
  for (const item of settled) {
    if (item.status === "rejected") {
      firstError ??= item.reason;
      continue;
    }
    const [best] = item.value;
    if (best && !seen.has(best.anilistId)) {
      seen.add(best.anilistId);
      results.push(best);
    }
  }
  if (results.length === 0 && firstError) throw firstError;
  return results;
}

function anilistErrorResponse(error: unknown) {
  const status = anilistErrorStatus(error);
  const message =
    error instanceof AnilistError
      ? error.message
      : "O catálogo do AniList não respondeu. Tente novamente em instantes.";
  if (status === 429) {
    return NextResponse.json(
      {
        error: "ANILIST_RATE_LIMITED",
        message,
        retryAfterSeconds:
          error instanceof AnilistError ? error.retryAfterSeconds ?? null : null,
        results: [],
      },
      { status: 429 },
    );
  }
  if (status === 404) {
    return NextResponse.json(
      { error: "ANIME_NOT_FOUND", message, results: [] },
      { status: 404 },
    );
  }
  return NextResponse.json(
    { error: "CATALOG_UNAVAILABLE", message, results: [] },
    { status: 503 },
  );
}

export async function GET(request: Request) {
  if (!(await userId())) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const query = params.get("q")?.trim() ?? "";
  const page = Math.max(1, Math.floor(Number(params.get("page"))) || 1);
  try {
    const results = query
      ? await searchAnilistAnime(query, page, 24)
      : await suggestedAnime();
    return NextResponse.json({ results: results.map(catalogResult) });
  } catch (error) {
    return anilistErrorResponse(error);
  }
}

const REVIEW_MAX_LENGTH = 2000;
const MAX_PROFILES_PER_REGISTRATION = 50;

function invalidInput(error: string, message: string) {
  return NextResponse.json({ error, message }, { status: 400 });
}

/** Data opcional do cadastro: ausente/null = não informada (automática). */
function parseOptionalDate(value: unknown): Date | undefined | "invalid" {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || !value.trim()) return "invalid";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "invalid" : date;
}

/**
 * POST /api/anime — adiciona um anime do catálogo para um ou mais perfis
 * da conta (registro conjunto "vimos juntos").
 *
 * Body: { anilistId } ou { tmdbId, kind }, mais:
 * - profileIds: string[] (ou profileId único, legado; os dois podem vir
 *   juntos e são unidos sem duplicar);
 * - status: um dos 5 status (default WATCHLIST);
 * - rating?: número 0–10 com até 1 casa decimal;
 * - review?: texto de até 2000 caracteres;
 * - isFavorite?: boolean;
 * - startedAt?/completedAt?: datas ISO.
 * Campos opcionais ausentes/null/vazios significam "não informado" e não
 * sobrescrevem registros existentes (ver preservação no catalog service).
 *
 * Resposta: { anime, entry, entries: [{ profileId, outcome:
 * "created"|"updated"|"preserved", alreadyInLibrary, entry, rating }],
 * alreadyInLibrary (true só se todos os perfis já tinham o anime),
 * episodesSynced }. 201 quando algum registro foi criado, senão 200.
 */
export async function POST(request: Request) {
  const ownerId = await userId();
  if (!ownerId) {
    return NextResponse.json(
      { error: "UNAUTHENTICATED", message: "Entre na sua conta para adicionar animes." },
      { status: 401 },
    );
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return invalidInput("INVALID_INPUT", "Dados inválidos para adicionar o anime.");
  }

  // Perfis: profileIds[] novo + profileId único legado.
  if (
    body.profileIds !== undefined &&
    (!Array.isArray(body.profileIds) ||
      body.profileIds.some(
        (id: unknown) => typeof id !== "string" || !id.trim(),
      ))
  ) {
    return invalidInput(
      "INVALID_INPUT",
      "Selecione ao menos um perfil válido para registrar o anime.",
    );
  }
  if (body.profileId !== undefined && typeof body.profileId !== "string") {
    return invalidInput(
      "INVALID_INPUT",
      "Selecione ao menos um perfil válido para registrar o anime.",
    );
  }
  const profileIds = Array.from(
    new Set<string>([
      ...((body.profileIds as string[] | undefined) ?? []),
      ...(typeof body.profileId === "string" && body.profileId.trim()
        ? [body.profileId]
        : []),
    ]),
  );
  if (profileIds.length === 0 || profileIds.length > MAX_PROFILES_PER_REGISTRATION) {
    return invalidInput(
      "INVALID_INPUT",
      "Selecione ao menos um perfil válido para registrar o anime.",
    );
  }

  if (body.status !== undefined && !isAnimeListStatus(body.status)) {
    return invalidInput("INVALID_STATUS", "Status inválido.");
  }
  const status = isAnimeListStatus(body.status) ? body.status : "WATCHLIST";

  // Campos opcionais do cadastro: só entram valores explicitamente enviados.
  const registration: AnimeRegistrationInput = {};
  if (body.rating !== undefined && body.rating !== null) {
    const rating = body.rating;
    if (
      typeof rating !== "number" ||
      !Number.isFinite(rating) ||
      rating < 0 ||
      rating > 10 ||
      Math.abs(rating * 10 - Math.round(rating * 10)) > 1e-9
    ) {
      return invalidInput(
        "INVALID_RATING",
        "Nota inválida: use um valor de 0 a 10, com no máximo uma casa decimal.",
      );
    }
    registration.rating = Math.round(rating * 10) / 10;
  }
  if (body.review !== undefined && body.review !== null) {
    if (typeof body.review !== "string" || body.review.trim().length > REVIEW_MAX_LENGTH) {
      return invalidInput(
        "INVALID_REVIEW",
        `O comentário deve ter no máximo ${REVIEW_MAX_LENGTH} caracteres.`,
      );
    }
    const review = body.review.trim();
    if (review) registration.review = review;
  }
  if (body.isFavorite !== undefined && body.isFavorite !== null) {
    if (typeof body.isFavorite !== "boolean") {
      return invalidInput("INVALID_INPUT", "O campo de favorito deve ser verdadeiro ou falso.");
    }
    registration.isFavorite = body.isFavorite;
  }
  const startedAt = parseOptionalDate(body.startedAt);
  const completedAt = parseOptionalDate(body.completedAt);
  if (startedAt === "invalid" || completedAt === "invalid") {
    return invalidInput(
      "INVALID_DATE",
      "Data inválida. Confira as datas de início e conclusão.",
    );
  }
  if (startedAt && completedAt && completedAt < startedAt) {
    return invalidInput(
      "INVALID_DATE_RANGE",
      "A data de conclusão não pode ser anterior à data de início.",
    );
  }
  if (startedAt) registration.startedAt = startedAt;
  if (completedAt) registration.completedAt = completedAt;

  // Todos os perfis precisam pertencer à conta; a resposta não revela
  // qual deles falhou (nem se ele existe em outra conta).
  const ownedProfiles = await prisma.profile.findMany({
    where: { id: { in: profileIds }, userId: ownerId },
    select: { id: true },
  });
  if (ownedProfiles.length !== profileIds.length) {
    return NextResponse.json(
      {
        error: "PROFILE_NOT_FOUND",
        message: "Um dos perfis selecionados não foi encontrado nesta conta.",
      },
      { status: 404 },
    );
  }

  function saveErrorResponse(error: unknown) {
    if (error instanceof InvalidEntryDateRangeError) {
      return invalidInput("INVALID_DATE_RANGE", error.message);
    }
    return NextResponse.json(
      {
        error: "ANIME_SAVE_FAILED",
        message: "Não foi possível adicionar este anime. Tente novamente.",
      },
      { status: 502 },
    );
  }

  // Fluxo principal: AniList (com match conservador para TMDB no service).
  if (body.anilistId !== undefined && body.anilistId !== null) {
    const anilistId = Number(body.anilistId);
    if (!Number.isInteger(anilistId) || anilistId <= 0) {
      return invalidInput("INVALID_INPUT", "Anime inválido.");
    }
    try {
      const result = await addAnimeByAnilistId({
        anilistId,
        profileIds,
        status,
        registration,
      });
      return NextResponse.json(result, {
        status: result.entries.some((item) => item.outcome === "created")
          ? 201
          : 200,
      });
    } catch (error) {
      if (error instanceof AnilistError) return anilistErrorResponse(error);
      return saveErrorResponse(error);
    }
  }

  // Fluxo legado: TMDB direto (prévia /anime/tmdb/[tmdbId]).
  const tmdbId = Number(body.tmdbId);
  const kind = body.kind;
  if (!Number.isInteger(tmdbId) || tmdbId <= 0 || !["SERIES", "MOVIE"].includes(kind)) {
    return invalidInput("INVALID_INPUT", "Anime inválido.");
  }
  try {
    const result = await addAnimeByTmdb({
      tmdbId,
      kind,
      profileIds,
      status,
      registration,
    });
    return NextResponse.json(result, {
      status: result.entries.some((item) => item.outcome === "created")
        ? 201
        : 200,
    });
  } catch (error) {
    return saveErrorResponse(error);
  }
}
