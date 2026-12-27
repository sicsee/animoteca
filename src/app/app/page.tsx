import type { Metadata } from "next";
import { AnimeDashboard, type ShelfEntry } from "@/components/anime-dashboard";
import { WorkspaceShell } from "@/components/workspace-shell";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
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

/**
 * Home da versão A "Prateleira por status" (2026-12-27): as capas do
 * perfil agrupadas por status, sem episódio/progresso. Tocar numa
 * capa abre a folha de status + nota (anime-dashboard.tsx).
 */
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

  const [statusGroups, rows] = await Promise.all([
    prisma.animeListEntry.groupBy({
      by: ["status"],
      where: { profile: profileWhere },
      _count: { _all: true },
    }),
    prisma.animeListEntry.findMany({
      where: { profile: profileWhere },
      orderBy: { updatedAt: "desc" },
      take: 240,
      select: {
        status: true,
        anime: {
          select: {
            id: true,
            title: true,
            posterPath: true,
            coverImageUrl: true,
            releaseDate: true,
            seasonYear: true,
            genres: true,
            averageScore: true,
            ratings: {
              where: { profile: profileWhere },
              select: { rating: true },
              take: 1,
            },
          },
        },
      },
    }),
  ]);

  const counts = { WATCHING: 0, WATCHLIST: 0, COMPLETED: 0, PAUSED: 0, DROPPED: 0 };
  for (const group of statusGroups) counts[group.status] = group._count._all;

  const entries: ShelfEntry[] = rows.map((entry) => ({
    animeId: entry.anime.id,
    title: entry.anime.title,
    posterUrl: resolveAnimePosterUrl(entry.anime),
    status: entry.status,
    rating:
      entry.anime.ratings[0]?.rating != null
        ? Number(entry.anime.ratings[0].rating)
        : null,
    averageScore: entry.anime.averageScore,
    genre: entry.anime.genres[0] ?? null,
    year: entry.anime.seasonYear ?? entry.anime.releaseDate?.getFullYear() ?? null,
  }));

  return (
    <WorkspaceShell>
      <AnimeDashboard
        entries={entries}
        counts={counts}
        profileId={selected?.id ?? ""}
      />
    </WorkspaceShell>
  );
}
