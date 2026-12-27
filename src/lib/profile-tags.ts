/**
 * Tags pessoais, listas salvas e preferências do perfil (Fase 4, frente A).
 *
 * Módulo puro (sem imports): usado no servidor (APIs) e no cliente (UI).
 * Sem compartilhamento: cada tag/lista/preferência pertence a um perfil
 * da própria conta. Não confundir com `Anime.tags` (tags do AniList).
 */

/** Limites das tags pessoais (validados na API e refletidos na UI). */
export const TAG_NAME_MAX_LENGTH = 40;
export const TAGS_PER_PROFILE_LIMIT = 100;
export const TAGS_PER_ENTRY_LIMIT = 20;

/** Paleta fixa de cores oferecida na UI (a API aceita qualquer #rrggbb). */
export const TAG_COLOR_PALETTE: readonly string[] = [
  "#c8100a",
  "#e8452f",
  "#3040a0",
  "#5060b0",
  "#93a5f5",
  "#39406a",
  "#8b90ad",
  "#b9bdd6",
];

/** Cor padrão de exibição quando a tag não tem cor própria. */
export const TAG_DEFAULT_COLOR = "#8b90ad";

/**
 * Nome de exibição: trim + espaços internos duplicados colapsados.
 * A caixa e os acentos originais são preservados ("Ação  Favorita"
 * vira "Ação Favorita").
 */
export function normalizeTagDisplayName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/**
 * Chave de unicidade da tag dentro do perfil: sem acentos, sem caixa e
 * sem espaços duplicados. "Ação", "acao" e "  AÇÃO " colidem de
 * propósito (índice único profileId + normalizedName no banco).
 */
export function normalizeTagName(value: string): string {
  return normalizeTagDisplayName(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Cor válida de tag: #rrggbb (mesmo padrão da cor do perfil). */
export function isTagColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

/**
 * Ordenações reais da biblioteca (src/components/anime-library.tsx).
 * `defaultLibrarySort` do perfil e o parâmetro `ordem` da URL usam
 * exatamente estes valores; o padrão é "recent" (mais recentes primeiro).
 */
export const LIBRARY_SORT_KEYS = [
  "recent",
  "added",
  "title",
  "rating",
  "year",
  "progress",
] as const;

export type LibrarySortKey = (typeof LIBRARY_SORT_KEYS)[number];

export const DEFAULT_LIBRARY_SORT: LibrarySortKey = "recent";

export function isLibrarySortKey(value: unknown): value is LibrarySortKey {
  return (
    typeof value === "string" &&
    (LIBRARY_SORT_KEYS as readonly string[]).includes(value)
  );
}

/** Idiomas aceitos na preferência do perfil. */
export const PROFILE_LOCALES = ["pt", "en"] as const;
export type ProfileLocale = (typeof PROFILE_LOCALES)[number];

export function isProfileLocale(value: unknown): value is ProfileLocale {
  return value === "pt" || value === "en";
}

/**
 * Slug seguro de lista editorial salva: minúsculas, dígitos e hífens
 * simples entre trechos (ex.: "top-150", "romance"). Não depende do
 * catálogo editorial (frente B); só barra valores fora do padrão.
 */
export const SAVED_LIST_SLUG_MAX_LENGTH = 80;
const SAVED_LIST_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isSavedListSlug(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= SAVED_LIST_SLUG_MAX_LENGTH &&
    SAVED_LIST_SLUG_PATTERN.test(value)
  );
}

/** Tag pessoal como as APIs devolvem para a UI. */
export type ProfileTagSummary = {
  id: string;
  name: string;
  color: string | null;
};

export type ProfileTagWithUsage = ProfileTagSummary & { usageCount: number };
