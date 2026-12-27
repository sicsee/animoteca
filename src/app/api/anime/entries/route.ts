import { NextResponse } from "next/server";
import { isAnimeListStatus } from "@/lib/anime-status";
import { computeEpisodeProgress } from "@/lib/episode-progress";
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
  //   total/watched/next seguem a regra única de episode-progress.ts
  //   (fluxo principal: sem especiais da temporada 0, sem futuros e
  //   sem passar do total do AniList); totalEpisodes é null quando
//   nem o AniList nem o sync informam o total.
const rows = await prisma.animeListEntry.findMany({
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
                  airDate: true,
                  progress: { where: { profileId }, select: { id: true } },
                },
              },
            },
          },
        },
      },
      },
    });

  const entries = rows.map((entry) => {
    const { seasons, ...anime } = entry.anime;
    const { entryTags, ...entryFields } = entry;
    const summary = computeEpisodeProgress({
      episodeCount: anime.episodeCount,
      episodes: seasons.flatMap((season) =>
        season.episodes.map((episode) => ({
          id: episode.id,
          seasonNumber: season.seasonNumber,
          episodeNumber: episode.episodeNumber,
          airDate: episode.airDate,
          watched: episode.progress.length > 0,
        })),
      ),
    });
    return {
      ...entryFields,
      tags: entryTags.map((link) => link.tag),
      anime,
      progress: {
        watchedEpisodes: summary.watchedEpisodes,
        totalEpisodes: summary.totalEpisodes,
        seasonCount: summary.mainSeasonCount,
        nextEpisode: summary.nextEpisode,
      },
    };
  });

  return NextResponse.json({ entries });
}
