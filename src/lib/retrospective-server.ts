import "server-only";

import { prisma } from "@/lib/db";

/**
 * Retrospectiva mensal do perfil ativo, sem compartilhamento: só a
 * página. Versão A "só status" (2026-12-27): nada de episódio,
 * progresso ou tempo estimado.
 *
 * Fontes (só dados reais já registrados):
 * - Concluídos: AnimeListEntry status COMPLETED com completedAt no mês.
 * - Notas/favoritos: AnimeRating.updatedAt no mês (não há createdAt;
 *   é "avaliação atualizada no mês", como no histórico).
 * - Gêneros: contagem por título distinto concluído no mês.
 * - Tags pessoais: AnimeEntryTag das entradas concluídas no mês.
 * - Dias com atividade: dias de conclusão ou de avaliação no mês.
 *
 * O mês é o mês civil em America/Sao_Paulo (mesmo fuso do histórico),
 * convertido para instantes UTC para consultar o banco.
 */

export const RETROSPECTIVE_TIME_ZONE = "America/Sao_Paulo";

export type RetrospectiveAnimeRef = {
  id: string;
  title: string;
  posterPath: string | null;
  coverImageUrl: string | null;
};

export type MonthlyRetrospective = {
  year: number;
  month: number;
  completed: Array<
    RetrospectiveAnimeRef & { completedAt: string; isMovie: boolean }
  >;
  ratingsCount: number;
  averageRating: number | null;
  bestRated: (RetrospectiveAnimeRef & { rating: number }) | null;
  favorites: RetrospectiveAnimeRef[];
  topGenres: Array<{ genre: string; titles: number }>;
  topTags: Array<{ id: string; name: string; color: string | null; titles: number }>;
  activeDays: number;
  previous: {
    year: number;
    month: number;
    completedCount: number;
    ratingsCount: number;
  };
};

/** Ano/mês civis atuais em São Paulo. */
export function currentSaoPauloYearMonth(now = new Date()): {
  year: number;
  month: number;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: RETROSPECTIVE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  return { year: get("year"), month: get("month") };
}

function timeZoneOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour") % 24,
    get("minute"),
    get("second"),
  );
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Instante UTC da meia-noite de São Paulo no dia 1º do mês dado. */
function monthStartUtc(year: number, month: number): Date {
  const guess = Date.UTC(year, month - 1, 1);
  let utc = guess - timeZoneOffsetMs(new Date(guess), RETROSPECTIVE_TIME_ZONE);
  // Segunda passada para bordas de horário de verão histórico.
  utc = guess - timeZoneOffsetMs(new Date(utc), RETROSPECTIVE_TIME_ZONE);
  return new Date(utc);
}

function monthRange(year: number, month: number): { start: Date; end: Date } {
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return { start: monthStartUtc(year, month), end: monthStartUtc(nextYear, nextMonth) };
}

