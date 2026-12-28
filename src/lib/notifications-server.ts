import "server-only";

import { prisma } from "@/lib/db";
import { getAnilistAnimeExtras } from "@/lib/anilist";
import { resolveAnimePosterUrl } from "@/lib/tmdb-image";
import { formatDate, translator, type Locale } from "@/lib/i18n";

export type HomeNotification = {
  id: string;
  kind: "sequel" | "airing" | "upcoming";
  title: string;
  detail: string | null;
  href: string;
  posterUrl: string | null;
};

/**
 * Novidades do sino (temporada nova SEQUEL dos concluídos, em
 * exibição, estreia futura) — só dado real. Fora do caminho da
 * home desde 2026-12-27: o header busca via /api/notifications
 * depois que a tela já abriu, sem travar o primeiro paint.
 */
export async function buildNotifications(
  profileWhere: { id: string; userId: string },
  locale: Locale,
): Promise<HomeNotification[]> {
  const t = translator(locale);
  const owner = await prisma.profile.findFirst({
    where: profileWhere,
    select: { dismissedNotificationKeys: true },
  });
  const dismissed = new Set(owner?.dismissedNotificationKeys ?? []);
  const rows = await prisma.animeListEntry.findMany({
    where: { profile: profileWhere },
    orderBy: { updatedAt: "desc" },
    take: 240,
    select: {
      status: true,
      anime: {
        select: {
          id: true,
          anilistId: true,
          title: true,
          posterPath: true,
          coverImageUrl: true,
          releaseStatus: true,
          nextAiringAt: true,
        },
      },
    },
  });
  const now = new Date();
  const notifications: HomeNotification[] = [];
  const inLibrary = new Set(
    rows.map((row) => row.anime.anilistId).filter((id) => id !== null),
  );

  for (const row of rows) {
    if (row.status !== "WATCHING" && row.status !== "WATCHLIST") continue;
    const { anime } = row;
    if (anime.nextAiringAt && anime.nextAiringAt > now) {
      notifications.push({
        id: `airing-${anime.id}-${anime.nextAiringAt.getTime()}`,
        kind: "airing",
        title: anime.title,
        detail: t("bell.nextEpisode", {
          date: formatDate(locale, anime.nextAiringAt),
        }),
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

  return notifications.filter((item) => !dismissed.has(item.id)).slice(0, 12);
}
