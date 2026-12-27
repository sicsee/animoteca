"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Search, Plus, LoaderCircle, Star } from "lucide-react";
import { useToast } from "@/components/toast-provider";
import { useLocale } from "@/components/locale-provider";
import { formatLabel, statusLabel } from "@/lib/i18n";
import { isAnimeListStatus, type AnimeListStatusValue } from "@/lib/anime-status";
import { playUiSound } from "@/lib/ui-sounds";

type Result = {
  anilistId: number;
  kind: "SERIES" | "MOVIE";
  title: string;
  originalTitle: string | null;
  overview: string | null;
  coverImageUrl: string | null;
  format: string | null;
  seasonYear: number | null;
  averageScore: number | null;
  episodeCount: number | null;
};

export function AnimeCatalog() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState<number | null>(null);
  const [profileId, setProfileId] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const toast = useToast();
  const { locale, t } = useLocale();
  // Status padrão ao adicionar (configurações do perfil); WATCHLIST até carregar.
  const [defaultAddStatus, setDefaultAddStatus] = useState<AnimeListStatusValue>("WATCHLIST");

  useEffect(() => {
    const id = localStorage.getItem("anime-plays-profile") ?? "";
    setProfileId(id);
    if (id) {
      void fetch(`/api/settings?profileId=${encodeURIComponent(id)}`, { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          if (data && isAnimeListStatus(data.defaultAddStatus)) {
            setDefaultAddStatus(data.defaultAddStatus);
          }
        })
        .catch(() => {});
    }
    void search("", false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const searchSeq = useRef(0);
  const firstQuery = useRef(true);
  useEffect(() => {
    if (firstQuery.current) {
      firstQuery.current = false;
      return;
    }
    const timer = window.setTimeout(() => void search(query.trim(), false), 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  async function search(q: string, notify = true) {
    const seq = ++searchSeq.current;
    setLoading(true);
    setCatalogError("");
    try {
      const response = await fetch(`/api/anime${q ? `?q=${encodeURIComponent(q)}` : ""}`);
      const data = await response.json().catch(() => null);
      if (seq !== searchSeq.current) return; // resposta velha do debounce
      if (!response.ok) {
        setResults([]);
        setCatalogError(
          typeof data?.message === "string"
            ? data.message
            : t("catalog.error"),
        );
        if (notify) toast.error(t("catalog.errorToast"));
        return;
      }
      setResults(Array.isArray(data?.results) ? data.results : []);
    } catch {
      if (seq !== searchSeq.current) return;
      setResults([]);
      setCatalogError(t("catalog.error"));
      if (notify) toast.error(t("catalog.errorToast"));
    } finally {
      if (seq === searchSeq.current) setLoading(false);
    }
  }

  async function add(item: Result) {
    if (!profileId) {
      toast.error(t("catalog.selectProfile"));
      return;
    }
    setAdding(item.anilistId);
    try {
      const response = await fetch("/api/anime", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anilistId: item.anilistId, profileId, status: defaultAddStatus }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          typeof body?.message === "string"
            ? body.message
            : t("catalog.addError"),
        );
      }
      if (!body?.alreadyInLibrary) {
        playUiSound(defaultAddStatus === "COMPLETED" ? "complete" : "add");
      }
      toast.success(
        body?.alreadyInLibrary
          ? t("catalog.alreadyInLibrary", { title: item.title })
          : t("catalog.addedAs", { title: item.title, status: statusLabel(locale, defaultAddStatus) }),
      );
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : t("catalog.addError"),
      );
    } finally {
      setAdding(null);
    }
  }

  return (
    <section className="catalog-page">
      <header className="catalog-head">
        <p className="profile-kicker">{t("catalog.kicker")}</p>
        <h1>{t("catalog.title")}</h1>
        <p>{t("catalog.lead")}</p>
      </header>
      <form
        className="catalog-search"
        onSubmit={(e) => {
          e.preventDefault();
          void search(query.trim());
        }}
      >
        <Search size={18} aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("catalog.searchPlaceholder")}
          aria-label={t("catalog.searchLabel")}
        />
        <button type="submit" disabled={loading} style={{ minHeight: 44 }}>
          {loading ? <LoaderCircle className="spin" size={18} aria-hidden /> : t("catalog.search")}
        </button>
      </form>
      {catalogError ? (
        <p className="catalog-state catalog-error empty-state" role="alert">{catalogError}</p>
      ) : loading ? (
        <div>
          <p className="sr-only" role="status">{t("catalog.loading")}</p>
          <div className="catalog-grid" aria-hidden="true">
            {Array.from({ length: 8 }, (_, index) => (
              <div className="catalog-card" key={index}>
                <div className="skeleton" style={{ aspectRatio: "2 / 3", width: "100%" }} />
                <div className="catalog-info">
                  <div className="skeleton" style={{ height: 16, width: "85%" }} />
                  <div className="skeleton" style={{ height: 12, width: "55%" }} />
                  <div className="skeleton" style={{ height: 40, width: "100%" }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : results.length ? (
        <div className="catalog-grid">
          {results.map((item) => (
            <article className="catalog-card" key={item.anilistId}>
              <Link href={`/anime/anilist/${item.anilistId}`} className="catalog-poster">
                {item.coverImageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.coverImageUrl}
                    alt={item.title}
                    loading="lazy"
                    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <span>{t("common.noCover")}</span>
                )}
              </Link>
              <div className="catalog-info">
                <Link href={`/anime/anilist/${item.anilistId}`}>
                  <strong>{item.title}</strong>
                </Link>
                <small>
                  {item.seasonYear ?? "—"} · {item.format ? formatLabel(locale, item.format) : t(item.kind === "MOVIE" ? "common.movie" : "common.series")}
                </small>
                {item.averageScore !== null && item.averageScore !== undefined ? (
                  <small
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      color: "var(--ink)",
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  >
                    <Star size={14} aria-hidden />
                    <span className="sr-only">{t("common.rating")} AniList: </span>
                    {item.averageScore}%
                  </small>
                ) : null}
                <button
                  type="button"
                  onClick={() => void add(item)}
                  disabled={adding === item.anilistId}
                  aria-busy={adding === item.anilistId}
                  aria-label={`${t("catalog.addAs", { status: statusLabel(locale, defaultAddStatus) })}: ${item.title}`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    minHeight: 44,
                    width: "100%",
                  }}
                >
                  {adding === item.anilistId ? (
                    <LoaderCircle className="spin" size={16} aria-hidden />
                  ) : (
                    <Plus size={16} aria-hidden />
                  )}
                  {t("catalog.addAs", { status: statusLabel(locale, defaultAddStatus) })}
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="catalog-state empty-state">{t("catalog.noResults")}</p>
      )}
      <p className="catalog-attribution">
        {t("catalog.attribution")}{" "}
        <a href="https://anilist.co/" target="_blank" rel="noreferrer">AniList</a>
        {t("catalog.attributionComplement")}{" "}
        <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">TMDB</a>{" "}
        {t("catalog.attributionWhen")}
      </p>
    </section>
  );
}
