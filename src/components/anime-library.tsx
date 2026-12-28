"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { BookmarkX, Ellipsis, Heart, Search, SlidersHorizontal, Star, X } from "lucide-react";
import { StatusSheet, type StatusSheetItem } from "@/components/status-sheet";
import { resolveAnimePosterUrl } from "@/lib/tmdb-image";
import {
  ANIME_STATUS_ORDER,
  isAnimeListStatus,
  type AnimeListStatusValue,
} from "@/lib/anime-status";
import { useLocale } from "@/components/locale-provider";
import {
  formatDate,
  formatLabel,
  formatNumber,
  formatRating,
  intlLocale,
  statusLabel,
  translate,
  type Locale,
  type MessageKey,
} from "@/lib/i18n";
import { playUiSound } from "@/lib/ui-sounds";
import { ratingToStars } from "@/lib/favorites";
import { resolveActiveProfile } from "@/lib/active-profile-client";
import { useToast } from "@/components/toast-provider";
import {
  isLibrarySortKey,
  TAG_DEFAULT_COLOR,
  type LibrarySortKey,
  type ProfileTagSummary,
} from "@/lib/profile-tags";

type Entry = {
  id: string;
  status: AnimeListStatusValue;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt?: string;
  updatedAt: string;
  /** Tags pessoais do perfil aplicadas à entrada (Fase 4). */
  tags?: ProfileTagSummary[];
  anime: {
    id: string;
    title: string;
    originalTitle?: string | null;
    titleRomaji?: string | null;
    titleEnglish?: string | null;
    titleNative?: string | null;
    kind: "SERIES" | "MOVIE";
    format?: string | null;
    genres?: string[];
    posterPath: string | null;
    coverImageUrl?: string | null;
    releaseDate: string | null;
    seasonYear?: number | null;
    ratings: Array<{
      rating: string | null;
      review: string | null;
      isFavorite?: boolean;
    }>;
  };
};

type StatusFilter = "ALL" | AnimeListStatusValue;
// Valores reais de ordenação, compartilhados com /api/settings
// (defaultLibrarySort) via src/lib/profile-tags.ts.
type SortKey = LibrarySortKey;

const PAGE_SIZE = 24;

const API_ERROR_KEYS: Record<string, MessageKey> = {
  UNAUTHENTICATED: "error.sessionExpired",
  PROFILE_NOT_FOUND: "error.profileNotFound",
  ANIME_NOT_FOUND: "error.animeNotFound",
  INVALID_STATUS: "error.invalidStatus",
};

function apiErrorMessage(data: unknown, fallback: string, locale: Locale) {
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (typeof record.message === "string" && record.message) return record.message;
    if (typeof record.error === "string" && record.error) {
      const key = API_ERROR_KEYS[record.error];
      return key ? translate(locale, key) : fallback;
    }
  }
  return fallback;
}

function formatEntryDate(value: string | null | undefined, locale: Locale) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return formatDate(locale, date);
}

/** Minúsculas sem acentos, para a busca casar "pokemon" com "Pokémon". */
function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function entryYear(item: Entry): number | null {
  if (item.anime.seasonYear) return item.anime.seasonYear;
  const year = item.anime.releaseDate ? Number(item.anime.releaseDate.slice(0, 4)) : NaN;
  return Number.isFinite(year) && year > 0 ? year : null;
}

function entryFormat(item: Entry): string {
  return item.anime.format ?? item.anime.kind;
}

function entryRating(item: Entry): number | null {
  const rating = item.anime.ratings[0]?.rating;
  return rating == null ? null : Number(rating);
}