function dayKeySaoPaulo(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: RETROSPECTIVE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const animeSelect = {
  id: true,
  title: true,
  posterPath: true,
  coverImageUrl: true,
  kind: true,
  format: true,
  genres: true,
} as const;

type MonthMetrics = {
  completed: MonthlyRetrospective["completed"];
  ratingsCount: number;
  averageRating: number | null;
  bestRated: MonthlyRetrospective["bestRated"];
  favorites: RetrospectiveAnimeRef[];
  topGenres: MonthlyRetrospective["topGenres"];
  topTags: MonthlyRetrospective["topTags"];
  activeDays: number;
};

async function loadMonthMetrics(
  profileId: string,
  year: number,
  month: number,
): Promise<MonthMetrics> {
  const { start, end } = monthRange(year, month);
  const inMonth = { gte: start, lt: end };

  const [completedEntries, ratingRows, favoriteRows, entryTags] =
    await Promise.all([
      prisma.animeListEntry.findMany({
        where: { profileId, status: "COMPLETED", completedAt: inMonth },
        orderBy: { completedAt: "asc" },
        select: { completedAt: true, anime: { select: animeSelect } },
      }),
      prisma.animeRating.findMany({
        where: { profileId, rating: { not: null }, updatedAt: inMonth },
        orderBy: [{ rating: "desc" }, { updatedAt: "desc" }],
        select: { rating: true, updatedAt: true, anime: { select: animeSelect } },
      }),
      prisma.animeRating.findMany({
        where: { profileId, isFavorite: true, updatedAt: inMonth },
        orderBy: { updatedAt: "desc" },
        select: { anime: { select: animeSelect } },
      }),
      prisma.animeEntryTag.findMany({
        where: {
          entry: { profileId, status: "COMPLETED", completedAt: inMonth },
        },
        select: {
          tag: { select: { id: true, name: true, color: true } },
        },
      }),
    ]);

  const genresByAnimeId = new Map<string, string[]>();
  const activeDayKeys = new Set<string>();

  for (const row of ratingRows) {
    activeDayKeys.add(dayKeySaoPaulo(row.updatedAt));
  }

  const completed: MonthlyRetrospective["completed"] = [];
  for (const entry of completedEntries) {
    const anime = entry.anime;
    const isMovie = anime.kind === "MOVIE" || anime.format === "MOVIE";
    genresByAnimeId.set(anime.id, anime.genres);
    if (entry.completedAt) activeDayKeys.add(dayKeySaoPaulo(entry.completedAt));
    completed.push({
      id: anime.id,
      title: anime.title,
      posterPath: anime.posterPath,
      coverImageUrl: anime.coverImageUrl,
      completedAt: (entry.completedAt ?? start).toISOString(),
      isMovie,
    });
  }

  const ratingValues = ratingRows
    .map((row) => (row.rating === null ? null : Number(row.rating)))
    .filter((value): value is number => value !== null);
  const bestRow = ratingRows.find((row) => row.rating !== null);

  const genreCounts = new Map<string, number>();
  for (const genres of genresByAnimeId.values()) {
    for (const genre of new Set(genres)) {
      genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
    }
  }
  const topGenres = [...genreCounts.entries()]
    .map(([genre, titles]) => ({ genre, titles }))
    .sort((a, b) => b.titles - a.titles || a.genre.localeCompare(b.genre))
    .slice(0, 6);

  const tagCounts = new Map<
    string,
    { id: string; name: string; color: string | null; titles: number }
  >();
  for (const row of entryTags) {
    const current = tagCounts.get(row.tag.id);
    if (current) current.titles += 1;
    else tagCounts.set(row.tag.id, { ...row.tag, titles: 1 });
  }
  const topTags = [...tagCounts.values()]
    .sort((a, b) => b.titles - a.titles || a.name.localeCompare(b.name))
    .slice(0, 8);

  return {
    completed,
    ratingsCount: ratingValues.length,
    averageRating: ratingValues.length
      ? ratingValues.reduce((sum, value) => sum + value, 0) / ratingValues.length
      : null,
    bestRated: bestRow
      ? {
          id: bestRow.anime.id,
          title: bestRow.anime.title,
          posterPath: bestRow.anime.posterPath,
          coverImageUrl: bestRow.anime.coverImageUrl,
          rating: Number(bestRow.rating),
        }
      : null,
    favorites: favoriteRows.map((row) => ({
      id: row.anime.id,
      title: row.anime.title,
      posterPath: row.anime.posterPath,
      coverImageUrl: row.anime.coverImageUrl,
    })),
    topGenres,
    topTags,
    activeDays: activeDayKeys.size,
  };
}

export async function loadMonthlyRetrospective(
  profileId: string,
  year: number,
  month: number,
): Promise<MonthlyRetrospective> {
  const previousYear = month === 1 ? year - 1 : year;
  const previousMonth = month === 1 ? 12 : month - 1;

  const [current, previous] = await Promise.all([
    loadMonthMetrics(profileId, year, month),
    loadMonthMetrics(profileId, previousYear, previousMonth),
  ]);

  return {
    year,
    month,
    ...current,
    previous: {
      year: previousYear,
      month: previousMonth,
      completedCount: previous.completed.length,
      ratingsCount: previous.ratingsCount,
    },
  };
}
