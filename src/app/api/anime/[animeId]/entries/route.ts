import { NextResponse } from "next/server";
import {
  isAnimeListStatus,
  resolveEntryDates,
  type AnimeListStatusValue,
} from "@/lib/anime-status";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { MAX_FAVORITES } from "@/lib/favorites";

type Context = { params: Promise<{ animeId: string }> };
async function sessionUser() { const { data, error } = await auth.getSession(); return error ? null : data?.user ?? null; }

/**
 * Data explícita do body: undefined = não enviada, null = limpar,
 * string ISO = valor. Retorna "invalid" para qualquer outra coisa.
 */
function parseExplicitDate(value: unknown): Date | null | undefined | "invalid" {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string" || !value.trim()) return "invalid";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "invalid" : date;
}

export async function PUT(request: Request, { params }: Context) {
  const user = await sessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { animeId } = await params;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Dados inválidos. Confira o registro e tente novamente." },
      { status: 400 },
    );
  }
  const profileId = typeof body.profileId === "string" ? body.profileId : "";
  const status = body.status;
  if (status !== undefined && !isAnimeListStatus(status)) {
    return NextResponse.json(
      { error: "INVALID_STATUS", message: "Status inválido." },
      { status: 400 },
    );
  }
  if (
    body.rating !== undefined &&
    body.rating !== null &&
    (typeof body.rating !== "number" ||
      !Number.isFinite(body.rating) ||
      body.rating < 0 ||
      body.rating > 10 ||
      Math.abs(body.rating * 10 - Math.round(body.rating * 10)) > 1e-9)
  ) {
    return NextResponse.json(
      {
        error: "INVALID_RATING",
        message: "Nota inválida: use um valor de 0 a 10, com no máximo uma casa decimal.",
      },
      { status: 400 },
    );
  }
  if (
    body.review !== undefined &&
    body.review !== null &&
    (typeof body.review !== "string" || body.review.length > 2000)
  ) {
    return NextResponse.json(
      {
        error: "INVALID_REVIEW",
        message: "O comentário deve ter no máximo 2000 caracteres.",
      },
      { status: 400 },
    );
  }
  if (
    body.isFavorite !== undefined &&
    body.isFavorite !== null &&
    typeof body.isFavorite !== "boolean"
  ) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "O campo de favorito deve ser verdadeiro ou falso." },
      { status: 400 },
    );
  }
  const explicitStartedAt = parseExplicitDate(body?.startedAt);
  const explicitCompletedAt = parseExplicitDate(body?.completedAt);
  if (explicitStartedAt === "invalid" || explicitCompletedAt === "invalid") {
    return NextResponse.json(
      {
        error: "INVALID_DATE",
        message: "Data inválida. Confira as datas de início e conclusão.",
      },
      { status: 400 },
    );
  }
  if (
    explicitStartedAt instanceof Date &&
    explicitCompletedAt instanceof Date &&
    explicitCompletedAt < explicitStartedAt
  ) {
    return NextResponse.json(
      {
        error: "INVALID_DATE_RANGE",
        message: "A data de conclusão não pode ser anterior à data de início.",
      },
      { status: 400 },
    );
  }

  const profile = await prisma.profile.findFirst({ where: { id: profileId, userId: user.id }, select: { id: true } });
  if (!profile) return NextResponse.json({ error: "PROFILE_NOT_FOUND" }, { status: 404 });
  const anime = await prisma.anime.findUnique({ where: { id: animeId }, select: { id: true } });
  if (!anime) return NextResponse.json({ error: "ANIME_NOT_FOUND" }, { status: 404 });

  const result = await prisma.$transaction(async tx => {
    const existingEntry = await tx.animeListEntry.findUnique({
      where: { animeId_profileId: { animeId, profileId } },
    });
    let entry = existingEntry;

    const touchesEntry =
      status !== undefined ||
      explicitStartedAt !== undefined ||
      explicitCompletedAt !== undefined;
    if (touchesEntry) {
      const nextStatus: AnimeListStatusValue =
        status ?? existingEntry?.status ?? "WATCHLIST";
      // Regra automática da transição primeiro; datas explícitas do usuário
      // sobrescrevem o resultado (inclusive para limpar com null).
      const resolved = resolveEntryDates({
        currentStatus: existingEntry?.status ?? null,
        nextStatus,
        startedAt: existingEntry?.startedAt ?? null,
        completedAt: existingEntry?.completedAt ?? null,
        now: new Date(),
      });
      const startedAt =
        explicitStartedAt !== undefined ? explicitStartedAt : resolved.startedAt;
      const completedAt =
        explicitCompletedAt !== undefined ? explicitCompletedAt : resolved.completedAt;
      if (startedAt && completedAt && completedAt < startedAt) {
        throw new Error("INVALID_DATE_RANGE");
      }
      entry = await tx.animeListEntry.upsert({
        where: { animeId_profileId: { animeId, profileId } },
        create: { animeId, profileId, status: nextStatus, startedAt, completedAt },
        update: { status: nextStatus, startedAt, completedAt },
      });
    }

    let savedRating: { rating: number | null; review: string | null; isFavorite: boolean } | null = null;
    if (body.rating !== undefined || typeof body.review === "string" || typeof body.isFavorite === "boolean") {
      const existing = await tx.animeRating.findUnique({ where: { animeId_profileId: { animeId, profileId } } });
      const rating = body.rating === undefined ? existing?.rating ?? null : body.rating;
      const review = typeof body.review === "string" ? body.review : existing?.review ?? null;
      const isFavorite = typeof body.isFavorite === "boolean" ? body.isFavorite : existing?.isFavorite ?? false;
      // Favoritos da home: máx. 3 por perfil (base 2026-12-27). Só barra
      // ADICIONAR um novo além do limite; quem já é favorito continua.
      if (isFavorite && !existing?.isFavorite) {
        const favoriteCount = await tx.animeRating.count({
          where: { profileId, isFavorite: true },
        });
        if (favoriteCount >= MAX_FAVORITES) throw new Error("FAVORITES_LIMIT");
      }
      const saved = await tx.animeRating.upsert({ where: { animeId_profileId: { animeId, profileId } }, create: { animeId, profileId, rating, review, isFavorite }, update: { rating, review, isFavorite } });
      savedRating = {
        rating: saved.rating != null ? Number(saved.rating) : null,
        review: saved.review,
        isFavorite: saved.isFavorite,
      };
    }
    return { entry, rating: savedRating };
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message === "INVALID_DATE_RANGE") return null;
    if (error instanceof Error && error.message === "FAVORITES_LIMIT") return "favorites-limit" as const;
    throw error;
  });

  if (result === "favorites-limit") {
    return NextResponse.json(
      {
        error: "FAVORITES_LIMIT",
        message: `Você já tem ${MAX_FAVORITES} favoritos. Troque um deles na home (Editar favoritos).`,
      },
      { status: 409 },
    );
  }
  if (result === null) {
    return NextResponse.json(
      {
        error: "INVALID_DATE_RANGE",
        message: "A data de conclusão não pode ser anterior à data de início.",
      },
      { status: 400 },
    );
  }
  // entry inclui startedAt/completedAt (ISO na serialização JSON);
  // rating vem null quando a avaliação não foi tocada neste PUT.
  return NextResponse.json({ entry: result.entry, rating: result.rating });
}

