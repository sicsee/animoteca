"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowRight, Bell, Check, ChevronRight, Star, X } from "lucide-react";
import { StatusSheet, type StatusSheetItem } from "@/components/status-sheet";
import { useLocale } from "@/components/locale-provider";
import { useToast } from "@/components/toast-provider";
import type { AnimeListStatusValue } from "@/lib/anime-status";
import { MAX_FAVORITES } from "@/lib/favorites";
import { formatRating, statusLabel } from "@/lib/i18n";

export type ShelfEntry = {
  animeId: string;
  title: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  status: AnimeListStatusValue;
  /** Nota do perfil (0–10), quando existe. */
  rating: number | null;
  /** Nota média do AniList (0–100), só exibição. */
  averageScore: number | null;
  genre: string | null;
  year: number | null;
  episodeCount: number | null;
  isFavorite: boolean;
};

export type HomeNotification = {
  id: string;
  kind: "sequel" | "airing" | "upcoming";
  title: string;
  detail: string | null;
  href: string;
  posterUrl: string | null;
};

type Counts = Record<AnimeListStatusValue, number>;

function greetingKey(): "home.greetingMorning" | "home.greetingAfternoon" | "home.greetingEvening" {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      hour12: false,
      timeZone: "America/Sao_Paulo",
    }).format(new Date()),
  );
  if (hour >= 5 && hour < 12) return "home.greetingMorning";
  if (hour >= 12 && hour < 18) return "home.greetingAfternoon";
  return "home.greetingEvening";
}

/**
 * Home da base aprovada (2026-12-27), mobile first, estilo streaming
 * escuro: saudação por horário + sino, Favoritos (carrossel de cards
 * grandes, máx. 3 escolhidos manualmente), Assistindo (pôsteres) e
 * Quero ver (lista), com "ver tudo". Só status — sem episódio.
 */
