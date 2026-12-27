import "server-only";

import { isTmdbConfigured, parseYear, searchMovies, searchTv } from "@/lib/tmdb";

/**
 * Correspondência conservadora AniList -> TMDB.
 *
 * Só une os dois registros quando TODAS as condições valem:
 * 1. Tipo compatível: format MOVIE procura filme no TMDB; qualquer outro
 *    format procura série (tv).
 * 2. Ano de lançamento igual ou a no máximo 1 ano de distância, com os dois
 *    anos conhecidos. Ano desconhecido (de qualquer lado) = sem união.
 * 3. Título normalizado exatamente igual entre algum título do AniList
 *    (romaji/english/native) e o título localizado (pt-BR) ou o título
 *    original do candidato TMDB. Normalização: minúsculas, sem acentos,
 *    sem pontuação e sem espaços extras/duplicados.
 *
 * Sem correspondência confiável retorna null e o anime segue só com AniList
 * (tmdbId null), sem bloquear a adição.
 */

export type AnilistMatchInput = {
  /** Format do AniList (TV, MOVIE, OVA, ...), quando conhecido. */
  format: string | null;
  /** Ano de lançamento do AniList (seasonYear ou ano do startDate). */
  year: number | null;
  /** Títulos conhecidos: romaji, english e native (nulos são ignorados). */
  titles: Array<string | null | undefined>;
};

export type TmdbMatchCandidate = {
  tmdbId: number;
  kind: "SERIES" | "MOVIE";
  /** Título localizado (pt-BR) retornado pelo TMDB. */
  title: string;
  /** Título original retornado pelo TMDB. */
  originalTitle: string | null;
  overview: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  /** Data de lançamento/estreia (YYYY-MM-DD) ou null. */
  releaseDate: string | null;
  year: number | null;
};

export function normalizeAnimeTitle(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Avalia candidatos já buscados e devolve o primeiro que satisfaz a regra
 * conservadora, ou null. Exportado para ser testável sem rede.
 */
export function pickTmdbMatch(
  input: AnilistMatchInput,
  candidates: TmdbMatchCandidate[],
): TmdbMatchCandidate | null {
  if (input.year === null) return null;
  const expectedKind = input.format === "MOVIE" ? "MOVIE" : "SERIES";
  const wantedTitles = new Set(
    input.titles.map(normalizeAnimeTitle).filter(Boolean),
  );
  if (wantedTitles.size === 0) return null;

  for (const candidate of candidates) {
    if (candidate.kind !== expectedKind) continue;
    if (candidate.year === null) continue;
    if (Math.abs(candidate.year - input.year) > 1) continue;
    const candidateTitles = [candidate.title, candidate.originalTitle]
      .map(normalizeAnimeTitle)
      .filter(Boolean);
    if (candidateTitles.some((title) => wantedTitles.has(title))) {
      return candidate;
    }
  }
  return null;
}

/**
 * Busca candidatos no TMDB (um por título conhecido, no tipo compatível) e
 * aplica a regra conservadora. Qualquer falha do TMDB (sem chave, rede,
 * rate limit) resulta em null: a ausência de match nunca bloqueia o fluxo
 * AniList.
 */
export async function findTmdbMatchForAnilist(
  input: AnilistMatchInput,
): Promise<TmdbMatchCandidate | null> {
  if (input.year === null || !isTmdbConfigured()) return null;
  const titles = Array.from(
    new Set(input.titles.map((title) => title?.trim()).filter(Boolean)),
  ) as string[];
  if (titles.length === 0) return null;

  const isMovie = input.format === "MOVIE";
  const candidates: TmdbMatchCandidate[] = [];
  const seen = new Set<string>();

  for (const title of titles) {
    try {
      if (isMovie) {
        const response = await searchMovies(title);
        for (const item of response.results) {
          const key = `MOVIE-${item.id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          candidates.push({
            tmdbId: item.id,
            kind: "MOVIE",
            title: item.title,
            originalTitle: item.original_title || null,
            overview: item.overview || null,
            posterPath: item.poster_path || null,
            backdropPath: item.backdrop_path || null,
            releaseDate: item.release_date || null,
            year: parseYear(item.release_date),
          });
        }
      } else {
        const response = await searchTv(title);
        for (const item of response.results) {
          const key = `SERIES-${item.id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          candidates.push({
            tmdbId: item.id,
            kind: "SERIES",
            title: item.name,
            originalTitle: item.original_name || null,
            overview: item.overview || null,
            posterPath: item.poster_path || null,
            backdropPath: item.backdrop_path || null,
            releaseDate: item.first_air_date || null,
            year: parseYear(item.first_air_date),
          });
        }
      }
    } catch {
      // Um título que falha não impede tentar os demais nem o fluxo AniList.
      continue;
    }
    const match = pickTmdbMatch(input, candidates);
    if (match) return match;
  }

  return pickTmdbMatch(input, candidates);
}
