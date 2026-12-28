"use client";

import Image from "next/image";

import { useEffect, useRef, useState } from "react";
import { Search, Plus, LoaderCircle, Star } from "lucide-react";
import { StatusSheet, type StatusSheetItem } from "@/components/status-sheet";
import { useToast } from "@/components/toast-provider";
import { useLocale } from "@/components/locale-provider";
import { formatLabel, formatRating, statusLabel } from "@/lib/i18n";
import { isAnimeListStatus, type AnimeListStatusValue } from "@/lib/anime-status";
import { resolveActiveProfile } from "@/lib/active-profile-client";
import { upgradePosterUrl } from "@/lib/tmdb-image";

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
  genres?: string[];
};

/**
 * Adicionar da versão A (2026-12-27): busca → tocar no resultado →
 * folha de status/nota → Salvar. Três toques, sem episódio.
 */
export function AnimeCatalog({
  initialProfileId,
  initialDefaultAddStatus,
}: {
  /** Perfil ativo vindo do servidor: sem cascata client. */
  initialProfileId?: string;
  initialDefaultAddStatus?: string;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [profileId, setProfileId] = useState(initialProfileId ?? "");
  const [catalogError, setCatalogError] = useState("");
  const [selected, setSelected] = useState<Result | null>(null);
  const toast = useToast();
  const { locale, t } = useLocale();
  // Status pré-selecionado na folha (configurações do perfil).
  const [defaultAddStatus, setDefaultAddStatus] = useState<AnimeListStatusValue>(
    isAnimeListStatus(initialDefaultAddStatus)
      ? initialDefaultAddStatus
      : "WATCHLIST",
  );

  useEffect(() => {
    // Busca do topo desktop chega como /discover?q=...
    const initialQuery = new URLSearchParams(window.location.search).get("q")?.trim() ?? "";
    if (initialQuery) setQuery(initialQuery);
    if (initialProfileId) {
      void search(initialQuery, false);
      return;
    }
    // Fallback: perfil ativo do tracker (cookie/servidor).
    void resolveActiveProfile().then((result) => {
      if (result.status !== "ok") return;
      const id = result.profile.id;
      setProfileId(id);
      void fetch(`/api/settings?profileId=${encodeURIComponent(id)}`, { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          if (data && isAnimeListStatus(data.defaultAddStatus)) {
            setDefaultAddStatus(data.defaultAddStatus);
          }
        })
        .catch(() => {});
    });
    void search(initialQuery, false);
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
      if (seq !== searchSeq.current) return;
      if (!response.ok) {
        setResults([]);
        setCatalogError(
          typeof data?.message === "string" ? data.message : t("catalog.error"),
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

  async function save(status: AnimeListStatusValue, rating: number | null): Promise<boolean> {
    if (!selected) return false;
    if (!profileId) {
      toast.error(t("catalog.selectProfile"));
      return false;
    }
    try {
      const response = await fetch("/api/anime", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          anilistId: selected.anilistId,
          profileId,
          status,
          ...(rating !== null ? { rating } : {}),
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          typeof body?.message === "string" ? body.message : t("catalog.addError"),
        );
      }
      // Já estava na biblioteca: o POST preserva o status antigo, então
      // aplica a escolha da folha com um PUT no registro existente.
      if (body?.alreadyInLibrary && typeof body?.anime?.id === "string") {
        const put = await fetch(`/api/anime/${body.anime.id}/entries`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            profileId,
            status,
            ...(rating !== null ? { rating } : {}),
          }),
        });
        if (!put.ok) throw new Error(t("catalog.addError"));
      }
      toast.success(
        t("sheet.saved", {
          title: selected.title,
          status: statusLabel(locale, status),
        }),
      );
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error && error.message ? error.message : t("catalog.addError"),
      );
      return false;
    }
  }

  const sheetItem: StatusSheetItem | null = selected
    ? {
        title: selected.title,
        posterUrl: upgradePosterUrl(selected.coverImageUrl),
        meta: [
          selected.genres?.[0],
          selected.seasonYear ? String(selected.seasonYear) : null,
        ]
          .filter(Boolean)
          .join(" · "),
        status: defaultAddStatus,
        rating: null,
      }
    : null;

  return (
    <section className="catalog-page">
      <header className="catalog-head">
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
          autoFocus
        />
        <button type="submit" disabled={loading} style={{ minHeight: 44 }}>
          {loading ? <LoaderCircle className="spin" size={18} aria-hidden /> : t("catalog.search")}
        </button>
      </form>

      {!query.trim() && results.length > 0 && !loading && !catalogError ? (
        <h2 className="catalog-suggestions-title">{t("dashboard.suggestions")}</h2>
      ) : null}

      {catalogError ? (
        <p className="catalog-state catalog-error empty-state" role="alert">{catalogError}</p>
      ) : loading ? (
        <div>
          <p className="sr-only" role="status">{t("catalog.loading")}</p>
          <div aria-hidden="true">
            {Array.from({ length: 6 }, (_, index) => (
              <div className="catalog-result" key={index}>
                <div className="skeleton" style={{ width: 52, height: 72, borderRadius: 10 }} />
                <div style={{ flex: 1, display: "grid", gap: 8 }}>
                  <div className="skeleton" style={{ height: 16, width: "60%" }} />
                  <div className="skeleton" style={{ height: 12, width: "40%" }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : results.length ? (
        <div className="catalog-results">
          {results.map((item) => {
            const meta = [
              item.genres?.[0],
              item.seasonYear ? String(item.seasonYear) : null,
              item.format
                ? formatLabel(locale, item.format)
                : t(item.kind === "MOVIE" ? "common.movie" : "common.series"),
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <button
                key={item.anilistId}
                type="button"
                className="catalog-result"
                aria-label={t("catalog.openSheet", { title: item.title })}
                onClick={() => setSelected(item)}
              >
                <span className="catalog-result-cover" aria-hidden="true">
                  {item.coverImageUrl ? (
                    <Image src={upgradePosterUrl(item.coverImageUrl) ?? item.coverImageUrl} alt="" fill quality={85} sizes="176px" />
                  ) : (
                    item.title.slice(0, 1)
                  )}
                </span>
                <span className="catalog-result-who">
                  <b>{item.title}</b>
                  <small>
                    {meta}
                    {item.averageScore !== null && item.averageScore !== undefined ? (
                      <>
                        {" · "}
                        <Star size={12} aria-hidden className="shelf-star" />{" "}
                        <span className="sr-only">AniList: </span>
                        {formatRating(locale, item.averageScore / 10)}
                      </>
                    ) : null}
                  </small>
                </span>
                <Plus size={26} aria-hidden className="catalog-result-plus" />
              </button>
            );
          })}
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

      <StatusSheet item={sheetItem} onClose={() => setSelected(null)} onSave={save} />
    </section>
  );
}
