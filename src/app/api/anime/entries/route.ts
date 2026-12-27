import { NextResponse } from "next/server";
import { isAnimeListStatus } from "@/lib/anime-status";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";

export async function GET(request: Request) {
  const { data, error } = await auth.getSession();
  if (error || !data?.user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const url = new URL(request.url);
  const profileId = url.searchParams.get("profileId") ?? "";
  const status = url.searchParams.get("status");
  const profile = await prisma.profile.findFirst({ where: { id: profileId, userId: data.user.id }, select: { id: true } });
  if (!profile) return NextResponse.json({ error: "PROFILE_NOT_FOUND" }, { status: 404 });
  // Inclui PAUSED/DROPPED; cada entry já traz startedAt/completedAt.
  // Compatível com o formato anterior ({ entries }), enriquecido com:
  // - tags: [{ id, name, color }] pessoais do perfil (Fase 4; não são
  //   as tags do AniList, que continuam em anime.tags)
  // - anime.ratings[].isFavorite/updatedAt (filtro de favoritos/nota)
  // - progress { watchedEpisodes, totalEpisodes } por entry (ordenação
  //   por progresso); totalEpisodes é null quando nem o AniList
  //   (episodeCount) nem as temporadas do TMDB informam o total.
  const [rows, progressRows] = await Promise.all([
    prisma.animeListEntry.findMany({
      where: { profileId, ...(isAnimeListStatus(status) ? { status } : {}) },
      orderBy: { updatedAt: "desc" },
      include: {
        entryTags: {
          orderBy: { tag: { name: "asc" } },
          select: { tag: { select: { id: true, name: true, color: true } } },
        },
        anime: {
          include: {
            ratings: {
              where: { profileId },
              select: { rating: true, review: true, isFavorite: true, updatedAt: true },
            },
            seasons: { select: { episodeCount: true } },
          },
        },
      },
    }),
    prisma.episodeProgress.findMany({
      where: { profileId },
      select: { episode: { select: { season: { select: { animeId: true } } } } },
    }),
  ]);

  const watchedByAnime = new Map<string, number>();
  for (const row of progressRows) {
    const animeId = row.episode.season.animeId;
    watchedByAnime.set(animeId, (watchedByAnime.get(animeId) ?? 0) + 1);
  }

  const entries = rows.map((entry) => {
    const { seasons, ...anime } = entry.anime;
    const { entryTags, ...entryFields } = entry;
    const seasonsTotal = seasons.reduce((sum, season) => sum + (season.episodeCount ?? 0), 0);
    return {
      ...entryFields,
      tags: entryTags.map((link) => link.tag),
      anime,
      progress: {
        watchedEpisodes: watchedByAnime.get(entry.animeId) ?? 0,
        totalEpisodes: anime.episodeCount ?? (seasonsTotal > 0 ? seasonsTotal : null),
      },
    };
  });

  return NextResponse.json({ entries });
}