function paramValue(
  searchParams: Record<string, string | string[] | undefined> | undefined,
  key: string,
): string {
  const value = searchParams?.[key];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export function AnimeLibrary({
  initialStatus,
  searchParams,
  initialProfileId,
  initialDefaultSort,
}: {
  initialStatus?: AnimeListStatusValue;
  /** searchParams da página, para restaurar filtros de um link compartilhado/recarregado. */
  searchParams?: Record<string, string | string[] | undefined>;
  /** Perfil ativo vindo do servidor: entradas carregam sem cascata. */
  initialProfileId?: string;
  initialDefaultSort?: string;
}) {
  const pathname = usePathname();
  const { locale, t } = useLocale();
  const defaultStatus: StatusFilter = initialStatus ?? "ALL";

  const [entries, setEntries] = useState<Entry[]>([]);
  const [status, setStatus] = useState<StatusFilter>(() => {
    const fromUrl = paramValue(searchParams, "status");
    if (fromUrl === "ALL") return "ALL";
    return isAnimeListStatus(fromUrl) ? fromUrl : defaultStatus;
  });
  const [query, setQuery] = useState(() => paramValue(searchParams, "q"));
  const [genre, setGenre] = useState(() => paramValue(searchParams, "genero"));
  const [year, setYear] = useState(() => paramValue(searchParams, "ano"));
  const [format, setFormat] = useState(() => paramValue(searchParams, "formato"));
  const [minRating, setMinRating] = useState(() => paramValue(searchParams, "nota"));
  const [favoritesOnly, setFavoritesOnly] = useState(
    () => paramValue(searchParams, "favoritos") === "1",
  );
  // Filtro por tag pessoal: parâmetro `tag` guarda o ID da tag (estável
  // mesmo se a tag for renomeada; o nome normalizado mudaria no rename).
  const [tag, setTag] = useState(() => paramValue(searchParams, "tag"));
  const sortFromUrl = paramValue(searchParams, "ordem");
  const [sort, setSort] = useState<SortKey>(() =>
    isLibrarySortKey(sortFromUrl)
      ? sortFromUrl
      : isLibrarySortKey(initialDefaultSort)
        ? initialDefaultSort
        : "recent",
  );
  // Ordenação padrão das configurações, aplicada só quando a URL não
  // traz `ordem` (link compartilhado/recarregado manda).
  const [defaultSort, setDefaultSort] = useState<SortKey>(() =>
    isLibrarySortKey(initialDefaultSort) ? initialDefaultSort : "recent",
  );
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  // Erro de carga é estado próprio (não vira "biblioteca vazia").
  const [loadError, setLoadError] = useState("");
  // Busca com debounce: o input responde na hora, o filtro espera parar.
  const [queryInput, setQueryInput] = useState(query);
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(queryInput), 250);
    return () => window.clearTimeout(timer);
  }, [queryInput]);
  // Filtros extras em sheet compacto (2026-12-27): fechado por
  // padrão para as capas aparecerem cedo; contagem no botão.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [openActionsId, setOpenActionsId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Entry | null>(null);
  const [profileId, setProfileId] = useState(initialProfileId ?? "");
  const toast = useToast();

  async function load(profile: string) {
    setLoading(true);
    try {
      const params = new URLSearchParams({ profileId: profile });
      const response = await fetch(`/api/anime/entries?${params}`, { cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(apiErrorMessage(data, t("library.loadError"), locale));
      setEntries(Array.isArray(data?.entries) ? data.entries : []);
      setLoadError("");
    } catch (error) {
      // Erro não é biblioteca vazia: painel próprio com "Tentar de novo".
      setLoadError(error instanceof Error && error.message ? error.message : t("library.loadError"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Perfil veio do servidor: entradas já carregam pelo efeito abaixo.
    if (initialProfileId) return;
    // Fallback: perfil ativo do tracker (cookie/servidor).
    let cancelled = false;
    void resolveActiveProfile().then((result) => {
      if (cancelled) return;
      if (result.status === "unauthenticated") {
        window.location.replace("/auth/sign-in");
        return;
      }
      if (result.status !== "ok") return;
      const id = result.profile.id;
      setProfileId(id);
      if (!isLibrarySortKey(sortFromUrl)) {
        void fetch(`/api/settings?profileId=${encodeURIComponent(id)}`, { cache: "no-store" })
          .then((response) => (response.ok ? response.json() : null))
          .then((data) => {
            if (data && isLibrarySortKey(data.defaultLibrarySort)) {
              setDefaultSort(data.defaultLibrarySort);
              setSort(data.defaultLibrarySort);
            }
          })
          .catch(() => {});
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (profileId) void load(profileId); }, [profileId]);

  // Sincroniza os filtros com a URL (replaceState, sem recarregar nem
  // refazer a busca): o link pode ser compartilhado/recarregado e as
  // páginas /library e /watchlist restauram o estado via searchParams.
  useEffect(() => {
    const params = new URLSearchParams();
    if (status !== defaultStatus) params.set("status", status);
    if (query.trim()) params.set("q", query.trim());
    if (genre) params.set("genero", genre);
    if (year) params.set("ano", year);
    if (format) params.set("formato", format);
    if (minRating) params.set("nota", minRating);
    if (favoritesOnly) params.set("favoritos", "1");
    if (tag) params.set("tag", tag);
    if (sort !== defaultSort) params.set("ordem", sort);
    const next = params.toString() ? `${pathname}?${params}` : pathname;
    if (next !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(null, "", next);
    }
  }, [status, query, genre, year, format, minRating, favoritesOnly, tag, sort, pathname, defaultStatus, defaultSort]);

  // Qualquer mudança de filtro/ordenação volta para a primeira página.
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [status, query, genre, year, format, minRating, favoritesOnly, tag, sort]);

  const genreOptions = useMemo(
    () =>
      [...new Set(entries.flatMap((item) => item.anime.genres ?? []))].sort((a, b) =>
        a.localeCompare(b, intlLocale(locale)),
      ),
    [entries, locale],
  );
  const yearOptions = useMemo(
    () =>
      [...new Set(entries.map(entryYear).filter((value): value is number => value !== null))].sort(
        (a, b) => b - a,
      ),
    [entries],
  );
  const formatOptions = useMemo(
    () => [...new Set(entries.map(entryFormat))].sort(),
    [entries],
  );
  // Tags pessoais em uso na biblioteca, com a contagem de títulos de cada
  // uma (todos os status), para o seletor de filtro.
  const tagOptions = useMemo(() => {
    const byId = new Map<string, ProfileTagSummary & { count: number }>();
    for (const item of entries) {
      for (const itemTag of item.tags ?? []) {
        const current = byId.get(itemTag.id);
        if (current) current.count += 1;
        else byId.set(itemTag.id, { ...itemTag, count: 1 });
      }
    }
    return [...byId.values()].sort((a, b) =>
      a.name.localeCompare(b.name, intlLocale(locale)),
    );
  }, [entries, locale]);

  // Filtros vindos da URL que não existem mais nos entries são limpos.
  useEffect(() => {
    if (!entries.length) return;
    if (genre && !genreOptions.includes(genre)) setGenre("");
    if (year && !yearOptions.includes(Number(year))) setYear("");
    if (format && !formatOptions.includes(format)) setFormat("");
    if (tag && !tagOptions.some((option) => option.id === tag)) setTag("");
  }, [entries, genre, year, format, tag, genreOptions, yearOptions, formatOptions, tagOptions]);

  /** Entries após todos os filtros, exceto o de status (base das contagens das abas). */
  const filteredWithoutStatus = useMemo(() => {
    const normalizedQuery = normalizeText(query);
    const min = minRating ? Number(minRating) : null;
    return entries.filter((item) => {
      if (normalizedQuery) {
        const haystack = normalizeText(
          [
            item.anime.title,
            item.anime.originalTitle,
            item.anime.titleRomaji,
            item.anime.titleEnglish,
            item.anime.titleNative,
          ]
            .filter(Boolean)
            .join(" "),
        );
        if (!haystack.includes(normalizedQuery)) return false;
      }
      if (genre && !(item.anime.genres ?? []).includes(genre)) return false;
      if (year && entryYear(item) !== Number(year)) return false;
      if (format && entryFormat(item) !== format) return false;
      if (min !== null) {
        const rating = entryRating(item);
        if (rating === null || rating < min) return false;
      }
      if (favoritesOnly && !item.anime.ratings[0]?.isFavorite) return false;
      // Tag entra aqui (antes das contagens das abas), então os números
      // das abas já respeitam o filtro de tag.
      if (tag && !(item.tags ?? []).some((itemTag) => itemTag.id === tag)) return false;
      return true;
    });
  }, [entries, query, genre, year, format, minRating, favoritesOnly, tag]);

  // Contagens das abas respeitam os demais filtros (só ignoram o status),
  // para o número da aba bater com o que aparece ao clicar nela.
  const counts = useMemo(() => {
    const result: Record<StatusFilter, number> = {
      ALL: filteredWithoutStatus.length,
      WATCHLIST: 0,
      WATCHING: 0,
      PAUSED: 0,
      DROPPED: 0,
      COMPLETED: 0,
    };
    for (const item of filteredWithoutStatus) {
      if (item.status in result) result[item.status] += 1;
    }
    return result;
  }, [filteredWithoutStatus]);

  const visible = useMemo(() => {
    const filtered = filteredWithoutStatus.filter(
      (item) => status === "ALL" || item.status === status,
    );
    const byTitle = (a: Entry, b: Entry) => a.anime.title.localeCompare(b.anime.title, intlLocale(locale));
    return [...filtered].sort((a, b) => {
      switch (sort) {
        case "title":
          return byTitle(a, b);
        case "added":
          return (
            new Date(b.createdAt ?? b.updatedAt).getTime() -
              new Date(a.createdAt ?? a.updatedAt).getTime() || byTitle(a, b)
          );
        case "rating": {
          const ratingA = entryRating(a);
          const ratingB = entryRating(b);
          if (ratingA === null && ratingB === null) return byTitle(a, b);
          if (ratingA === null) return 1; // sem nota por último
          if (ratingB === null) return -1;
          return ratingB - ratingA || byTitle(a, b);
        }
        case "year": {
          const yearA = entryYear(a);
          const yearB = entryYear(b);
          if (yearA === null && yearB === null) return byTitle(a, b);
          if (yearA === null) return 1;
          if (yearB === null) return -1;
          return yearB - yearA || byTitle(a, b);
        }
        default:
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime() || byTitle(a, b);
      }
    });
  }, [filteredWithoutStatus, status, sort, locale]);

  const paged = visible.slice(0, visibleCount);
  const hasActiveFilters = Boolean(
    query.trim() || genre || year || format || minRating || favoritesOnly || tag,
  );

  function clearFilters() {
    setQueryInput("");
    setQuery("");
    setGenre("");
    setYear("");
    setFormat("");
    setMinRating("");
    setFavoritesOnly(false);
    setTag("");
  }

  async function remove(item: Entry) {
    const response = await fetch(`/api/anime/${item.anime.id}/entries?profileId=${encodeURIComponent(profileId)}`, { method: "DELETE" });
    if (!response.ok) { toast.error(t("library.removeError")); return; }
    setOpenActionsId(null);
    setConfirmRemoveId(null);
    toast.success(t("library.removed"));
    await load(profileId);
  }

  /** Folha da versão A: capa tocada salva status + nota (sem episódio). */
  async function saveSheet(status: AnimeListStatusValue, rating: number | null): Promise<boolean> {
    if (!selected) return false;
    const response = await fetch(`/api/anime/${selected.anime.id}/entries`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profileId, status, rating }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      toast.error(apiErrorMessage(data, t("library.statusError"), locale));
      return false;
    }
    toast.success(
      t("sheet.saved", {
        title: selected.anime.title,
        status: statusLabel(locale, status),
      }),
    );
    await load(profileId);
    return true;
  }

  const extraFilterCount = [genre, year, format, minRating, tag].filter(Boolean).length + (favoritesOnly ? 1 : 0);

  const tabs: Array<{ key: StatusFilter; label: string }> = [
    { key: "ALL", label: t("common.all") },
    ...ANIME_STATUS_ORDER.map((key) => ({ key, label: statusLabel(locale, key) })),
  ];

  const selectStyle: React.CSSProperties = { maxWidth: "100%" };

  return (
    <section className="catalog-page">
      <header className="catalog-head">
        <p className="profile-kicker">Anime Plays</p>
        <h1>{initialStatus ? statusLabel(locale, initialStatus) : t("library.title")}</h1>
        <p>{t("library.lead")}</p>
      </header>

      {/* Busca + status visíveis; o resto atrás de "Filtros" (grade V2). */}
      <div className="library-toolbar">
        <label className="library-query">
          <Search size={17} aria-hidden />
          <span className="sr-only">{t("library.filterByTitle")}</span>
          <input
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
            placeholder={t("library.filterByTitle")}
            aria-label={t("library.filterByTitleLabel")}
            type="search"
          />
        </label>
        <button
          type="button"
          className="library-filters-button"
          aria-expanded={filtersOpen}
          aria-controls="library-extra-filters"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <SlidersHorizontal size={16} aria-hidden />
          {t("library.filtersButton")}
          {extraFilterCount > 0 ? <b>{extraFilterCount}</b> : null}
        </button>
        <div className="library-tabs" role="group" aria-label={t("library.filterByStatus")}>
          {tabs.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              data-status={key}
              aria-pressed={status === key}
              onClick={() => setStatus(key)}
            >
              {label} ({counts[key]})
            </button>
          ))}
        </div>
      </div>

      {filtersOpen && (
        <>
          <div
            className="sheet-scrim"
            onClick={() => setFiltersOpen(false)}
            aria-hidden="true"
          />
          <section
            className="status-sheet library-filters-sheet"
            id="library-extra-filters"
            role="dialog"
            aria-modal="true"
            aria-label={t("library.filters")}
          >
            <div className="status-sheet-head">
              <div className="status-sheet-who">
                <h2>{t("library.filters")}</h2>
              </div>
              <button
                type="button"
                className="status-sheet-close"
                aria-label={t("common.close")}
                onClick={() => setFiltersOpen(false)}
              >
                <X size={20} aria-hidden />
              </button>
            </div>
            <div className="library-filters-grid">
          <label className="library-sort">
            {t("library.sortBy")}
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as SortKey)}
              aria-label={t("library.sortLabel")}
              style={selectStyle}
            >
              <option value="recent">{t("library.sort.recent")}</option>
              <option value="added">{t("library.sort.added")}</option>
              <option value="title">{t("library.sort.title")}</option>
              <option value="rating">{t("library.sort.rating")}</option>
              <option value="year">{t("library.sort.year")}</option>
            </select>
          </label>
          <label className="library-sort">
            {t("library.genre")}
            <select
              value={genre}
              onChange={(event) => setGenre(event.target.value)}
              aria-label={t("library.filterByGenre")}
              style={selectStyle}
            >
              <option value="">{t("common.all")}</option>
              {genreOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="library-sort">
            {t("library.year")}
            <select
              value={year}
              onChange={(event) => setYear(event.target.value)}
              aria-label={t("library.filterByYear")}
              style={selectStyle}
            >
              <option value="">{t("common.all")}</option>
              {yearOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="library-sort">
            {t("library.format")}
            <select
              value={format}
              onChange={(event) => setFormat(event.target.value)}
              aria-label={t("library.filterByFormat")}
              style={selectStyle}
            >
              <option value="">{t("common.all")}</option>
              {formatOptions.map((option) => (
                <option key={option} value={option}>
                  {formatLabel(locale, option)}
                </option>
              ))}
            </select>
          </label>
          <label className="library-sort">
            {t("library.minRating")}
            <select
              value={minRating}
              onChange={(event) => setMinRating(event.target.value)}
              aria-label={t("library.filterByMinRating")}
              style={selectStyle}
            >
              <option value="">{t("common.any")}</option>
              {[5, 6, 7, 8, 9].map((option) => (
                <option key={option} value={option}>
                  {t("library.orMore", { value: formatRating(locale, ratingToStars(option)) })}
                </option>
              ))}
            </select>
          </label>
          <label className="library-sort">
            {t("library.myTag")}
            <select
              value={tag}
              onChange={(event) => setTag(event.target.value)}
              aria-label={t("library.filterByTag")}
              style={selectStyle}
            >
              <option value="">{t("common.allF")}</option>
              {tagOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name} ({option.count})
                </option>
              ))}
            </select>
          </label>
          <label className="library-favorites-toggle">
            <input
              type="checkbox"
              checked={favoritesOnly}
              onChange={(event) => setFavoritesOnly(event.target.checked)}
            />
            <Heart size={15} aria-hidden /> {t("library.onlyFavorites")}
          </label>
            </div>
            <div className="library-filters-actions">
              {hasActiveFilters ? (
                <button type="button" className="library-clear-button" onClick={clearFilters}>
                  {t("library.clearFilters")}
                </button>
              ) : null}
              <button
                type="button"
                className="status-sheet-save"
                onClick={() => setFiltersOpen(false)}
              >
                {t("library.filtersApply")}
              </button>
            </div>
          </section>
        </>
      )}

      {loading ? (
        <div>
          <p className="sr-only" role="status">{t("library.loading")}</p>
          <div className="shelf-grid" aria-hidden="true">
            {Array.from({ length: 12 }, (_, index) => (
              <div key={index}>
                <div className="skeleton" style={{ aspectRatio: "2 / 3", width: "100%" }} />
                <div className="skeleton" style={{ height: 14, width: "85%", marginTop: 10 }} />
                <div className="skeleton" style={{ height: 12, width: "55%", marginTop: 6 }} />
              </div>
            ))}
          </div>
        </div>
      ) : loadError ? (
        <div className="catalog-state catalog-error empty-state" role="alert">
          <p>
            <strong>{t("library.loadErrorTitle")}.</strong> {loadError}
          </p>
          <button
            type="button"
            className="library-retry-button"
            onClick={() => void load(profileId)}
          >
            {t("common.retry")}
          </button>
        </div>
      ) : visible.length ? (
        <>
          <p role="status" aria-live="polite" className="library-count">
            {t("library.showing", {
              shown: formatNumber(locale, paged.length),
              total: formatNumber(locale, visible.length),
              titles: t(visible.length === 1 ? "library.titleSingular" : "library.titlePlural"),
            })}
            {hasActiveFilters ? t("library.withFilters") : ""}.
          </p>
          <div className="shelf-grid">
            {paged.map((item) => {
              const posterUrl = resolveAnimePosterUrl(item.anime);
              const startedAt = formatEntryDate(item.startedAt, locale);
              const completedAt = formatEntryDate(item.completedAt, locale);
              const rating = entryRating(item);
              const isFavorite = Boolean(item.anime.ratings[0]?.isFavorite);
              const actionsOpen = openActionsId === item.id;
              const confirmingRemove = confirmRemoveId === item.id;
              return (
                <article className="shelf-item" key={item.id}>
                  <div className="shelf-cover-wrap">
                    <button
                      type="button"
                      className="shelf-cover"
                      aria-label={t("shelf.openSheet", { title: item.anime.title })}
                      onClick={() => setSelected(item)}
                    >
                      {posterUrl ? (
                        <Image src={posterUrl} alt="" fill sizes="(max-width:640px) 30vw, 180px" />
                      ) : (
                        <span>{t("library.noPoster")}</span>
                      )}
                    </button>
                  </div>
                  <div className="shelf-meta">
                    <div className="shelf-title-row">
                      <Link href={`/anime/${item.anime.id}`}>
                        <strong title={item.anime.title}>{item.anime.title}</strong>
                      </Link>
                      <button
                        type="button"
                        className="shelf-actions-button"
                        aria-expanded={actionsOpen}
                        aria-label={t("library.moreActions", { title: item.anime.title })}
                        onClick={() => {
                          setOpenActionsId(actionsOpen ? null : item.id);
                          setConfirmRemoveId(null);
                        }}
                      >
                        <Ellipsis size={20} aria-hidden />
                      </button>
                    </div>
                    <span className="shelf-sub">
                      <span className={`shelf-status shelf-status--${item.status.toLowerCase()}`}>
                        {statusLabel(locale, item.status)}
                      </span>

                      {rating !== null ? (
                        <>
                          {" · "}
                          <Star size={12} aria-hidden className="shelf-star" />
                          <span className="sr-only">{t("common.rating")}: </span>
                          {formatRating(locale, ratingToStars(rating))}
                        </>
                      ) : null}
                      {isFavorite ? (
                        <>
                          {" · "}
                          <Heart size={12} aria-hidden className="shelf-star" />
                          <span className="sr-only">{t("common.favorite")}</span>
                        </>
                      ) : null}
                    </span>
                  </div>

                  {actionsOpen && (
                    <div
                      className="shelf-actions"
                      role="group"
                      aria-label={t("library.actionsFor", { title: item.anime.title })}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") setOpenActionsId(null);
                      }}
                    >
                      <p className="shelf-actions-info">
                        {entryYear(item) ?? "—"} · {formatLabel(locale, entryFormat(item))}
                        {item.anime.genres?.length ? ` · ${item.anime.genres.slice(0, 3).join(" · ")}` : ""}
                        {startedAt ? <><br />{t("common.start")}: {startedAt}</> : null}
                        {completedAt ? <><br />{t("common.completion")}: {completedAt}</> : null}
                      </p>
                      {item.tags?.length ? (
                        <span className="shelf-tags">
                          {item.tags.map((itemTag) => {
                            const color = itemTag.color ?? TAG_DEFAULT_COLOR;
                            return (
                              <button
                                key={itemTag.id}
                                type="button"
                                className="shelf-tag"
                                onClick={() => setTag(itemTag.id)}
                                aria-label={t("library.filterByTagName", { name: itemTag.name })}
                                style={{ borderColor: color, background: `${color}2e` }}
                              >
                                <span aria-hidden style={{ background: color }} />
                                {itemTag.name}
                              </button>
                            );
                          })}
                        </span>
                      ) : null}
                      <Link href={`/anime/${item.anime.id}`} className="shelf-actions-link">
                        {t("dashboard.openAnime")}
                      </Link>
                      {/* Remover com confirmação: apaga o registro, a
                          nota e o Top 10 deste perfil, sem desfazer. */}
                      <div className="shelf-remove-zone">
                        {confirmingRemove ? (
                          <>
                            <p>
                              <strong>{t("library.removeConfirmTitle", { title: item.anime.title })}</strong>
                              <br />
                              {t("library.removeConfirmBody")}
                            </p>
                            <div className="shelf-remove-buttons">
                              <button type="button" onClick={() => setConfirmRemoveId(null)}>
                                {t("common.cancel")}
                              </button>
                              <button
                                type="button"
                                className="shelf-remove-confirm"
                                onClick={() => void remove(item)}
                              >
                                <BookmarkX size={15} aria-hidden /> {t("common.remove")}
                              </button>
                            </div>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="shelf-remove"
                            onClick={() => setConfirmRemoveId(item.id)}
                          >
                            <BookmarkX size={15} aria-hidden /> {t("common.remove")}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          {visibleCount < visible.length && (
            <div className="library-load-more">
              <button
                type="button"
                onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              >
                {t("library.loadMore")}
              </button>
              <small>
                {t("library.shownOf", { shown: formatNumber(locale, paged.length), total: formatNumber(locale, visible.length) })}
              </small>
            </div>
          )}
        </>
      ) : (
        <div className="catalog-state empty-state">
          <p>
            {entries.length === 0
              ? t("library.emptyLibrary")
              : hasActiveFilters || query
                ? t("library.emptyFilters")
                : t("library.emptySection")}
          </p>
          {entries.length > 0 && hasActiveFilters && (
            <button type="button" className="library-clear-button" onClick={clearFilters}>
              {t("library.clearFilters")}
            </button>
          )}
        </div>
      )}
      <StatusSheet
        item={
          selected
            ? ({
                title: selected.anime.title,
                posterUrl: resolveAnimePosterUrl(selected.anime),
                meta: [
                  selected.anime.genres?.[0],
                  entryYear(selected) ? String(entryYear(selected)) : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
                status: selected.status,
                rating: entryRating(selected),
                detailHref: `/anime/${selected.anime.id}`,
              } satisfies StatusSheetItem)
            : null
        }
        onClose={() => setSelected(null)}
        onSave={saveSheet}
      />
    </section>
  );
}
