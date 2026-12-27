import "server-only";

import { AnilistError, getAnilistAnime, type AnilistAnime } from "@/lib/anilist";
import {
  resolveEntryDates,
  type AnimeListStatusValue,
} from "@/lib/anime-status";
import {
  findTmdbMatchForAnilist,
  type TmdbMatchCandidate,
} from "@/lib/anime-matching";
import { prisma } from "@/lib/db";
import { getMovieDetails, getTvDetails, getTvSeasonDetails } from "@/lib/tmdb";
import { computeEpisodeProgress } from "@/lib/episode-progress";

/**
 * Service de catálogo: AniList é a fonte principal e o TMDB é complemento
 * (sinopse em pt-BR, pôster/backdrop e temporadas/episódios quando há
 * correspondência confiável — ver anime-matching.ts).
 *
 * A normalização abaixo lê o AnilistAnime de forma defensiva (aceita tanto
 * os campos achatados do schema quanto objetos aninhados no estilo da API
 * do AniList), para o service não quebrar se a lib ajustar nomes internos.
 */

export type NormalizedAnilistAnime = {
  anilistId: number;
  malId: number | null;
  displayTitle: string;
  titleRomaji: string | null;
  titleEnglish: string | null;
  titleNative: string | null;
  description: string | null;
  format: string | null;
  releaseStatus: string | null;
  season: string | null;
  seasonYear: number | null;
  startDate: Date | null;
  episodeCount: number | null;
  durationMinutes: number | null;
  genres: string[];
  tags: string[];
  studios: string[];
  averageScore: number | null;
  popularity: number | null;
  coverImageUrl: string | null;
  bannerImageUrl: string | null;
  nextAiringEpisodeNumber: number | null;
  nextAiringAt: Date | null;
};

type RecordLike = Record<string, unknown>;

function asRecord(value: unknown): RecordLike {
  return value && typeof value === "object" ? (value as RecordLike) : {};
}

function pickString(source: RecordLike, keys: string[]): string | null {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function pickNumber(source: RecordLike, keys: string[]): number | null {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return null;
}

function pickDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "number" && Number.isFinite(value)) {
    // AniList usa epoch em segundos para airingAt; aceita ms também.
    const ms = value < 1e12 ? value * 1000 : value;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === "string") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const record = asRecord(value);
  const year = pickNumber(record, ["year"]);
  if (year) {
    const month = pickNumber(record, ["month"]) ?? 1;
    const day = pickNumber(record, ["day"]) ?? 1;
    return new Date(Date.UTC(year, month - 1, day));
  }
  return null;
}

function pickNames(value: unknown): string[] {
  const record = asRecord(value);
  const list = Array.isArray(value)
    ? value
    : Array.isArray(record.nodes)
      ? record.nodes
      : Array.isArray(record.edges)
        ? record.edges.map((edge) => asRecord(edge).node ?? edge)
        : [];
  const names: string[] = [];
  for (const item of list) {
    if (typeof item === "string" && item.trim()) names.push(item.trim());
    else {
      const name = pickString(asRecord(item), ["name"]);
      if (name) names.push(name);
    }
  }
  return Array.from(new Set(names));
}

function stripHtml(value: string | null): string | null {
  if (!value) return null;
  const text = value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .trim();
  return text || null;
}

const ANIME_FORMATS = ["TV", "TV_SHORT", "MOVIE", "SPECIAL", "OVA", "ONA", "MUSIC"];
const RELEASE_STATUSES = ["FINISHED", "RELEASING", "NOT_YET_RELEASED", "CANCELLED", "HIATUS"];
const SEASONS = ["WINTER", "SPRING", "SUMMER", "FALL"];

function pickEnum(value: string | null, allowed: string[]): string | null {
  if (!value) return null;
  const normalized = value.trim().toUpperCase().replace(/[\s-]+/g, "_");
  return allowed.includes(normalized) ? normalized : null;
}

