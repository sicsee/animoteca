import type { Metadata } from "next";
import { Suspense } from "react";
import {
  AnimeDashboard,
  DiscoverSection,
  DiscoverSectionSkeleton,
  HomeHero,
  type DiscoverEntry,
  type HomeHeroData,
  type HomeStats,
  type ShelfEntry,
} from "@/components/anime-dashboard";
import { WorkspaceShell } from "@/components/workspace-shell";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";
import { translator } from "@/lib/i18n";
import {
  getCurrentSeasonAnilistAnime,
  getTrendingAnilistAnime,
  type AnilistAnime,
} from "@/lib/anilist";
import {
  resolveAnimeBackdropUrl,
  resolveAnimePosterUrl,
  upgradePosterUrl,
} from "@/lib/tmdb-image";
import { getLocale } from "@/lib/locale";
import { getProfilesWithActive } from "@/lib/active-profile-server";
import { intlLocale } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(await getLocale());
  return { title: t("nav.home") };
}

export default function AppPage() {
  return <Dashboard />;
}

/**
 * Home da base aprovada (2026-12-27) + hero/descoberta (mesmo dia):
 * hero estilo RaulFlix com a última adição do perfil de fundo (sem
 * adição, o nº 1 do trending rotulado "Em alta agora" — nunca
 * fingindo que é do perfil), Stats reais do perfil (carrossel no
 * lugar dos favoritos, que seguem no perfil/detalhe), Assistindo,
 * Quero assistir, Em alta agora e Temporada atual. Performance
 * (2026-12-27): a home não espera o AniList — descoberta e hero
 * sem adição vão em Suspense (cache de 30 min do módulo; falha
 * vira seção vazia honesta) e o sino busca via API no header.
 * Só status, sem episódio.
 */
async function Dashboard() {
  const { data } = await auth.getSession();
  if (!data?.user) redirect("/auth/sign-in");
  const locale = await getLocale();
  const t = translator(locale);
  // Tracker: perfil ativo do cookie; sem cookie, o primeiro; conta
  // nova ganha o perfil padrão — login/cadastro caem direto aqui.
  const { active: selected } = await getProfilesWithActive(data.user);
  const profileWhere = { id: selected.id, userId: data.user.id };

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
        createdAt: true,
        anime: {
          select: {
            id: true,
            anilistId: true,
            title: true,
            posterPath: true,
            backdropPath: true,
            coverImageUrl: true,
            bannerImageUrl: true,
            releaseDate: true,
            seasonYear: true,
            genres: true,
            averageScore: true,
            episodeCount: true,
            durationMinutes: true,
            releaseStatus: true,
            nextAiringAt: true,
            ratings: {
              where: { profile: profileWhere },
              select: { rating: true, isFavorite: true, updatedAt: true },
              take: 1,
            },
          },
        },
      },
    }),
  ]);

  const counts = { WATCHING: 0, WATCHLIST: 0, COMPLETED: 0, PAUSED: 0, DROPPED: 0 };
  for (const group of statusGroups) counts[group.status] = group._count._all;

  // Favoritos primeiro, na ordem manual salva (updatedAt da nota).
  const sorted = [...rows].sort((a, b) => {
    const favA = a.anime.ratings[0]?.isFavorite ? 1 : 0;
    const favB = b.anime.ratings[0]?.isFavorite ? 1 : 0;
    if (favA !== favB) return favB - favA;
    if (favA && favB) {
      return (
        (b.anime.ratings[0]?.updatedAt.getTime() ?? 0) -
        (a.anime.ratings[0]?.updatedAt.getTime() ?? 0)
      );
    }
    return 0;
  });

  const entries: ShelfEntry[] = sorted.map((entry) => ({
    animeId: entry.anime.id,
    title: entry.anime.title,
    posterUrl: resolveAnimePosterUrl(entry.anime),
    backdropUrl: resolveAnimeBackdropUrl(entry.anime),
    status: entry.status,
    rating:
      entry.anime.ratings[0]?.rating != null
        ? Number(entry.anime.ratings[0].rating)
        : null,
    averageScore: entry.anime.averageScore,
    genre: entry.anime.genres[0] ?? null,
    year: entry.anime.seasonYear ?? entry.anime.releaseDate?.getFullYear() ?? null,
    episodeCount: entry.anime.episodeCount,
    isFavorite: entry.anime.ratings[0]?.isFavorite ?? false,
  }));

  const inLibrary = new Set(
    rows.map((row) => row.anime.anilistId).filter((id) => id !== null),
  );

  // Hero: última coisa adicionada pelo perfil (createdAt da entrada).
  // Sem adição, trending nº 1 em Suspense — a home não espera AniList.
  const latest = [...rows].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  )[0];
  const latestHero: HomeHeroData | null = latest
    ? {
        kind: "latest",
        title: latest.anime.title,
        backdropUrl:
          resolveAnimeBackdropUrl(latest.anime) ??
          resolveAnimePosterUrl(latest.anime),
        href: `/anime/${latest.anime.id}`,
        averageScore: latest.anime.averageScore,
        year:
          latest.anime.seasonYear ??
          latest.anime.releaseDate?.getFullYear() ??
          null,
        durationMinutes: latest.anime.durationMinutes,
        episodeCount: latest.anime.episodeCount,
        genre: latest.anime.genres[0] ?? null,
        status: latest.status,
        rating:
          latest.anime.ratings[0]?.rating != null
            ? Number(latest.anime.ratings[0].rating)
            : null,
      }
    : null;

  const stats = await buildHomeStats(profileWhere, counts, locale);

  return (
    <WorkspaceShell>
      <AnimeDashboard
        entries={entries}
        counts={counts}
        profileId={selected.id}
        profileName={selected.name}
        heroSlot={
          latestHero ? (
            <HomeHero hero={latestHero} profileName={selected.name} />
          ) : (
            <Suspense
              fallback={<HomeHero hero={null} profileName={selected.name} />}
            >
              <TrendingHero profileName={selected.name} />
            </Suspense>
          )
        }
        stats={stats}
        discoverTrending={
          <Suspense
            fallback={<DiscoverSectionSkeleton title={t("home.trending")} />}
          >
            <DiscoverSlot
              kind="trending"
              title={t("home.trending")}
              profileId={selected.id}
              inLibrary={inLibrary}
            />
          </Suspense>
        }
        discoverSeason={
          <Suspense
            fallback={<DiscoverSectionSkeleton title={t("home.seasonNow")} />}
          >
            <DiscoverSlot
              kind="season"
              title={t("home.seasonNow")}
              profileId={selected.id}
              inLibrary={inLibrary}
            />
          </Suspense>
        }
      />
    </WorkspaceShell>
  );
}

