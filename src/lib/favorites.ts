/**
 * Favoritos da home (base aprovada 2026-12-27): no máximo 3, escolhidos
 * manualmente pelo perfil. Reusa `AnimeRating.isFavorite` que já existia
 * — sem migration e sem apagar favoritos antigos: o limite vale ao
 * adicionar/trocar (servidor e UI); se um perfil legado tiver mais de 3,
 * a home mostra os 3 mais recentes e o editor pede para deixar até 3.
 */
export const MAX_FAVORITES = 3;

/** Valida a lista de favoritos enviada pelo editor (ids únicos, até 3). */
export function isValidFavoriteIds(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_FAVORITES &&
    value.every((item) => typeof item === "string" && item.length > 0) &&
    new Set(value).size === value.length
  );
}

/**
 * Nota armazenada (0–10, uma casa decimal) exibida em 5 estrelas:
 * estrelas = nota / 2, com meia estrela quando a nota é ímpar
 * (ex.: 9 → 4,5 estrelas; 8,5 → 4,25 → arredonda p/ 4,5 na exibição).
 */
export function ratingToStars(rating: number | null): number {
  if (rating === null || !Number.isFinite(rating)) return 0;
  const clamped = Math.min(10, Math.max(0, rating));
  return Math.round(clamped) / 2;
}

/** Estrelas tocadas (0,5–5) de volta para a nota armazenada (1–10). */
export function starsToRating(stars: number): number {
  return Math.min(10, Math.max(1, Math.round(stars * 2)));
}