export function normalizeAnilistAnime(
  anime: AnilistAnime,
  fallbackId?: number,
): NormalizedAnilistAnime {
  const source = asRecord(anime);
  const titleRecord = asRecord(source.title);
  const coverRecord = asRecord(source.coverImage);
  const nextAiring = asRecord(source.nextAiringEpisode);

  const titleRomaji =
    pickString(source, ["titleRomaji", "romaji"]) ?? pickString(titleRecord, ["romaji"]);
  const titleEnglish =
    pickString(source, ["titleEnglish", "english"]) ?? pickString(titleRecord, ["english"]);
  const titleNative =
    pickString(source, ["titleNative", "native"]) ?? pickString(titleRecord, ["native"]);
  const displayTitle =
    pickString(source, ["displayTitle"]) ??
    pickString(titleRecord, ["userPreferred"]) ??
    (typeof source.title === "string" ? source.title.trim() : null) ??
    titleEnglish ??
    titleRomaji ??
    titleNative ??
    "Sem título";

  const startDate = pickDate(source.startDate ?? source.releaseDate);
  const seasonYear =
    pickNumber(source, ["seasonYear", "year"]) ??
    (startDate ? startDate.getUTCFullYear() : null);

  return {
    anilistId:
      pickNumber(source, ["anilistId", "id"]) ?? fallbackId ?? 0,
    malId: pickNumber(source, ["malId", "idMal"]),
    displayTitle,
    titleRomaji,
    titleEnglish,
    titleNative,
    description: stripHtml(pickString(source, ["description", "overview", "synopsis"])),
    format: pickEnum(pickString(source, ["format"]), ANIME_FORMATS),
    releaseStatus: pickEnum(
      pickString(source, ["releaseStatus", "status"]),
      RELEASE_STATUSES,
    ),
    season: pickEnum(pickString(source, ["season"]), SEASONS),
    seasonYear,
    startDate,
    episodeCount: pickNumber(source, ["episodeCount", "episodes"]),
    durationMinutes: pickNumber(source, ["durationMinutes", "duration"]),
    genres: pickNames(source.genres),
    tags: pickNames(source.tags),
    studios: pickNames(source.studios),
    averageScore: pickNumber(source, ["averageScore", "score"]),
    popularity: pickNumber(source, ["popularity"]),
    coverImageUrl:
      pickString(source, ["coverImageUrl", "coverUrl"]) ??
      pickString(coverRecord, ["extraLarge", "large", "medium"]),
    bannerImageUrl: pickString(source, ["bannerImageUrl", "bannerImage", "bannerUrl"]),
    nextAiringEpisodeNumber:
      pickNumber(source, ["nextAiringEpisodeNumber"]) ??
      pickNumber(nextAiring, ["episode", "episodeNumber"]),
    nextAiringAt:
      pickDate(source.nextAiringAt) ?? pickDate(nextAiring.airingAt ?? nextAiring.at),
  };
}

/** Aceita array puro ou envelope { results | items | media | data } da busca. */
export function unwrapAnilistSearch(result: unknown): AnilistAnime[] {
  if (Array.isArray(result)) return result as AnilistAnime[];
  const record = asRecord(result);
  for (const key of ["results", "items", "media", "data"]) {
    if (Array.isArray(record[key])) return record[key] as AnilistAnime[];
  }
  return [];
}

/** Status HTTP de um AnilistError (429 etc.), quando a lib o expõe. */
export function anilistErrorStatus(error: unknown): number | null {
  if (!(error instanceof AnilistError)) return null;
  const record = asRecord(error);
  const status = pickNumber(record, ["status", "statusCode", "code"]);
  if (status) return status;
  return /429|rate.?limit/i.test(error.message) ? 429 : null;
}

type AnimeFormatValue = "TV" | "TV_SHORT" | "MOVIE" | "SPECIAL" | "OVA" | "ONA" | "MUSIC";
type AnimeReleaseStatusValue =
  | "FINISHED"
  | "RELEASING"
  | "NOT_YET_RELEASED"
  | "CANCELLED"
  | "HIATUS";
type AnimeSeasonNameValue = "WINTER" | "SPRING" | "SUMMER" | "FALL";