export async function DELETE(request: Request, { params }: Context) {
  const user = await sessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const profileId = new URL(request.url).searchParams.get("profileId") ?? "";
  const { animeId } = await params;
  const profile = await prisma.profile.findFirst({ where: { id: profileId, userId: user.id }, select: { id: true } });
  if (!profile) return NextResponse.json({ error: "PROFILE_NOT_FOUND" }, { status: 404 });
  await prisma.$transaction(async tx => {
    await tx.animeListEntry.deleteMany({ where: { animeId, profileId } });
    await tx.animeRating.deleteMany({ where: { animeId, profileId } });
    await tx.episodeProgress.deleteMany({ where: { profileId, episode: { season: { animeId } } } });
    await tx.animeTop10Item.deleteMany({ where: { animeId, profileId } });
    // Recompacta os ranks restantes (1..n) para não deixar buracos no Top 10.
    const remaining = await tx.animeTop10Item.findMany({
      where: { profileId },
      orderBy: { rank: "asc" },
      select: { id: true, rank: true },
    });
    for (const [index, item] of remaining.entries()) {
      const rank = index + 1;
      if (item.rank !== rank) {
        await tx.animeTop10Item.update({ where: { id: item.id }, data: { rank } });
      }
    }
  });
  return new NextResponse(null, { status: 204 });
}
