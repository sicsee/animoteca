import type { Metadata } from "next";
import { AnimeDashboard } from "@/components/anime-dashboard";
import { WorkspaceShell } from "@/components/workspace-shell";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { getSuggestedAnime } from "@/lib/tmdb";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { translator } from "@/lib/i18n";
import { resolveAnimePosterUrl } from "@/lib/tmdb-image";
import { getLocale } from "@/lib/locale";
import { computeEpisodeProgress } from "@/lib/episode-progress";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(await getLocale());
  return { title: t("nav.home") };
}

export default function AppPage() {
  return <Dashboard />;
}

async function Dashboard() {
  const { data } = await auth.getSession();
  if (!data?.user) redirect("/auth/sign-in");
  const profiles = await prisma.profile.findMany({
    where: { userId: data.user.id },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true },
  });
  const requestedId = (await cookies()).get("anime_plays_active_profile")?.value;
  const selected = profiles.find((profile) => profile.id === requestedId) ?? profiles[0];
  const profileWhere = { id: selected?.id ?? "", userId: data.user.id };

  // V1 "Sessão de hoje": só o que a tela mostra (sessão, contagens,
  // sugestões). As seções de capas da home antiga saíram daqui.
  const [ratingAgg, progressCount, statusGroups, suggested, watching] = await Promise.all([
    prisma.animeRating.aggregate({ where: { profile: profileWhere }, _avg: { rating: true } }),
    prisma.episodeProgress.count({ where: { profile: profileWhere } }),
    prisma.animeListEntry.groupBy({
      by: ["status"],
      where: { profile: profileWhere },
      _count: { _all: true },
    }),
    getSuggestedAnime().catch(() => ({ results: [] })),
    prisma.animeListEntry.findMany({
      where: { profile: profileWhere, status: "WATCHING" },
      orderBy: { updatedAt: "desc" },
      take: 6,
      select: {
        anime: {
          select: {
            id: true,
            title: true,
            episodeCount: true,
            posterPath: true,
            coverImageUrl: true,
            releaseDate: true,
            seasonYear: true,
            ratings: { where: { profile: profileWhere }, select: { rating: true }, take: 1 },
            seasons: {
              orderBy: { seasonNumber: "asc" },
              select: {
                seasonNumber: true,
                episodes: {
                  orderBy: { episodeNumber: "asc" },
                  select: {
                    id: true,
                    episodeNumber: true,
                    name: true,
                    airDate: true,
                    progress: { where: { profile: profileWhere }, select: { id: true } },
                  },
                },
              },
            },
          },
        },
      },
    }),
  ]);

  const statusCounts = { WATCHLIST: 0, WATCHING: 0, PAUSED: 0, DROPPED: 0, COMPLETED: 0 };
  for (const group of statusGroups) statusCounts[group.status] = group._count._all;
  const average = ratingAgg._avg.rating !== null ? Number(ratingAgg._avg.rating).toFixed(1) : "—";
  const continueWatching = watching.map((entry) => ({
    animeId: entry.anime.id,
    title: entry.anime.title,
    posterUrl: resolveAnimePosterUrl(entry.anime),
    year: entry.anime.seasonYear ?? entry.anime.releaseDate?.getFullYear() ?? null,
    rating: entry.anime.ratings[0]?.rating != null ? Number(entry.anime.ratings[0].rating) : null,
    // Só o fluxo principal (episode-progress.ts): o próximo episódio
    // da sessão nunca é especial (temporada 0), futuro ou além do
    // total do AniList.
    episodes: computeEpisodeProgress({
      episodeCount: entry.anime.episodeCount,
      episodes: entry.anime.seasons.flatMap((season) =>
        season.episodes.map((ep) => ({
          id: ep.id,
          seasonNumber: season.seasonNumber,
          episodeNumber: ep.episodeNumber,
          airDate: ep.airDate,
          watched: ep.progress.length > 0,
          name: ep.name,
        })),
      ),
    }).windowEpisodes.map((ep) => ({
      id: ep.id,
      seasonNumber: ep.seasonNumber,
      episodeNumber: ep.episodeNumber,
      name: ep.name ?? "",
      watched: ep.watched,
    })),
  }));

  return (
    <WorkspaceShell>
      <AnimeDashboard
        continueWatching={continueWatching}
        profileId={selected?.id ?? ""}
        stats={{
          watching: statusCounts.WATCHING,
          watchlist: statusCounts.WATCHLIST,
          paused: statusCounts.PAUSED,
          completed: statusCounts.COMPLETED,
          watched: progressCount,
          rating: average,
        }}
        suggestions={suggested.results}
        activeName={selected?.name ?? ""}
        locale={await getLocale()}
      />
    </WorkspaceShell>
  );
}