function buildAnilistAnimeData(
  anime: NormalizedAnilistAnime,
  match: TmdbMatchCandidate | null,
) {
  return {
    anilistId: anime.anilistId,
    malId: anime.malId,
    tmdbId: match?.tmdbId ?? null,
    kind: (anime.format === "MOVIE" ? "MOVIE" : "SERIES") as "SERIES" | "MOVIE",
    title: anime.displayTitle,
    originalTitle: anime.titleNative ?? anime.titleRomaji,
    titleRomaji: anime.titleRomaji,
    titleEnglish: anime.titleEnglish,
    titleNative: anime.titleNative,
    // Sinopse TMDB em pt-BR quando há match; senão a descrição do AniList.
    overview: match?.overview ?? anime.description,
    posterPath: match?.posterPath ?? null,
    backdropPath: match?.backdropPath ?? null,
    coverImageUrl: anime.coverImageUrl,
    bannerImageUrl: anime.bannerImageUrl,
    releaseDate: match?.releaseDate ? new Date(match.releaseDate) : anime.startDate,
    format: anime.format as AnimeFormatValue | null,
    releaseStatus: anime.releaseStatus as AnimeReleaseStatusValue | null,
    season: anime.season as AnimeSeasonNameValue | null,
    seasonYear: anime.seasonYear,
    episodeCount: anime.episodeCount,
    durationMinutes: anime.durationMinutes,
    genres: anime.genres,
    tags: anime.tags,
    studios: anime.studios,
    averageScore: anime.averageScore,
    popularity: anime.popularity,
    nextAiringEpisodeNumber: anime.nextAiringEpisodeNumber,
    nextAiringAt: anime.nextAiringAt,
  };
}

type AnilistAnimeData = ReturnType<typeof buildAnilistAnimeData>;

/**
 * Para update, remove campos nulos/vazios para não apagar metadados já
 * salvos (ex.: pôster TMDB quando o match não é encontrado desta vez).
 * nextAiring* é exceção: limpar é o comportamento certo quando o anime
 * termina de lançar.
 */
function dataForUpdate(data: AnilistAnimeData): Partial<AnilistAnimeData> {
  const update: Record<string, unknown> = { ...data };
  for (const [key, value] of Object.entries(update)) {
    if (key === "nextAiringEpisodeNumber" || key === "nextAiringAt") continue;
    if (value === null || value === undefined) delete update[key];
    else if (Array.isArray(value) && value.length === 0) delete update[key];
  }
  return update as Partial<AnilistAnimeData>;
}

/**
 * Dados opcionais do cadastro (prévia AniList/TMDB). Campo `undefined`
 * significa "não informado" e nunca sobrescreve um registro existente;
 * só valores explicitamente enviados são aplicados (ver ensureEntries).
 */
export type AnimeRegistrationInput = {
  rating?: number;
  review?: string;
  isFavorite?: boolean;
  startedAt?: Date;
  completedAt?: Date;
};

export type ProfileRegistrationOutcome = "created" | "updated" | "preserved";

export type ProfileRegistrationResult = {
  profileId: string;
  outcome: ProfileRegistrationOutcome;
  alreadyInLibrary: boolean;
  entry: Awaited<ReturnType<typeof prisma.animeListEntry.create>>;
  rating: {
    rating: number | null;
    review: string | null;
    isFavorite: boolean;
  } | null;
};

/** Datas resultantes (explícitas + automáticas/existentes) fora de ordem. */
export class InvalidEntryDateRangeError extends Error {
  constructor() {
    super(
      "A data de conclusão não pode ser anterior à data de início. Informe as duas datas ou ajuste o período.",
    );
    this.name = "InvalidEntryDateRangeError";
  }
}

type Tx = {
  animeListEntry: typeof prisma.animeListEntry;
  animeRating: typeof prisma.animeRating;
};

/** Aceita profileIds[] (registro conjunto) e o profileId único legado. */
function normalizeProfileIds(input: {
  profileIds?: string[];
  profileId?: string;
}): string[] {
  const ids = [
    ...(input.profileIds ?? []),
    ...(input.profileId ? [input.profileId] : []),
  ].filter((id) => typeof id === "string" && id.trim());
  return Array.from(new Set(ids));
}

/**
 * Cria/atualiza o registro de cada perfil dentro da transação do chamador.
 *
 * Regra de preservação para perfil que já tem o anime na biblioteca:
 * - status nunca é rebaixado/trocado e datas existentes nunca são apagadas
 *   nem sobrescritas; uma data explícita só preenche um campo ainda vazio;
 * - nota/review/favorito existentes só mudam se o campo foi explicitamente
 *   enviado com valor (campo ausente preserva o que já estava salvo).
 * Para entry nova, datas não enviadas seguem resolveEntryDates (automático
 * conforme o status) e datas explícitas têm prioridade.
 */
