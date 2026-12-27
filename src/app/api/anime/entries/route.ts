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
  // - progress { watchedEpisodes, totalEpisodes, nextEpisode } por entry
  //   (ordenação por progresso + marcar direto na capa da biblioteca);
  //   totalEpisodes é null quando nem o AniList (episodeCount) nem as
  //   temporadas do TMDB informam o total; nextEpisode é o primeiro
  //   episódio sincronizado ainda não assistido (null sem sync/fim).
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
            seasons: {
              orderBy: { seasonNumber: "asc" },
              select: {
                seasonNumber: true,
                episodeCount: true,
                episodes: {
                  orderBy: { episodeNumber: "asc" },
                  select: {
                    id: true,
                    episodeNumber: true,
                    progress: { where: { profileId }, select: { id: true } },
                  },
                },
              },
            },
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
    const syncedEpisodes = seasons.flatMap((season) =>
      season.episodes.map((episode) => ({
        id: episode.id,
        seasonNumber: season.seasonNumber,
        episodeNumber: episode.episodeNumber,
        watched: episode.progress.length > 0,
      })),
    );
    const next = syncedEpisodes.find((episode) => !episode.watched);
    return {
      ...entryFields,
      tags: entryTags.map((link) => link.tag),
      anime,
      progress: {
        watchedEpisodes: watchedByAnime.get(entry.animeId) ?? 0,
        totalEpisodes: anime.episodeCount ?? (seasonsTotal > 0 ? seasonsTotal : null),
        seasonCount: seasons.length,
        nextEpisode: next
          ? { id: next.id, seasonNumber: next.seasonNumber, episodeNumber: next.episodeNumber }
          : null,
      },
    };
  });

  return NextResponse.json({ entries });
}
