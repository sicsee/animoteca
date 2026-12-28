export const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";

/**
 * Normaliza URLs de capa já salvas, sem recadastro:
 * AniList /cover/medium|extraLarge/ -> /cover/large/ (a API devolve medium
 * de ~155px no campo large e extraLarge responde 404 em muitos títulos;
 * large tem 460px, suficiente e confiável) e
 * TMDB /t/p/w185|w342/ -> /t/p/w500/. URL desconhecida volta intacta.
 */
export function upgradePosterUrl(url: string | null | undefined) {
  if (!url) return null;
  if (url.includes("s4.anilist.co")) {
    return url
      .replace("/cover/medium/", "/cover/large/")
      .replace("/cover/extraLarge/", "/cover/large/");
  }
  return url.replace(
    "image.tmdb.org/t/p/w185/",
    "image.tmdb.org/t/p/w500/",
  ).replace("image.tmdb.org/t/p/w342/", "image.tmdb.org/t/p/w500/");
}

export function tmdbImage(
  path: string | null | undefined,
  size: "w185" | "w342" | "w500" | "w780" | "w1280" | "original" = "w500",
) {
  if (!path) return null;
  if (path.startsWith("http://") || path.startsWith("https://")) return upgradePosterUrl(path);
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
  return tmdbImage(path, size as "w1280");
}

/** Capa do card/poster: TMDB quando houver, senão a capa do AniList (e vice-versa). */
export function resolveAnimePosterUrl(anime: {
  posterPath?: string | null;
  coverImageUrl?: string | null;
}) {
  return tmdbImage(anime.posterPath) ?? upgradePosterUrl(anime.coverImageUrl);
}

/** Backdrop do hero: TMDB quando houver, senão banner/capa do AniList. */
export function resolveAnimeBackdropUrl(anime: {
  backdropPath?: string | null;
  bannerImageUrl?: string | null;
  coverImageUrl?: string | null;
}) {
  return tmdbImage(anime.backdropPath, "w1280") ?? anime.bannerImageUrl ?? upgradePosterUrl(anime.coverImageUrl);
}
