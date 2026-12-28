import type { Metadata } from "next";
import {
  AnimeDashboard,
  type DiscoverEntry,
  type HomeHero,
  type HomeNotification,
  type ShelfEntry,
} from "@/components/anime-dashboard";
import { WorkspaceShell } from "@/components/workspace-shell";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { formatDate, translator } from "@/lib/i18n";
import {
  getAnilistAnimeExtras,
  getCurrentSeasonAnilistAnime,
  getTrendingAnilistAnime,
  type AnilistAnime,
} from "@/lib/anilist";
import {
  resolveAnimeBackdropUrl,
  resolveAnimePosterUrl,
} from "@/lib/tmdb-image";
import { getLocale } from "@/lib/locale";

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
 * fingindo que é do perfil), Favoritos (máx. 3 manuais), Assistindo,
 * Quero ver, Em alta agora e Temporada atual (AniList, cache de
 * 30 min do módulo; falha vira seção vazia honesta, home não quebra).
 * Só status, sem episódio. Sino: temporada nova (relação SEQUEL no
 * AniList dos concluídos recentes), em exibição (nextAiringAt
 * futuro) e estreia futura — só dado real.
 */
async function Dashboard() {
  const { data } = await auth.getSession();
  if (!data?.user) redirect("/auth/sign-in");
  const locale = await getLocale();
  const t = translator(locale);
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

  // Descoberta AniList: sequencial (não em paralelo) para não tomar
  // 429 de burst; com o cache de 30 min do módulo, o custo é só na
  // primeira home de cada janela. Falha = lista vazia, sem inventar.
  const trendingRaw = await getTrendingAnilistAnime(12).catch(
    () => [] as AnilistAnime[],
  );
  const seasonRaw = await getCurrentSeasonAnilistAnime(12).catch(
    () => [] as AnilistAnime[],
  );
  const inLibrary = new Set(
    rows.map((row) => row.anime.anilistId).filter((id) => id !== null),
  );
  const toDiscover = (anime: AnilistAnime): DiscoverEntry => ({
    anilistId: anime.anilistId,
    title: anime.displayTitle,
    posterUrl: anime.coverImageUrl,
    bannerUrl: anime.bannerImageUrl,
    averageScore: anime.averageScore,
    genre: anime.genres[0] ?? null,
    year: anime.seasonYear ?? anime.startDate?.year ?? null,
    episodeCount: anime.episodeCount,
    durationMinutes: anime.durationMinutes,
    inLibrary: inLibrary.has(anime.anilistId),
  });
  const trending = trendingRaw.map(toDiscover);
  const season = seasonRaw.map(toDiscover);

  // Hero: última coisa adicionada pelo perfil (createdAt da entrada).
  // Sem adição, trending nº 1 rotulado como em alta; sem AniList,
  // hero sem imagem (a UI mostra convite, nunca um título inventado).
  const latest = [...rows].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  )[0];
  const hero: HomeHero | null = latest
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
      }
    : trending[0]
      ? {
          kind: "trending",
          title: trending[0].title,
          backdropUrl: trending[0].bannerUrl ?? trending[0].posterUrl,
          href: `/anime/anilist/${trending[0].anilistId}`,
          averageScore: trending[0].averageScore,
          year: trending[0].year,
          durationMinutes: trending[0].durationMinutes,
          episodeCount: trending[0].episodeCount,
          genre: trending[0].genre,
        }
      : null;

  const notifications = await buildNotifications(rows, t, locale);

  return (
    <WorkspaceShell>
      <AnimeDashboard
        entries={entries}
        counts={counts}
        profileId={selected?.id ?? ""}
        profileName={selected?.name ?? ""}
        notifications={notifications}
        hero={hero}
        trending={trending}
        season={season}
      />
    </WorkspaceShell>
  );
}

type Row = {
  status: string;
  anime: {
    id: string;
    anilistId: number | null;
    title: string;
    posterPath: string | null;
    coverImageUrl: string | null;
    releaseStatus: string | null;
    nextAiringAt: Date | null;
  };
};

async function buildNotifications(
  rows: Row[],
  t: ReturnType<typeof translator>,
  locale: Awaited<ReturnType<typeof getLocale>>,
): Promise<HomeNotification[]> {
  const now = new Date();
  const notifications: HomeNotification[] = [];
  const inLibrary = new Set(
    rows.map((row) => row.anime.anilistId).filter((id) => id !== null),
  );

  // Em exibição / estreia futura, direto dos dados salvos do AniList.
  for (const row of rows) {
    if (row.status !== "WATCHING" && row.status !== "WATCHLIST") continue;
    const { anime } = row;
    if (anime.nextAiringAt && anime.nextAiringAt > now) {
      notifications.push({
        id: `airing-${anime.id}`,
        kind: "airing",
        title: anime.title,
        detail: t("bell.nextEpisode", { date: formatDate(locale, anime.nextAiringAt) }),
        href: `/anime/${anime.id}`,
        posterUrl: resolveAnimePosterUrl(anime),
      });
    } else if (anime.releaseStatus === "NOT_YET_RELEASED") {
      notifications.push({
        id: `upcoming-${anime.id}`,
        kind: "upcoming",
        title: anime.title,
        detail: null,
        href: `/anime/${anime.id}`,
        posterUrl: resolveAnimePosterUrl(anime),
      });
    }
  }

  // Temporada nova: relação SEQUEL (AniList) dos concluídos/favoritos
  // recentes que ainda não está na prateleira. Limitado e com cache
  // do módulo AniList; falha de rede = sem item, nunca inventado.
  const candidates = rows
    .filter((row) => row.status === "COMPLETED" && row.anime.anilistId !== null)
    .slice(0, 6);
  const extrasList = await Promise.all(
    candidates.map(async (row) => {
      try {
        return { row, extras: await getAnilistAnimeExtras(row.anime.anilistId!) };
      } catch {
        return { row, extras: null };
      }
    }),
  );
  for (const { row, extras } of extrasList) {
    const sequel = extras?.relations.find(
      (relation) =>
        relation.relationType === "SEQUEL" && !inLibrary.has(relation.anilistId),
    );
    if (sequel) {
      notifications.unshift({
        id: `sequel-${sequel.anilistId}`,
        kind: "sequel",
        title: row.anime.title,
        detail: sequel.displayTitle,
        href: `/anime/anilist/${sequel.anilistId}`,
        posterUrl: sequel.coverImageUrl,
      });
    }
  }

  return notifications.slice(0, 12);
}