function toDiscover(
  anime: AnilistAnime,
  inLibrary: Set<number | null>,
): DiscoverEntry {
  return {
    anilistId: anime.anilistId,
    title: anime.displayTitle,
    posterUrl: upgradePosterUrl(anime.coverImageUrl),
    bannerUrl: anime.bannerImageUrl,
    averageScore: anime.averageScore,
    genre: anime.genres[0] ?? null,
    year: anime.seasonYear ?? anime.startDate?.year ?? null,
    episodeCount: anime.episodeCount,
    durationMinutes: anime.durationMinutes,
    inLibrary: inLibrary.has(anime.anilistId),
  };
}

/** Seção AniList fora do caminho crítico da home (Suspense + cache). */
async function DiscoverSlot({
  kind,
  title,
  profileId,
  inLibrary,
}: {
  kind: "trending" | "season";
  title: string;
  profileId: string;
  inLibrary: Set<number | null>;
}) {
  const raw =
    kind === "trending"
      ? await getTrendingAnilistAnime(12).catch(() => [] as AnilistAnime[])
      : await getCurrentSeasonAnilistAnime(12).catch(
          () => [] as AnilistAnime[],
        );
  return (
    <DiscoverSection
      title={title}
      items={raw.map((anime) => toDiscover(anime, inLibrary))}
      profileId={profileId}
    />
  );
}

/** Hero sem adição do perfil: trending nº 1, sem travar a home. */
async function TrendingHero({ profileName }: { profileName: string }) {
  const trending = await getTrendingAnilistAnime(1).catch(
    () => [] as AnilistAnime[],
  );
  const first = trending[0];
  const hero: HomeHeroData | null = first
    ? {
        kind: "trending",
        title: first.displayTitle,
        backdropUrl: first.bannerImageUrl ?? first.coverImageUrl,
        href: `/anime/anilist/${first.anilistId}`,
        averageScore: first.averageScore,
        year: first.seasonYear ?? first.startDate?.year ?? null,
        durationMinutes: first.durationMinutes,
        episodeCount: first.episodeCount,
        genre: first.genres[0] ?? null,
        status: null,
        rating: null,
      }
    : null;
  return <HomeHero hero={hero} profileName={profileName} />;
}

/**
 * Stats reais do perfil ativo (carrossel da home). Contagens vêm do
 * groupBy; nota média, gênero mais assistido (entre os "já assisti")
 * e atividade do mês são consultas próprias — nunca estimadas a
 * partir da lista truncada da home. Sem dado, null/0 e a UI mostra
 * o vazio honesto.
 */
async function buildHomeStats(
  profileWhere: { id: string; userId: string },
  counts: HomeStatsCounts,
  locale: Awaited<ReturnType<typeof getLocale>>,
): Promise<HomeStats> {
  const now = new Date();
  // Início do mês em America/Sao_Paulo (UTC-3, sem horário de verão).
  const parts = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "numeric",
    timeZone: "America/Sao_Paulo",
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const monthStart = new Date(Date.UTC(year, month - 1, 1, 3, 0, 0));
  const monthLabel = new Intl.DateTimeFormat(intlLocale(locale), {
    month: "long",
    timeZone: "America/Sao_Paulo",
  }).format(now);

  const [ratingAgg, completedGenres, monthActivity] = await Promise.all([
    prisma.animeRating.aggregate({
      where: { profile: profileWhere, rating: { not: null } },
      _avg: { rating: true },
      _count: { _all: true },
    }),
    prisma.animeListEntry.findMany({
      where: { profile: profileWhere, status: "COMPLETED" },
      select: { anime: { select: { genres: true } } },
    }),
    prisma.animeListEntry.count({
      where: { profile: profileWhere, updatedAt: { gte: monthStart } },
    }),
  ]);

  const genreCounts = new Map<string, number>();
  for (const entry of completedGenres) {
    for (const genre of entry.anime.genres) {
      genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
    }
  }
  const topGenreEntry = [...genreCounts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  )[0];

  return {
    completed: counts.COMPLETED,
    watching: counts.WATCHING,
    want: counts.WATCHLIST,
    averageRating:
      ratingAgg._avg.rating !== null ? Number(ratingAgg._avg.rating) : null,
    ratedCount: ratingAgg._count._all,
    topGenre: topGenreEntry
      ? { name: topGenreEntry[0], count: topGenreEntry[1] }
      : null,
    monthActivity,
    monthLabel,
  };
}

type HomeStatsCounts = {
  WATCHING: number;
  WATCHLIST: number;
  COMPLETED: number;
  PAUSED: number;
  DROPPED: number;
};
