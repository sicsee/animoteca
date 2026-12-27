"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { BookmarkX, Check, Heart, Pause, Play, Search, Star, XCircle } from "lucide-react";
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
  progress?: { watchedEpisodes: number; totalEpisodes: number | null };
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
    episodeCount?: number | null;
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

function entryProgressRatio(item: Entry): number | null {
  const watched = item.progress?.watchedEpisodes ?? 0;
  const total = item.progress?.totalEpisodes ?? item.anime.episodeCount ?? null;
  if (!total || total <= 0) return null;
  return watched / total;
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
}: {
  initialStatus?: AnimeListStatusValue;
  /** searchParams da página, para restaurar filtros de um link compartilhado/recarregado. */
  searchParams?: Record<string, string | string[] | undefined>;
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
    isLibrarySortKey(sortFromUrl) ? sortFromUrl : "recent",
  );
  // Ordenação padrão das configurações, aplicada só quando a URL não
  // traz `ordem` (link compartilhado/recarregado manda).
  const [defaultSort, setDefaultSort] = useState<SortKey>("recent");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const [profileId, setProfileId] = useState("");
  const toast = useToast();

  async function load(profile: string) {
    setLoading(true);
    try {
      const params = new URLSearchParams({ profileId: profile });
      const response = await fetch(`/api/anime/entries?${params}`, { cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(apiErrorMessage(data, t("library.loadError"), locale));
      setEntries(Array.isArray(data?.entries) ? data.entries : []);
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t("library.loadError"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const id = localStorage.getItem("anime-plays-profile") ?? "";
    if (!id) { window.location.replace("/profiles"); return; }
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
        case "progress": {
          const ratioA = entryProgressRatio(a);
          const ratioB = entryProgressRatio(b);
          if (ratioA === null && ratioB === null) {
            return (
              (b.progress?.watchedEpisodes ?? 0) - (a.progress?.watchedEpisodes ?? 0) ||
              byTitle(a, b)
            );
          }
          if (ratioA === null) return 1; // sem total conhecido por último
          if (ratioB === null) return -1;
          return ratioB - ratioA || byTitle(a, b);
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
    setQuery("");
    setGenre("");
    setYear("");
    setFormat("");
    setMinRating("");
    setFavoritesOnly(false);
    setTag("");
  }

  async function change(item: Entry, next: AnimeListStatusValue) {
    const response = await fetch(`/api/anime/${item.anime.id}/entries`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profileId, status: next }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      toast.error(apiErrorMessage(data, t("library.statusError"), locale));
      return;
    }
    if (next === "COMPLETED") playUiSound("complete");
    toast.success(t("library.markedAs", { status: statusLabel(locale, next).toLowerCase() }));
    await load(profileId);
  }

  async function remove(item: Entry) {
    const response = await fetch(`/api/anime/${item.anime.id}/entries?profileId=${encodeURIComponent(profileId)}`, { method: "DELETE" });
    if (!response.ok) { toast.error(t("library.removeError")); return; }
    toast.success(t("library.removed"));
    await load(profileId);
  }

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

      <div className="library-toolbar">
        <label className="library-query">
          <Search size={17} aria-hidden />
          <span className="sr-only">{t("library.filterByTitle")}</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("library.filterByTitle")}
            aria-label={t("library.filterByTitleLabel")}
            type="search"
          />
        </label>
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
            <option value="progress">{t("library.sort.progress")}</option>
          </select>
        </label>
        <div className="library-tabs" role="group" aria-label={t("library.filterByStatus")}>
          {tabs.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={status === key}
              onClick={() => setStatus(key)}
            >
              {label} ({counts[key]})
            </button>
          ))}
        </div>
      </div>

      <div
        className="library-toolbar"
        style={{ marginTop: -8 }}
        role="group"
        aria-label={t("library.filters")}
      >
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
                {t("library.orMore", { value: option })}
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
        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            minHeight: 40,
            color: "var(--ink-muted)",
            fontSize: 12,
            cursor: "pointer",
          }}
        >
          <input
            type="checkbox"
            checked={favoritesOnly}
            onChange={(event) => setFavoritesOnly(event.target.checked)}
          />
          <Heart size={14} aria-hidden /> {t("library.onlyFavorites")}
        </label>
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={clearFilters}
            style={{
              minHeight: 40,
              padding: "0 12px",
              border: "1px solid var(--line)",
              borderRadius: 7,
              color: "var(--ink-muted)",
              fontSize: 12,
            }}
          >
            {t("library.clearFilters")}
          </button>
        ) : null}
      </div>

      {loading ? (
        <div>
          <p className="sr-only" role="status">{t("library.loading")}</p>
          <div className="catalog-grid" aria-hidden="true">
            {Array.from({ length: 8 }, (_, index) => (
              <div className="catalog-card" key={index}>
                <div className="skeleton" style={{ aspectRatio: "2 / 3", width: "100%" }} />
                <div className="catalog-info">
                  <div className="skeleton" style={{ height: 16, width: "85%" }} />
                  <div className="skeleton" style={{ height: 12, width: "55%" }} />
                  <div className="skeleton" style={{ height: 12, width: "70%" }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : visible.length ? (
        <>
          <p role="status" aria-live="polite" style={{ color: "var(--ink-dim)", fontSize: 12, marginBottom: 14 }}>
            {t("library.showing", {
              shown: formatNumber(locale, paged.length),
              total: formatNumber(locale, visible.length),
              titles: t(visible.length === 1 ? "library.titleSingular" : "library.titlePlural"),
            })}
            {hasActiveFilters ? t("library.withFilters") : ""}.
          </p>
          <div className="catalog-grid">
            {paged.map((item) => {
              const posterUrl = resolveAnimePosterUrl(item.anime);
              const startedAt = formatEntryDate(item.startedAt, locale);
              const completedAt = formatEntryDate(item.completedAt, locale);
              const rating = entryRating(item);
              const isFavorite = Boolean(item.anime.ratings[0]?.isFavorite);
              const watched = item.progress?.watchedEpisodes ?? 0;
              const total = item.progress?.totalEpisodes ?? item.anime.episodeCount ?? null;
              return (
                <article className="catalog-card" key={item.id}>
                  <Link href={`/anime/${item.anime.id}`} className="catalog-poster">
                    {posterUrl ? (
                      <Image src={posterUrl} alt={item.anime.title} fill sizes="(max-width:600px) 42vw, 180px" unoptimized />
                    ) : (
                      <span>{t("library.noPoster")}</span>
                    )}
                  </Link>
                  <div className="catalog-info">
                    <Link href={`/anime/${item.anime.id}`}>
                      <strong>{item.anime.title}</strong>
                    </Link>
                    <small>
                      {entryYear(item) ?? "—"} · {formatLabel(locale, entryFormat(item))}
                    </small>
                    <span className={`status-chip status-chip--${item.status.toLowerCase()}`}>
                      {statusLabel(locale, item.status)}
                    </span>
                    {item.anime.genres?.length ? (
                      <small>{item.anime.genres.slice(0, 3).join(" · ")}</small>
                    ) : null}
                    {item.tags?.length ? (
                      <span style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                        {item.tags.map((itemTag) => {
                          const color = itemTag.color ?? TAG_DEFAULT_COLOR;
                          return (
                            <button
                              key={itemTag.id}
                              type="button"
                              onClick={() => setTag(itemTag.id)}
                              aria-label={t("library.filterByTagName", { name: itemTag.name })}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                                minHeight: 22,
                                padding: "0 8px",
                                borderRadius: 999,
                                border: `1px solid ${color}`,
                                background: `${color}2e`,
                                color: "var(--ink)",
                                fontSize: 10,
                                cursor: "pointer",
                              }}
                            >
                              <span
                                aria-hidden
                                style={{
                                  width: 7,
                                  height: 7,
                                  borderRadius: "50%",
                                  background: color,
                                }}
                              />
                              {itemTag.name}
                            </button>
                          );
                        })}
                      </span>
                    ) : null}
                    {startedAt && <small>{t("common.start")}: {startedAt}</small>}
                    {completedAt && <small>{t("common.completion")}: {completedAt}</small>}
                    {total ? (
                      <span style={{ display: "grid", gap: 5 }}>
                        <span
                          className="progress-bar"
                          style={{ display: "block" }}
                          role="progressbar"
                          aria-label={`${item.anime.title}: ${t("detail.episodesWatchedOf", { watched: formatNumber(locale, watched), total: formatNumber(locale, total) })}`}
                          aria-valuemin={0}
                          aria-valuemax={total}
                          aria-valuenow={Math.min(watched, total)}
                          aria-valuetext={`${formatNumber(locale, watched)}/${formatNumber(locale, total)}`}
                        >
                          <span
                            className="progress-bar-fill"
                            style={{ display: "block", width: `${Math.min(100, Math.max(0, (watched / total) * 100))}%` }}
                          />
                        </span>
                        <small>
                          {formatNumber(locale, watched)}/{formatNumber(locale, total)}{" "}
                          {t("common.episodesWatched")}
                        </small>
                      </span>
                    ) : watched > 0 ? (
                      <small>
                        {formatNumber(locale, watched)}{" "}
                        {t(watched === 1 ? "common.episodeWatched" : "common.episodesWatched")}
                      </small>
                    ) : null}
                    {(rating !== null || isFavorite) && (
                      <small
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 10,
                          color: "var(--ink)",
                          fontSize: 13,
                          fontWeight: 600,
                        }}
                      >
                        {rating !== null && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <Star size={14} aria-hidden />
                            <span className="sr-only">{t("common.rating")}: </span>
                            {formatRating(locale, rating)}
                          </span>
                        )}
                        {isFavorite && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <Heart size={14} aria-hidden /> {t("common.favorite")}
                          </span>
                        )}
                      </small>
                    )}
                    <div className="library-actions">
                      {(item.status === "WATCHLIST" || item.status === "PAUSED" || item.status === "DROPPED") && (
                        <button type="button" onClick={() => void change(item, "WATCHING")}>
                          <Play size={14} aria-hidden />
                          {item.status === "WATCHLIST" ? t("library.start") : t("library.resume")}
                        </button>
                      )}
                      {item.status === "WATCHING" && (
                        <button type="button" onClick={() => void change(item, "PAUSED")}>
                          <Pause size={14} aria-hidden /> {t("library.pause")}
                        </button>
                      )}
                      {(item.status === "WATCHING" || item.status === "PAUSED") && (
                        <button type="button" onClick={() => void change(item, "DROPPED")}>
                          <XCircle size={14} aria-hidden /> {t("library.drop")}
                        </button>
                      )}
                      {item.status !== "COMPLETED" && (
                        <button type="button" onClick={() => void change(item, "COMPLETED")}>
                          <Check size={14} aria-hidden /> {t("library.complete")}
                        </button>
                      )}
                      {item.status === "COMPLETED" && (
                        <button type="button" onClick={() => void change(item, "WATCHING")}>
                          <Play size={14} aria-hidden /> {t("library.rewatch")}
                        </button>
                      )}
                      <button type="button" onClick={() => void remove(item)}>
                        <BookmarkX size={14} aria-hidden /> {t("common.remove")}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          {visibleCount < visible.length && (
            <div style={{ display: "grid", justifyItems: "center", gap: 8, marginTop: 26 }}>
              <button
                type="button"
                onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                style={{
                  minHeight: 44,
                  padding: "0 22px",
                  border: "1px solid rgba(232,69,47,.35)",
                  borderRadius: 8,
                  color: "var(--brand-ink)",
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                {t("library.loadMore")}
              </button>
              <small style={{ color: "var(--ink-dim)", fontSize: 11 }}>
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
            <button
              type="button"
              onClick={clearFilters}
              style={{
                minHeight: 40,
                marginTop: 14,
                padding: "0 16px",
                border: "1px solid rgba(232,69,47,.35)",
                borderRadius: 8,
                color: "var(--brand-ink)",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {t("library.clearFilters")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