async function ensureEntries(
  tx: Tx,
  animeId: string,
  profileIds: string[],
  status: AnimeListStatusValue,
  registration: AnimeRegistrationInput = {},
): Promise<ProfileRegistrationResult[]> {
  const now = new Date();
  const results: ProfileRegistrationResult[] = [];

  for (const profileId of profileIds) {
    const existingEntry = await tx.animeListEntry.findUnique({
      where: { animeId_profileId: { animeId, profileId } },
    });
    const existingRating = await tx.animeRating.findUnique({
      where: { animeId_profileId: { animeId, profileId } },
    });
    let changed = false;
    let entry = existingEntry;

    if (existingEntry) {
      const datePatch: { startedAt?: Date; completedAt?: Date } = {};
      if (!existingEntry.startedAt && registration.startedAt) {
        datePatch.startedAt = registration.startedAt;
      }
      if (!existingEntry.completedAt && registration.completedAt) {
        datePatch.completedAt = registration.completedAt;
      }
      const mergedStartedAt = datePatch.startedAt ?? existingEntry.startedAt;
      const mergedCompletedAt =
        datePatch.completedAt ?? existingEntry.completedAt;
      if (
        mergedStartedAt &&
        mergedCompletedAt &&
        mergedCompletedAt < mergedStartedAt
      ) {
        throw new InvalidEntryDateRangeError();
      }
      if (Object.keys(datePatch).length > 0) {
        entry = await tx.animeListEntry.update({
          where: { id: existingEntry.id },
          data: datePatch,
        });
        changed = true;
      }
    } else {
      const automatic = resolveEntryDates({
        currentStatus: null,
        nextStatus: status,
        startedAt: null,
        completedAt: null,
        now,
      });
      const startedAt = registration.startedAt ?? automatic.startedAt;
      const completedAt = registration.completedAt ?? automatic.completedAt;
      if (startedAt && completedAt && completedAt < startedAt) {
        throw new InvalidEntryDateRangeError();
      }
      entry = await tx.animeListEntry.create({
        data: { animeId, profileId, status, startedAt, completedAt },
      });
    }

    let rating: ProfileRegistrationResult["rating"] = existingRating
      ? {
          rating:
            existingRating.rating != null ? Number(existingRating.rating) : null,
          review: existingRating.review,
          isFavorite: existingRating.isFavorite,
        }
      : null;
    const hasRatingInput =
      registration.rating !== undefined ||
      registration.review !== undefined ||
      registration.isFavorite !== undefined;
    if (hasRatingInput) {
      const next = {
        rating: registration.rating ?? rating?.rating ?? null,
        review: registration.review ?? rating?.review ?? null,
        isFavorite: registration.isFavorite ?? rating?.isFavorite ?? false,
      };
      const differs =
        !rating ||
        rating.rating !== next.rating ||
        rating.review !== next.review ||
        rating.isFavorite !== next.isFavorite;
      if (differs) {
        await tx.animeRating.upsert({
          where: { animeId_profileId: { animeId, profileId } },
          create: { animeId, profileId, ...next },
          update: next,
        });
        changed = true;
      }
      rating = next;
    }

    if (!entry) throw new Error("ANIME_ENTRY_MISSING");
    results.push({
      profileId,
      outcome: !existingEntry ? "created" : changed ? "updated" : "preserved",
      alreadyInLibrary: Boolean(existingEntry),
      entry,
      rating,
    });
  }
  return results;
}

/**
 * Sincroniza temporadas/episódios de uma série a partir do TMDB.
 * Reutilizado pela rota de sync e pela adição via AniList/TMDB.
 */