export function AnimeDashboard({
  entries: initialEntries,
  counts: initialCounts,
  profileId,
  profileName,
  notifications,
}: {
  entries: ShelfEntry[];
  counts: Counts;
  profileId: string;
  profileName: string;
  notifications: HomeNotification[];
}) {
  const { locale, t } = useLocale();
  const toast = useToast();
  const router = useRouter();
  const [entries, setEntries] = useState(initialEntries);
  const [counts, setCounts] = useState(initialCounts);
  const [selected, setSelected] = useState<ShelfEntry | null>(null);
  const [bellOpen, setBellOpen] = useState(false);
  const [favEditorOpen, setFavEditorOpen] = useState(false);
  const [favDraft, setFavDraft] = useState<string[]>([]);
  const [favSaving, setFavSaving] = useState(false);
  const [favIndex, setFavIndex] = useState(0);
  const favTrackRef = useRef<HTMLDivElement>(null);

  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  // Favoritos na ordem salva (servidor já ordena); máx. 3 no carrossel.
  const favorites = entries.filter((entry) => entry.isFavorite).slice(0, MAX_FAVORITES);
  const watching = entries.filter((entry) => entry.status === "WATCHING");
  const want = entries.filter((entry) => entry.status === "WATCHLIST");
  const quiet = (["COMPLETED", "PAUSED", "DROPPED"] as AnimeListStatusValue[]).filter(
    (status) => counts[status] > 0,
  );

  async function save(status: AnimeListStatusValue, rating: number | null): Promise<boolean> {
    if (!selected || !profileId) return false;
    try {
      const response = await fetch(`/api/anime/${selected.animeId}/entries`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId, status, rating }),
      });
      if (!response.ok) throw new Error();
      setEntries((prev) =>
        prev.map((entry) =>
          entry.animeId === selected.animeId ? { ...entry, status, rating } : entry,
        ),
      );
      if (status !== selected.status) {
        setCounts((prev) => ({
          ...prev,
          [selected.status]: Math.max(0, prev[selected.status] - 1),
          [status]: prev[status] + 1,
        }));
      }
      toast.success(
        rating !== null
          ? t("sheet.savedWithRating", {
              title: selected.title,
              status: statusLabel(locale, status),
              rating: formatRating(locale, rating),
            })
          : t("sheet.saved", { title: selected.title, status: statusLabel(locale, status) }),
      );
      router.refresh();
      return true;
    } catch {
      toast.error(t("library.statusError"));
      return false;
    }
  }

  function openFavEditor() {
    setFavDraft(favorites.map((entry) => entry.animeId));
    setFavEditorOpen(true);
  }

  function toggleFavDraft(animeId: string) {
    setFavDraft((prev) => {
      if (prev.includes(animeId)) return prev.filter((id) => id !== animeId);
      if (prev.length >= MAX_FAVORITES) {
        toast.error(t("favEditor.limit", { max: MAX_FAVORITES }));
        return prev;
      }
      return [...prev, animeId];
    });
  }

  async function saveFavorites() {
    if (!profileId) return;
    setFavSaving(true);
    try {
      const response = await fetch(`/api/profiles/${profileId}/favorites`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ animeIds: favDraft }),
      });
      if (!response.ok) throw new Error();
      const order = new Map(favDraft.map((id, index) => [id, index]));
      setEntries((prev) =>
        [...prev]
          .map((entry) => ({ ...entry, isFavorite: order.has(entry.animeId) }))
          .sort((a, b) => (order.get(a.animeId) ?? 99) - (order.get(b.animeId) ?? 99)),
      );
      setFavEditorOpen(false);
      toast.success(t("favEditor.saved"));
      router.refresh();
    } catch {
      toast.error(t("favEditor.saveError"));
    } finally {
      setFavSaving(false);
    }
  }

  const sheetItem: StatusSheetItem | null = selected
    ? {
        title: selected.title,
        posterUrl: selected.posterUrl,
        meta: [selected.genre, selected.year ? String(selected.year) : null]
          .filter(Boolean)
          .join(" · "),
        status: selected.status,
        rating: selected.rating,
        detailHref: `/anime/${selected.animeId}`,
      }
    : null;

  const scoreOf = (entry: ShelfEntry) =>
    entry.averageScore !== null ? formatRating(locale, entry.averageScore / 10) : null;
  const metaOf = (entry: ShelfEntry) =>
    [
      entry.year ? String(entry.year) : null,
      entry.genre,
      entry.episodeCount ? `${entry.episodeCount} eps` : null,
    ]
      .filter(Boolean)
      .join(" · ");

  function posterCard(entry: ShelfEntry) {
    const score = scoreOf(entry);
    return (
      <button
        key={entry.animeId}
        type="button"
        className="home-mini"
        aria-label={t("shelf.openSheet", { title: entry.title })}
        onClick={() => setSelected(entry)}
      >
        <span className="home-mini-cover">
          {entry.posterUrl ? (
            <Image src={entry.posterUrl} alt="" fill sizes="140px" unoptimized />
          ) : (
            <span aria-hidden="true">{entry.title.slice(0, 1)}</span>
          )}
          {score && (
            <span className="home-rate">
              <Star size={11} aria-hidden className="home-rate-star" /> {score}
            </span>
          )}
        </span>
        <b>{entry.title}</b>
        <small>{metaOf(entry)}</small>
      </button>
    );
  }

  function sectionHead(title: string, href: string | null, action?: React.ReactNode) {
    return (
      <div className="home-section-head">
        <h2>{title}</h2>
        {action ??
          (href ? (
            <Link href={href}>
              {t("dashboard.viewAll")} <ChevronRight size={15} aria-hidden />
            </Link>
          ) : null)}
      </div>
    );
  }

  return (
    <div className="home-page">
      <header className="home-header">
        <div>
          <h1>{t(greetingKey(), { name: profileName })}</h1>
          <p>{t("home.subtitle")}</p>
        </div>
        <button
          type="button"
          className="home-bell"
          aria-label={t("bell.label")}
          aria-expanded={bellOpen}
          onClick={() => setBellOpen(true)}
        >
          <Bell size={20} aria-hidden />
          {notifications.length > 0 && <span className="home-bell-dot" aria-hidden="true" />}
        </button>
      </header>

      {total === 0 ? (
        <div className="shelf-empty-all">
          <p>{t("shelf.emptyAll")}</p>
          <Link href="/discover" className="status-sheet-save shelf-empty-cta">
            {t("nav.add")}
          </Link>
        </div>
      ) : (
        <>
          <section className="home-section" aria-label={t("home.favorites")}>
            {sectionHead(
              t("home.favorites"),
              null,
              <button type="button" className="home-edit" onClick={openFavEditor}>
                {t("home.editFavorites")}
              </button>,
            )}
            {favorites.length ? (
              <>
                <div
                  className="home-fav-track"
                  ref={favTrackRef}
                  onScroll={(event) => {
                    const el = event.currentTarget;
                    const index = Math.round(el.scrollLeft / (el.clientWidth * 0.86));
                    setFavIndex(Math.min(index, favorites.length - 1));
                  }}
                >
                  {favorites.map((entry, index) => (
                    <Link key={entry.animeId} href={`/anime/${entry.animeId}`} className="home-fav-card">
                      {(entry.backdropUrl || entry.posterUrl) && (
                        <Image
                          src={(entry.backdropUrl || entry.posterUrl)!}
                          alt=""
                          fill
                          sizes="(max-width: 640px) 86vw, 560px"
                          unoptimized
                        />
                      )}
                      <span className="home-fav-shade" aria-hidden="true" />
                      <span className="home-fav-copy">
                        <span className="home-fav-rank">{t("home.favoriteRank", { n: index + 1 })}</span>
                        <b>{entry.title}</b>
                        <small>
                          {scoreOf(entry) ? `★ ${scoreOf(entry)} · ` : ""}
                          {metaOf(entry)}
                        </small>
                      </span>
                      <span className="home-fav-details">
                        {t("home.details")} <ArrowRight size={14} aria-hidden />
                      </span>
                    </Link>
                  ))}
                </div>
                {favorites.length > 1 && (
                  <div className="home-dots" aria-hidden="true">
                    {favorites.map((entry, index) => (
                      <i key={entry.animeId} className={index === favIndex ? "is-on" : ""} />
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="home-fav-empty">
                <p>{t("home.favoritesEmpty")}</p>
                <button type="button" className="app-cta" onClick={openFavEditor}>
                  {t("home.chooseFavorites")}
                </button>
              </div>
            )}
          </section>

          <section className="home-section" aria-label={statusLabel(locale, "WATCHING")}>
            {sectionHead(statusLabel(locale, "WATCHING"), "/library?status=WATCHING")}
            {watching.length ? (
              <div className="home-row">{watching.slice(0, 12).map(posterCard)}</div>
            ) : (
              <p className="shelf-empty">{t("dashboard.emptySection")}</p>
            )}
          </section>

          <section className="home-section" aria-label={statusLabel(locale, "WATCHLIST")}>
            {sectionHead(statusLabel(locale, "WATCHLIST"), "/library?status=WATCHLIST")}
            {want.length ? (
              <div className="home-list">
                {want.slice(0, 5).map((entry) => (
                  <button
                    key={entry.animeId}
                    type="button"
                    className="home-list-row"
                    aria-label={t("shelf.openSheet", { title: entry.title })}
                    onClick={() => setSelected(entry)}
                  >
                    <span className="home-list-cover">
                      {entry.posterUrl ? (
                        <Image src={entry.posterUrl} alt="" fill sizes="56px" unoptimized />
                      ) : (
                        <span aria-hidden="true">{entry.title.slice(0, 1)}</span>
                      )}
                    </span>
                    <span className="home-list-info">
                      <b>{entry.title}</b>
                      <small>
                        {scoreOf(entry) ? `★ ${scoreOf(entry)} · ` : ""}
                        {metaOf(entry)}
                      </small>
                      <span className="home-chip">{statusLabel(locale, "WATCHLIST")}</span>
                    </span>
                    <span className="home-go" aria-hidden="true">
                      <ArrowRight size={17} />
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="shelf-empty">{t("dashboard.emptySection")}</p>
            )}
          </section>

          {quiet.length > 0 && (
            <nav className="home-quiet" aria-label={t("nav.myList")}>
              {quiet.map((status) => (
                <Link key={status} href={`/library?status=${status}`}>
                  {statusLabel(locale, status)} <b>{counts[status]}</b>
                </Link>
              ))}
            </nav>
          )}
        </>
      )}

      {bellOpen && (
        <>
          <div className="sheet-scrim" onClick={() => setBellOpen(false)} aria-hidden="true" />
          <section className="status-sheet home-sheet" role="dialog" aria-label={t("bell.title")}>
            <div className="status-sheet-head">
              <div className="status-sheet-who">
                <h2>{t("bell.title")}</h2>
              </div>
              <button type="button" className="status-sheet-close" aria-label={t("common.close")} onClick={() => setBellOpen(false)}>
                <X size={20} aria-hidden />
              </button>
            </div>
            {notifications.length ? (
              <div className="home-list">
                {notifications.map((item) => (
                  <Link key={item.id} href={item.href} className="home-list-row" onClick={() => setBellOpen(false)}>
                    <span className="home-list-cover">
                      {item.posterUrl ? (
                        <Image src={item.posterUrl} alt="" fill sizes="56px" unoptimized />
                      ) : (
                        <Bell size={18} aria-hidden />
                      )}
                    </span>
                    <span className="home-list-info">
                      <b>
                        {item.kind === "sequel"
                          ? t("bell.sequel", { title: item.title })
                          : item.kind === "airing"
                            ? t("bell.airing", { title: item.title })
                            : t("bell.upcoming", { title: item.title })}
                      </b>
                      {item.detail && <small>{item.detail}</small>}
                    </span>
                    <span className="home-go" aria-hidden="true">
                      <ArrowRight size={17} />
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="home-bell-empty">{t("bell.empty")}</p>
            )}
          </section>
        </>
      )}

      {favEditorOpen && (
        <>
          <div className="sheet-scrim" onClick={() => setFavEditorOpen(false)} aria-hidden="true" />
          <section className="status-sheet home-sheet home-fav-editor" role="dialog" aria-label={t("favEditor.title")}>
            <div className="status-sheet-head">
              <div className="status-sheet-who">
                <h2>{t("favEditor.title")}</h2>
                <p>{t("favEditor.hint", { max: MAX_FAVORITES })}</p>
              </div>
              <button type="button" className="status-sheet-close" aria-label={t("common.close")} onClick={() => setFavEditorOpen(false)}>
                <X size={20} aria-hidden />
              </button>
            </div>
            <p className="home-fav-count" aria-live="polite">
              {t("favEditor.count", { count: favDraft.length, max: MAX_FAVORITES })}
            </p>
            {entries.length ? (
              <div className="home-fav-options">
                {entries.map((entry) => {
                  const order = favDraft.indexOf(entry.animeId);
                  const chosen = order >= 0;
                  const blocked = !chosen && favDraft.length >= MAX_FAVORITES;
                  return (
                    <button
                      key={entry.animeId}
                      type="button"
                      className={`home-fav-option${chosen ? " is-chosen" : ""}`}
                      aria-pressed={chosen}
                      disabled={blocked}
                      onClick={() => toggleFavDraft(entry.animeId)}
                    >
                      <span className="home-list-cover">
                        {entry.posterUrl ? (
                          <Image src={entry.posterUrl} alt="" fill sizes="56px" unoptimized />
                        ) : (
                          <span aria-hidden="true">{entry.title.slice(0, 1)}</span>
                        )}
                      </span>
                      <span className="home-list-info">
                        <b>{entry.title}</b>
                        <small>{statusLabel(locale, entry.status)}</small>
                      </span>
                      <span className="home-fav-check" aria-hidden="true">
                        {chosen ? order + 1 : <Check size={16} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="home-bell-empty">{t("favEditor.empty")}</p>
            )}
            <button type="button" className="status-sheet-save" disabled={favSaving} onClick={() => void saveFavorites()}>
              {favSaving ? t("common.saving") : t("favEditor.save")}
            </button>
          </section>
        </>
      )}

      <StatusSheet item={sheetItem} onClose={() => setSelected(null)} onSave={save} />
    </div>
  );
}
