import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { isValidFavoriteIds, MAX_FAVORITES } from "@/lib/favorites";

/**
 * Favoritos manuais da home (máx. 3, base aprovada 2026-12-27).
 * Reusa AnimeRating.isFavorite — sem migration. O PUT define o conjunto
 * exato escolhido no editor (na ordem enviada); nota/review existentes
 * são preservados. Limite imposto aqui no servidor, não só na UI.
 */
type Context = { params: Promise<{ id: string }> };

async function owner() {
  const { data, error } = await auth.getSession();
  return error ? null : data?.user ?? null;
}

async function ownedProfile(id: string, userId: string) {
  return prisma.profile.findFirst({
    where: { id, userId },
    select: { id: true },
  });
}

export async function GET(_request: Request, { params }: Context) {
  const user = await owner();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await params;
  if (!(await ownedProfile(id, user.id))) {
    return NextResponse.json({ error: "PROFILE_NOT_FOUND" }, { status: 404 });
  }
  const favorites = await prisma.animeRating.findMany({
    where: { profileId: id, isFavorite: true },
    orderBy: { updatedAt: "desc" },
    take: MAX_FAVORITES,
    select: { animeId: true },
  });
  return NextResponse.json({
    animeIds: favorites.map((item) => item.animeId),
    max: MAX_FAVORITES,
  });
}

export async function PUT(request: Request, { params }: Context) {
  const user = await owner();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const animeIds = body?.animeIds;
  if (!isValidFavoriteIds(animeIds)) {
    return NextResponse.json(
      {
        error: "INVALID_FAVORITES",
        message: `Escolha no máximo ${MAX_FAVORITES} favoritos.`,
      },
      { status: 400 },
    );
  }
  if (!(await ownedProfile(id, user.id))) {
    return NextResponse.json({ error: "PROFILE_NOT_FOUND" }, { status: 404 });
  }
  // Só animes que já estão na prateleira do perfil (entrada ou nota).
  const available = await prisma.anime.count({
    where: {
      id: { in: animeIds },
      OR: [
        { listEntries: { some: { profileId: id } } },
        { ratings: { some: { profileId: id } } },
      ],
    },
  });
  if (available !== animeIds.length) {
    return NextResponse.json({ error: "ANIME_NOT_IN_PROFILE" }, { status: 400 });
  }

  const now = Date.now();
  await prisma.$transaction(async (tx) => {
    await tx.animeRating.updateMany({
      where: { profileId: id, isFavorite: true, animeId: { notIn: animeIds } },
      data: { isFavorite: false },
    });
    // Ordem manual do carrossel = ordem enviada; updatedAt escalonado
    // (1º favorito é o mais recente) sem tocar nota/review.
    for (const [index, animeId] of animeIds.entries()) {
      const updatedAt = new Date(now - index * 1000);
      await tx.animeRating.upsert({
        where: { animeId_profileId: { animeId, profileId: id } },
        create: { animeId, profileId: id, isFavorite: true, updatedAt },
        update: { isFavorite: true, updatedAt },
      });
    }
  });

  return NextResponse.json({ animeIds, max: MAX_FAVORITES });
}
