export const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";

export function tmdbImage(
  path: string | null | undefined,
  size: "w185" | "w342" | "w500" | "w780" | "original" = "w500",
) {
  if (!path) return null;
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${TMDB_IMAGE_BASE}/${size}${clean}`;
}

export function tmdbPosterUrl(
  path: string | null | undefined,
  size: string = "w500",
) {
  return tmdbImage(path, size as "w500");
}

export function tmdbBackdropUrl(
  path: string | null | undefined,
  size: string = "w1280",
) {
  return tmdbImage(path, size as "w780");
}

/** Capa do card/poster: TMDB quando houver, senão a capa do AniList (e vice-versa). */
export function resolveAnimePosterUrl(anime: {
  posterPath?: string | null;
  coverImageUrl?: string | null;
}) {
  return tmdbImage(anime.posterPath) ?? anime.coverImageUrl ?? null;
}

/** Backdrop do hero: TMDB quando houver, senão banner/capa do AniList. */
export function resolveAnimeBackdropUrl(anime: {
  backdropPath?: string | null;
  bannerImageUrl?: string | null;
  coverImageUrl?: string | null;
}) {
  return tmdbImage(anime.backdropPath, "w780") ?? anime.bannerImageUrl ?? anime.coverImageUrl ?? null;
}