export async function syncTmdbSeasons(animeId: string, tmdbId: number) {
  const [details, anime] = await Promise.all([
    getTvDetails(tmdbId),
    prisma.anime.findUnique({
      where: { id: animeId },
      select: { episodeCount: true },
    }),
  ]);
  let synced = 0;
  const syncedEpisodes: Array<{
    id: string;
    seasonNumber: number;
    episodeNumber: number;
    airDate: string | null;
    watched: boolean;
  }> = [];
  for (const seasonInfo of details.seasons ?? []) {
    const season = await getTvSeasonDetails(tmdbId, seasonInfo.season_number);
    const savedSeason = await prisma.animeSeason.upsert({
      where: { animeId_seasonNumber: { animeId, seasonNumber: season.season_number } },
      create: {
        animeId,
        tmdbId: season.id,
        seasonNumber: season.season_number,
        name: season.name,
        episodeCount: season.episodes.length,
      },
      update: {
        tmdbId: season.id,
        name: season.name,
        episodeCount: season.episodes.length,
      },
    });
    // Lotes pequenos para não estourar o pool, sem serializar tudo.
    for (let index = 0; index < season.episodes.length; index += 10) {
      const batch = season.episodes.slice(index, index + 10);
      await Promise.all(
        batch.map((episode) =>
          prisma.animeEpisode.upsert({
            where: {
              seasonId_episodeNumber: {
                seasonId: savedSeason.id,
                episodeNumber: episode.episode_number,
              },
            },
            create: {
              seasonId: savedSeason.id,
              tmdbId: episode.id,
              episodeNumber: episode.episode_number,
              name: episode.name || `Episódio ${episode.episode_number}`,
              airDate: episode.air_date ? new Date(episode.air_date) : null,
            },
            update: {
              tmdbId: episode.id,
              name: episode.name || `Episódio ${episode.episode_number}`,
              airDate: episode.air_date ? new Date(episode.air_date) : null,
            },
          }),
        ),
      );
      synced += batch.length;
    }
    for (const episode of season.episodes) {
      syncedEpisodes.push({
        id: String(episode.id),
        seasonNumber: season.season_number,
        episodeNumber: episode.episode_number,
        airDate: episode.air_date ?? null,
        watched: false,
      });
    }
  }
  // O retorno conta o fluxo principal (episode-progress.ts), o mesmo
  // total que a biblioteca/ficha exibem: temporadas >= 1 e episódios
  // já exibidos, até o total do AniList. Especiais/futuros continuam
  // sincronizados no banco, mas fora dessa conta (vão nos campos
  // próprios para quem quiser detalhar).
  const summary = computeEpisodeProgress({
    episodeCount: anime?.episodeCount,
    episodes: syncedEpisodes,
  });
  return {
    seasons: summary.mainSeasonCount,
    episodes: summary.windowEpisodes.length,
    specialsEpisodes: summary.specialsEpisodes,
    futureEpisodes: summary.futureEpisodes,
    totalSyncedEpisodes: synced,
  };
}

async function syncSeasonsBestEffort(anime: {
  id: string;
  kind: string;
  tmdbId: number | null;
}): Promise<number | null> {
  if (anime.kind !== "SERIES" || !anime.tmdbId) return null;
  try {
    const result = await syncTmdbSeasons(anime.id, anime.tmdbId);
    return result.episodes;
  } catch {
    // Episódios são complemento: falha de sync não desfaz a adição.
    return null;
  }
}

