"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  ArrowRight,
  Bell,
  Check,
  ChevronRight,
  LoaderCircle,
  Plus,
  Star,
  X,
} from "lucide-react";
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

/** Hero do topo: última adição do perfil ou, sem adição, trending nº 1. */
export type HomeHero = {
  kind: "latest" | "trending";
  title: string;
  backdropUrl: string | null;
  href: string;
  averageScore: number | null;
  year: number | null;
  durationMinutes: number | null;
  episodeCount: number | null;
  genre: string | null;
};

/** Card de descoberta do AniList (Em alta / Temporada atual). */
export type DiscoverEntry = {
  anilistId: number;
  title: string;
  posterUrl: string | null;
  bannerUrl: string | null;
  averageScore: number | null;
  genre: string | null;
  year: number | null;
  episodeCount: number | null;
  durationMinutes: number | null;
  inLibrary: boolean;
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
 * Home da base aprovada (2026-12-27) + hero/descoberta (mesmo dia),
 * mobile first, estilo streaming escuro: hero estilo RaulFlix
 * (banner escurecido da última adição, chip de saudação por horário
 * com o nome do perfil ativo, título gigante, pergunta, botões e
 * metadados reais; sem adição, trending nº 1 rotulado "Em alta
 * agora"), sino, Favoritos (máx. 3 manuais), Assistindo, Quero ver,
 * Em alta agora e Temporada atual (AniList, adicionar em 1 toque
 * como Quero ver). Seção pessoal vazia vira convite curto — a home
 * nunca abre vazia. Só status — sem episódio.
 */
export function AnimeDashboard({
  entries: initialEntries,
  counts: initialCounts,
  profileId,
  profileName,
  notifications,
  hero,
  trending,
  season,
}: {
  entries: ShelfEntry[];
  counts: Counts;
  profileId: string;
  profileName: string;
  notifications: HomeNotification[];
  hero: HomeHero | null;
  trending: DiscoverEntry[];
  season: DiscoverEntry[];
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
  const [addingIds, setAddingIds] = useState<Set<number>>(new Set());
  const [addedIds, setAddedIds] = useState<Set<number>>(new Set());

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

  /** Adicionar em 1 toque das seções AniList: entra como Quero ver. */
  async function addDiscover(item: DiscoverEntry) {
    if (!profileId || addingIds.has(item.anilistId)) return;
    setAddingIds((prev) => new Set(prev).add(item.anilistId));
    try {
      const response = await fetch("/api/anime", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          anilistId: item.anilistId,
          profileId,
          status: "WATCHLIST",
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          typeof body?.message === "string" ? body.message : t("catalog.addError"),
        );
      }
      setAddedIds((prev) => new Set(prev).add(item.anilistId));
      if (body?.alreadyInLibrary) {
        // Já estava na prateleira: status antigo preservado, nada muda.
        toast.success(t("home.alreadyInList", { title: item.title }));
      } else {
        if (typeof body?.anime?.id === "string") {
          setEntries((prev) =>
            prev.some((entry) => entry.animeId === body.anime.id)
              ? prev
              : [
                  {
                    animeId: body.anime.id,
                    title: item.title,
                    posterUrl: item.posterUrl,
                    backdropUrl: item.bannerUrl,
                    status: "WATCHLIST" as const,
                    rating: null,
                    averageScore: item.averageScore,
                    genre: item.genre,
                    year: item.year,
                    episodeCount: item.episodeCount,
                    isFavorite: false,
                  },
                  ...prev,
                ],
          );
          setCounts((prev) => ({ ...prev, WATCHLIST: prev.WATCHLIST + 1 }));
        }
        toast.success(
          t("sheet.saved", {
            title: item.title,
            status: statusLabel(locale, "WATCHLIST"),
          }),
        );
      }
      // Recarrega o servidor: o hero passa a mostrar esta adição.
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error && error.message ? error.message : t("catalog.addError"),
      );
    } finally {
      setAddingIds((prev) => {
        const next = new Set(prev);
        next.delete(item.anilistId);
        return next;
      });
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

  function discoverCard(item: DiscoverEntry) {
    const added = item.inLibrary || addedIds.has(item.anilistId);
    const adding = addingIds.has(item.anilistId);
    const score =
      item.averageScore !== null ? formatRating(locale, item.averageScore / 10) : null;
    const meta = [
      item.year ? String(item.year) : null,
      item.genre,
      item.episodeCount ? `${item.episodeCount} eps` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <div key={item.anilistId} className="home-discover">
        <Link
          href={`/anime/anilist/${item.anilistId}`}
          className="home-discover-link"
          aria-label={item.title}
        >
          <span className="home-mini-cover">
            {item.posterUrl ? (
              <Image src={item.posterUrl} alt="" fill sizes="140px" unoptimized />
            ) : (
              <span aria-hidden="true">{item.title.slice(0, 1)}</span>
            )}
            {score && (
              <span className="home-rate">
                <Star size={11} aria-hidden className="home-rate-star" /> {score}
              </span>
            )}
          </span>
          <b>{item.title}</b>
          <small>{meta}</small>
        </Link>
        <button
          type="button"
          className={`home-discover-add${added ? " is-added" : ""}`}
          aria-label={
            added
              ? t("home.inList", { title: item.title })
              : t("home.addWant", { title: item.title })
          }
          aria-pressed={added}
          disabled={added || adding}
          onClick={() => void addDiscover(item)}
        >
          {adding ? (
            <LoaderCircle size={18} aria-hidden className="spin" />
          ) : added ? (
            <Check size={18} aria-hidden />
          ) : (
            <Plus size={18} aria-hidden />
          )}
        </button>
      </div>
    );
  }

  function discoverSection(title: string, items: DiscoverEntry[]) {
    return (
      <section className="home-section" aria-label={title}>
        {sectionHead(title, "/discover")}
        {items.length ? (
          <div className="home-row">{items.map(discoverCard)}</div>
        ) : (
          <p className="shelf-empty home-invite">{t("home.discoverEmpty")}</p>
        )}
      </section>
    );
  }

  const heroMeta = hero
    ? [
        hero.averageScore !== null
          ? `★ ${formatRating(locale, hero.averageScore / 10)}`
          : null,
        hero.year ? String(hero.year) : null,
        hero.durationMinutes
          ? `${hero.durationMinutes} min`
          : hero.episodeCount
            ? `${hero.episodeCount} eps`
            : null,
        hero.genre,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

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
      <section className="home-hero" aria-label={t("home.heroQuestion")}>
        {hero?.backdropUrl && (
          <Image
            src={hero.backdropUrl}
            alt=""
            fill
            sizes="(max-width: 980px) 100vw, 980px"
            unoptimized
            priority
          />
        )}
        <span className="home-hero-shade" aria-hidden="true" />
        <button
          type="button"
          className="home-bell home-hero-bell"
          aria-label={t("bell.label")}
          aria-expanded={bellOpen}
          onClick={() => setBellOpen(true)}
        >
          <Bell size={20} aria-hidden />
          {notifications.length > 0 && <span className="home-bell-dot" aria-hidden="true" />}
        </button>
        <div className="home-hero-copy">
          <span className="home-hero-chip">
            {t(greetingKey(), { name: profileName })}
          </span>
          {hero && (
            <span className="home-hero-kind">
              {hero.kind === "latest" ? t("home.heroLatest") : t("home.trending")}
            </span>
          )}
          {hero ? (
            <h1>
              <Link href={hero.href}>{hero.title}</Link>
            </h1>
          ) : (
            <h1>{t("home.heroEmptyTitle")}</h1>
          )}
          <p className="home-hero-question">{t("home.heroQuestion")}</p>
          {heroMeta && <p className="home-hero-meta">{heroMeta}</p>}
          <div className="home-hero-actions">
            <Link href="/discover?novo=1" className="home-hero-btn is-primary">
              <Plus size={18} aria-hidden /> {t("nav.add")}
            </Link>
            <Link href="/library" className="home-hero-btn">
              {t("nav.myList")}
            </Link>
          </div>
        </div>
      </section>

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
                {total === 0 ? (
                  <>
                    <p>{t("home.favoritesInviteEmpty")}</p>
                    <Link href="/discover?novo=1" className="app-cta">
                      {t("nav.add")}
                    </Link>
                  </>
                ) : (
                  <>
                    <p>{t("home.favoritesEmpty")}</p>
                    <button type="button" className="app-cta" onClick={openFavEditor}>
                      {t("home.chooseFavorites")}
                    </button>
                  </>
                )}
              </div>
            )}
          </section>

          <section className="home-section" aria-label={statusLabel(locale, "WATCHING")}>
            {sectionHead(statusLabel(locale, "WATCHING"), "/library?status=WATCHING")}
            {watching.length ? (
              <div className="home-row">{watching.slice(0, 12).map(posterCard)}</div>
            ) : (
              <p className="shelf-empty home-invite">{t("home.watchingEmpty")}</p>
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
              <p className="shelf-empty home-invite">{t("home.wantEmpty")}</p>
            )}
          </section>

          {discoverSection(t("home.trending"), trending)}

          {discoverSection(t("home.seasonNow"), season)}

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
