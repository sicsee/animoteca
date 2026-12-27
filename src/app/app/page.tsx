import type { Metadata } from "next";
import { AnimeDashboard } from "@/components/anime-dashboard";
import { WorkspaceShell } from "@/components/workspace-shell";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { getSuggestedAnime } from "@/lib/tmdb";
import { isTmdbConfigured } from "@/lib/tmdb";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { translator } from "@/lib/i18n";
import { resolveAnimePosterUrl } from "@/lib/tmdb-image";
import { getLocale } from "@/lib/locale";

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
  const profiles = await prisma.profile.findMany({ where: { userId: data.user.id }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, color: true, avatarUrl: true } });
  const requestedId = (await cookies()).get("anime_plays_active_profile")?.value;
  const selected = profiles.find(profile => profile.id === requestedId) ?? profiles[0];
  const profileWhere = { id: selected?.id ?? "", userId: data.user.id };
  const [catalogCount, ratingAgg, progress, statusGroups, recent, watchlist, paused, topRatings, suggested, watching] = await Promise.all([
    prisma.anime.count({ where: { OR: [{ ratings: { some: { profile: profileWhere } } }, { listEntries: { some: { profile: profileWhere } } }] } }),
    prisma.animeRating.aggregate({ where: { profile: profileWhere }, _avg: { rating: true } }),
    prisma.episodeProgress.findMany({ where: { profile: profileWhere }, select: { episodeId: true } }),
    prisma.animeListEntry.groupBy({ by: ["status"], where: { profile: profileWhere }, _count: { _all: true } }),
    prisma.anime.findMany({ where: { OR: [{ ratings: { some: { profile: profileWhere } } }, { listEntries: { some: { profile: profileWhere } } }] }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, title: true, kind: true, posterPath: true, coverImageUrl: true, releaseDate: true, seasonYear: true } }),
    prisma.anime.findMany({ where: { listEntries: { some: { profile: profileWhere, status: "WATCHLIST" } } }, orderBy: { updatedAt: "desc" }, take: 8, select: { id: true, title: true, kind: true, posterPath: true, coverImageUrl: true, releaseDate: true, seasonYear: true } }),
    prisma.anime.findMany({ where: { listEntries: { some: { profile: profileWhere, status: "PAUSED" } } }, orderBy: { updatedAt: "desc" }, take: 8, select: { id: true, title: true, kind: true, posterPath: true, coverImageUrl: true, releaseDate: true, seasonYear: true } }),
    prisma.animeRating.findMany({ where: { profile: profileWhere, rating: { not: null } }, orderBy: [{ rating: "desc" }, { updatedAt: "desc" }], take: 8, select: { rating: true, anime: { select: { id: true, title: true, kind: true, posterPath: true, coverImageUrl: true, releaseDate: true, seasonYear: true } } } }),
    getSuggestedAnime().catch(() => ({ results: [] })),
    prisma.animeListEntry.findMany({
      where: { profile: profileWhere, status: "WATCHING" },
      orderBy: { updatedAt: "desc" },
      take: 6,
      select: {
        anime: {
          select: {
            id: true, title: true, posterPath: true, coverImageUrl: true,
            seasons: {
              orderBy: { seasonNumber: "asc" },
              select: {
                seasonNumber: true,
                episodes: {
                  orderBy: { episodeNumber: "asc" },
                  select: { id: true, episodeNumber: true, name: true, progress: { where: { profile: profileWhere }, select: { id: true } } },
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
  const topRated = topRatings.filter(row => row.rating !== null).map(row => ({ ...row.anime, rating: Number(row.rating).toFixed(1) }));
  const average = ratingAgg._avg.rating !== null ? Number(ratingAgg._avg.rating).toFixed(1) : "—";
  const continueWatching = watching.map(entry => ({ animeId: entry.anime.id, title: entry.anime.title, posterUrl: resolveAnimePosterUrl(entry.anime), episodes: entry.anime.seasons.flatMap(season => season.episodes.map(ep => ({ id: ep.id, seasonNumber: season.seasonNumber, episodeNumber: ep.episodeNumber, name: ep.name, watched: ep.progress.length > 0 }))) }));
  return <WorkspaceShell><AnimeDashboard continueWatching={continueWatching} profileId={selected?.id ?? ""} tmdbConfigured={isTmdbConfigured()} stats={{ catalog: catalogCount, watched: progress.length, watchlist: statusCounts.WATCHLIST, paused: statusCounts.PAUSED, dropped: statusCounts.DROPPED, rating: average }} recent={recent} watchlist={watchlist} paused={paused} topRated={topRated} suggestions={suggested.results} profiles={profiles} activeName={selected?.name ?? ""} locale={await getLocale()} /></WorkspaceShell>;
}