export async function addAnimeByAnilistId(input: {
  anilistId: number;
  profileIds?: string[];
  /** Legado: perfil único. Prefira profileIds (registro conjunto). */
  profileId?: string;
  status: AnimeListStatusValue;
  registration?: AnimeRegistrationInput;
}) {
  const profileIds = normalizeProfileIds(input);
  if (profileIds.length === 0) throw new Error("PROFILE_IDS_REQUIRED");
  const detail = await getAnilistAnime(input.anilistId);
  if (!detail) {
    throw new AnilistError("Anime não encontrado no AniList.", { status: 404 });
  }
  const anime = normalizeAnilistAnime(detail, input.anilistId);
  const match = await findTmdbMatchForAnilist({
    format: anime.format,
    year: anime.seasonYear,
    titles: [anime.titleRomaji, anime.titleEnglish, anime.titleNative],
  });

  const result = await prisma.$transaction(async (tx) => {
    const existingByAnilist = await tx.anime.findFirst({
      where: { anilistId: anime.anilistId },
    });

    let saved: Awaited<ReturnType<typeof tx.anime.create>>;
    if (existingByAnilist) {
      // Só grava o tmdbId do match se ele não colidir com outro registro e
      // não contradisser um vínculo TMDB já salvo.
      let usableMatch = match;
      if (match && existingByAnilist.tmdbId && existingByAnilist.tmdbId !== match.tmdbId) {
        usableMatch = null;
      } else if (match && !existingByAnilist.tmdbId) {
        const conflict = await tx.anime.findFirst({
          where: {
            tmdbId: match.tmdbId,
            kind: anime.format === "MOVIE" ? "MOVIE" : "SERIES",
            id: { not: existingByAnilist.id },
          },
          select: { id: true },
        });
        if (conflict) usableMatch = null;
      }
      saved = await tx.anime.update({
        where: { id: existingByAnilist.id },
        data: dataForUpdate(buildAnilistAnimeData(anime, usableMatch)),
      });
    } else if (match) {
      const existingByTmdb = await tx.anime.findFirst({
        where: { tmdbId: match.tmdbId, kind: match.kind },
      });
      if (existingByTmdb && !existingByTmdb.anilistId) {
        // Une AniList + TMDB no registro que já existia, sem duplicar.
        saved = await tx.anime.update({
          where: { id: existingByTmdb.id },
          data: dataForUpdate(buildAnilistAnimeData(anime, match)),
        });
      } else if (existingByTmdb) {
        // O registro TMDB já pertence a outro anilistId: não rouba o vínculo,
        // cria o anime só com AniList (tmdbId null).
        saved = await tx.anime.create({
          data: buildAnilistAnimeData(anime, null),
        });
      } else {
        saved = await tx.anime.create({
          data: buildAnilistAnimeData(anime, match),
        });
      }
    } else {
      saved = await tx.anime.create({
        data: buildAnilistAnimeData(anime, null),
      });
    }

    const entries = await ensureEntries(
      tx,
      saved.id,
      profileIds,
      input.status,
      input.registration,
    );
    return {
      anime: saved,
      // Compatibilidade: entry/alreadyInLibrary do fluxo de perfil único.
      entry: entries[0].entry,
      entries,
      alreadyInLibrary: entries.every((item) => item.alreadyInLibrary),
    };
  });

  const episodesSynced = await syncSeasonsBestEffort(result.anime);
  return { ...result, episodesSynced };
}

/** Fluxo legado: adicionar direto pelo TMDB (prévia antiga). */
export async function addAnimeByTmdb(input: {
  tmdbId: number;
  kind: "SERIES" | "MOVIE";
  profileIds?: string[];
  /** Legado: perfil único. Prefira profileIds (registro conjunto). */
  profileId?: string;
  status: AnimeListStatusValue;
  registration?: AnimeRegistrationInput;
}) {
  const profileIds = normalizeProfileIds(input);
  if (profileIds.length === 0) throw new Error("PROFILE_IDS_REQUIRED");
  const source =
    input.kind === "MOVIE"
      ? await getMovieDetails(input.tmdbId)
      : await getTvDetails(input.tmdbId);
  const title = "title" in source ? source.title : source.name;
  const originalTitle =
    "original_title" in source ? source.original_title : source.original_name;
  const date = "release_date" in source ? source.release_date : source.first_air_date;
  const metadata = {
    title,
    originalTitle: originalTitle || null,
    overview: source.overview || null,
    posterPath: source.poster_path || null,
    backdropPath: source.backdrop_path || null,
    releaseDate: date ? new Date(date) : null,
  };

  const result = await prisma.$transaction(async (tx) => {
    const existingAnime = await tx.anime.findFirst({
      where: { tmdbId: input.tmdbId, kind: input.kind },
    });
    const anime = existingAnime
      ? await tx.anime.update({ where: { id: existingAnime.id }, data: metadata })
      : await tx.anime.create({
          data: { tmdbId: input.tmdbId, kind: input.kind, ...metadata },
        });
    const entries = await ensureEntries(
      tx,
      anime.id,
      profileIds,
      input.status,
      input.registration,
    );
    return {
      anime,
      entry: entries[0].entry,
      entries,
      alreadyInLibrary: entries.every((item) => item.alreadyInLibrary),
    };
  });

  const episodesSynced = await syncSeasonsBestEffort(result.anime);
  return { ...result, episodesSynced };
}
