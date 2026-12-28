"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowRight,
  Bookmark,
  CalendarDays,
  Check,
  ChevronRight,
  PlayCircle,
  Plus,
  Shapes,
  Star,
} from "lucide-react";
import { StatusSheet, type StatusSheetItem } from "@/components/status-sheet";
import { useLocale } from "@/components/locale-provider";
import { useToast } from "@/components/toast-provider";
import { statusColorClass, type AnimeListStatusValue } from "@/lib/anime-status";
import { ratingToStars } from "@/lib/favorites";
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
export type HomeHeroData = {
  kind: "latest" | "trending";
  title: string;
  backdropUrl: string | null;
  href: string;
  averageScore: number | null;
  year: number | null;
  durationMinutes: number | null;
  episodeCount: number | null;
  genre: string | null;
  /** Status do usuário (só última adição; trending = null). */
  status: AnimeListStatusValue | null;
  /** Nota do usuário 0–10 (só última adição; exibida em estrelas). */
  rating: number | null;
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

type Counts = Record<AnimeListStatusValue, number>;

/**
 * Stats reais do perfil ativo para o carrossel da home (2026-12-27,
 * no lugar dos favoritos — favoritos máx. 3 seguem no perfil/detalhe).
 * Só dado real: sem nota/gênero, o card mostra vazio honesto.
 */
export type HomeStats = {
  completed: number;
  watching: number;
  want: number;
  /** Nota média do perfil na escala 0–10; null sem nenhuma nota. */
  averageRating: number | null;
  ratedCount: number;
  /** Gênero mais frequente entre os "já assisti"; null sem concluído. */
  topGenre: { name: string; count: number } | null;
  /** Registros mexidos (updatedAt) no mês atual. */
  monthActivity: number;
  monthLabel: string;
};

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
 * agora"), Stats do perfil (carrossel de cards reais),
 * Assistindo, Quero assistir, Em alta agora e Temporada atual
 * (AniList em Suspense; adicionar abre o mesmo modal de status +
 * estrelas, nada direto para a watchlist). Favoritos
 * máx. 3 moram no perfil/detalhe, não mais na home. Seção pessoal
 * vazia vira convite curto — a home nunca abre vazia. Só status,
 * sem episódio: é tracker, não streaming.
 */
export function AnimeDashboard({
  entries: initialEntries,
  counts: initialCounts,
  profileId,
  profileName,
  heroSlot,
  stats,
  discoverTrending,
  discoverSeason,
}: {
  entries: ShelfEntry[];
  counts: Counts;
  profileId: string;
  profileName: string;
  /** Hero (última adição ou trending em Suspense). */
  heroSlot: React.ReactNode;
  stats: HomeStats;
  /** Seções AniList em Suspense: a home não espera por elas. */
  discoverTrending: React.ReactNode;
  discoverSeason: React.ReactNode;
}) {
  const { locale, t } = useLocale();
  const toast = useToast();
  const router = useRouter();
  const [entries, setEntries] = useState(initialEntries);
  const [counts, setCounts] = useState(initialCounts);
  const [selected, setSelected] = useState<ShelfEntry | null>(null);
  const [statsIndex, setStatsIndex] = useState(0);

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
              rating: formatRating(locale, ratingToStars(rating)),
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
            <Image src={entry.posterUrl} alt="" fill quality={85} sizes="(max-width: 1023px) 50vw, 260px" />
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

  // Cards de stats: só dado real do perfil; vazio honesto quando
  // ainda não há nota/gênero/atividade para mostrar.
  const averageStars =
    stats.averageRating !== null ? ratingToStars(stats.averageRating) : null;
  const statCards = [
    {
      key: "completed",
      iconClass: "home-stat-icon--completed",
      icon: <Check size={20} aria-hidden />,
      value: String(counts.COMPLETED),
      label: statusLabel(locale, "COMPLETED"),
      detail:
        counts.COMPLETED > 0
          ? t("home.statsCompletedDetail")
          : t("home.statsCompletedEmpty"),
      href: "/library?status=COMPLETED",
    },
    {
      key: "watching",
      iconClass: "home-stat-icon--watching",
      icon: <PlayCircle size={20} aria-hidden />,
      value: String(counts.WATCHING),
      label: statusLabel(locale, "WATCHING"),
      detail:
        counts.WATCHING > 0
          ? t("home.statsWatchingDetail")
          : t("home.statsWatchingEmpty"),
      href: "/library?status=WATCHING",
    },
    {
      key: "want",
      iconClass: "home-stat-icon--watchlist",
      icon: <Bookmark size={20} aria-hidden />,
      value: String(counts.WATCHLIST),
      label: statusLabel(locale, "WATCHLIST"),
      detail: counts.WATCHLIST > 0 ? t("home.statsWantDetail") : t("home.statsWantEmpty"),
      href: "/library?status=WATCHLIST",
    },
    {
      key: "average",
      iconClass: "home-stat-icon--gold",
      icon: <Star size={20} aria-hidden />,
      value:
        averageStars !== null ? `${formatRating(locale, averageStars)} ★` : "—",
      label: t("home.statsAverage"),
      detail:
        stats.averageRating !== null
          ? t("home.statsAverageDetail", { count: stats.ratedCount })
          : t("home.statsAverageEmpty"),
      href: "/library",
    },
    {
      key: "genre",
      iconClass: "home-stat-icon--gold",
      icon: <Shapes size={20} aria-hidden />,
      value: stats.topGenre ? stats.topGenre.name : "—",
      label: t("home.statsGenre"),
      detail: stats.topGenre
        ? t("home.statsGenreDetail", { count: stats.topGenre.count })
        : t("home.statsGenreEmpty"),
      href: stats.topGenre
        ? `/library?genero=${encodeURIComponent(stats.topGenre.name)}`
        : "/library?status=COMPLETED",
    },
    {
      key: "month",
      iconClass: "home-stat-icon--gold",
      icon: <CalendarDays size={20} aria-hidden />,
      value: String(stats.monthActivity),
      label: t("home.statsMonth"),
      detail:
        stats.monthActivity > 0
          ? t("home.statsMonthDetail", { month: stats.monthLabel })
          : t("home.statsMonthEmpty", { month: stats.monthLabel }),
      href: "/history",
    },
  ];

  return (
    <div className="home-page">
      {heroSlot}

      <>
          <section className="home-section" aria-label={t("home.stats")}>
            {sectionHead(t("home.stats"), null)}
            <div
              className="home-stats-track"
              onScroll={(event) => {
                const el = event.currentTarget;
                const card = el.querySelector<HTMLElement>(".home-stat-card");
                const step = card ? card.offsetWidth + 14 : el.clientWidth;
                setStatsIndex(
                  Math.max(0, Math.min(Math.round(el.scrollLeft / step), statCards.length - 1)),
                );
              }}
            >
              {statCards.map((card) => (
                <Link key={card.key} href={card.href} className="home-stat-card">
                  <span className={`home-stat-icon ${card.iconClass}`} aria-hidden="true">
                    {card.icon}
                  </span>
                  <b className="home-stat-value">{card.value}</b>
                  <span className="home-stat-label">{card.label}</span>
                  <small className="home-stat-detail">{card.detail}</small>
                </Link>
              ))}
            </div>
            <div className="home-dots" aria-hidden="true">
              {statCards.map((card, index) => (
                <i key={card.key} className={index === statsIndex ? "is-on" : ""} />
              ))}
            </div>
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
                        <Image src={entry.posterUrl} alt="" fill quality={85} sizes="128px" />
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
                      <span className="home-chip home-chip--watchlist">{statusLabel(locale, "WATCHLIST")}</span>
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

          {discoverTrending}

          {discoverSeason}

          {quiet.length > 0 && (
            <nav className="home-quiet" aria-label={t("nav.myList")}>
              {quiet.map((status) => (
                <Link key={status} data-status={status} href={`/library?status=${status}`}>
                  {statusLabel(locale, status)} <b>{counts[status]}</b>
                </Link>
              ))}
            </nav>
          )}
      </>

      <StatusSheet item={sheetItem} onClose={() => setSelected(null)} onSave={save} />
    </div>
  );
}

/**
 * Seção de descoberta da home (Em alta / Temporada atual), renderizada
 * no servidor dentro de Suspense — a home abre sem esperar o AniList.
 * O botão + abre o MESMO modal de adicionar do resto do app
 * (status + 5 estrelas + salvar); nada entra direto na watchlist.
 * Tocar no card abre o detalhe unificado.
 */
export function DiscoverSection({
  title,
  items,
  profileId,
}: {
  title: string;
  items: DiscoverEntry[];
  profileId: string;
}) {
  const { locale, t } = useLocale();
  const toast = useToast();
  const router = useRouter();
  const [selected, setSelected] = useState<DiscoverEntry | null>(null);
  const [addedIds, setAddedIds] = useState<Set<number>>(new Set());

  async function save(
    status: AnimeListStatusValue,
    rating: number | null,
  ): Promise<boolean> {
    if (!selected || !profileId) return false;
    const item = selected;
    try {
      const response = await fetch("/api/anime", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          anilistId: item.anilistId,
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
      // Já estava na lista: aplica o status/nota do modal via PUT.
      const outcome = Array.isArray(body?.entries)
        ? body.entries.find(
            (entry: { profileId?: unknown }) => entry?.profileId === profileId,
          )?.outcome
        : null;
      if (outcome === "preserved" && typeof body?.anime?.id === "string") {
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
      setAddedIds((prev) => new Set(prev).add(item.anilistId));
      toast.success(
        rating !== null
          ? t("sheet.savedWithRating", {
              title: item.title,
              status: statusLabel(locale, status),
              rating: formatRating(locale, ratingToStars(rating)),
            })
          : t("sheet.saved", {
              title: item.title,
              status: statusLabel(locale, status),
            }),
      );
      router.refresh();
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : t("catalog.addError"),
      );
      return false;
    }
  }

  const sheetItem: StatusSheetItem | null = selected
    ? {
        title: selected.title,
        posterUrl: selected.posterUrl,
        meta: [selected.genre, selected.year ? String(selected.year) : null]
          .filter(Boolean)
          .join(" · "),
        status: "WATCHLIST",
        rating: null,
        detailHref: `/anime/anilist/${selected.anilistId}`,
      }
    : null;

  return (
    <section className="home-section" aria-label={title}>
      <div className="home-section-head">
        <h2>{title}</h2>
        <Link href="/discover">
          {t("dashboard.viewAll")} <ChevronRight size={15} aria-hidden />
        </Link>
      </div>
      {items.length ? (
        <div className="home-row">
          {items.map((item) => {
            const added = item.inLibrary || addedIds.has(item.anilistId);
            const score =
              item.averageScore !== null
                ? formatRating(locale, item.averageScore / 10)
                : null;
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
                      <Image src={item.posterUrl} alt="" fill quality={85} sizes="(max-width: 1023px) 50vw, 260px" />
                    ) : (
                      <span aria-hidden="true">{item.title.slice(0, 1)}</span>
                    )}
                    {score && (
                      <span className="home-rate">
                        <Star size={11} aria-hidden className="home-rate-star" />{" "}
                        {score}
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
                      : t("catalog.openSheet", { title: item.title })
                  }
                  aria-pressed={added}
                  onClick={() => setSelected(item)}
                >
                  {added ? (
                    <Check size={18} aria-hidden />
                  ) : (
                    <Plus size={18} aria-hidden />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="shelf-empty home-invite">{t("home.discoverEmpty")}</p>
      )}
      <StatusSheet
        item={sheetItem}
        onClose={() => setSelected(null)}
        onSave={save}
      />
    </section>
  );
}

/** Esqueleto enquanto a seção AniList carrega (Suspense). */
export function DiscoverSectionSkeleton({ title }: { title: string }) {
  return (
    <section className="home-section" aria-label={title} aria-busy="true">
      <div className="home-section-head">
        <h2>{title}</h2>
      </div>
      <div className="home-discover-skeleton" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
    </section>
  );
}

/** Hero da home: última adição do perfil ou trending nº 1 rotulado. */
export function HomeHero({
  hero,
  profileName,
}: {
  hero: HomeHeroData | null;
  profileName: string;
}) {
  const { locale, t } = useLocale();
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
  return (
    <section className="home-hero" aria-label={t("home.heroQuestion")}>
      {hero?.backdropUrl && (
        <span className="home-hero-art">
          <Image
            src={hero.backdropUrl}
            alt=""
            fill
            sizes="(max-width: 1023px) 100vw, 700px"
            priority
          />
          {/* Complemento desktop da arte (2026-12-28): faixa inferior
              com título/status/nota/Abrir ficha. Oculto no mobile. */}
          <span className="home-hero-art-overlay">
            <span className="home-hero-art-info">
              <b>{hero.title}</b>
              <span className="home-hero-art-meta">
                {hero.kind === "latest" && hero.status ? (
                  <span className={`profile-activity-status ${statusColorClass(hero.status)}`}>
                    {statusLabel(locale, hero.status)}
                  </span>
                ) : (
                  <span className="home-hero-art-trending">{t("home.trending")}</span>
                )}
                {hero.kind === "latest" && hero.rating !== null ? (
                  <span className="home-hero-art-stars" aria-label={t("stars.ratingOf", { n: formatRating(locale, ratingToStars(hero.rating)) })}>
                    {[1,2,3,4,5].map((star) => (
                      <Star key={star} size={15} aria-hidden className={ratingToStars(hero.rating!) >= star - 0.25 ? "is-on" : ""} fill={ratingToStars(hero.rating!) >= star - 0.25 ? "currentColor" : "none"} />
                    ))}
                    <b>{formatRating(locale, ratingToStars(hero.rating))}</b>
                  </span>
                ) : hero.averageScore !== null ? (
                  <span className="home-hero-art-score">★ {formatRating(locale, hero.averageScore / 10)} AniList</span>
                ) : null}
              </span>
            </span>
            <Link href={hero.href} className="home-hero-art-open">
              {t("home.openDetail")} <ArrowRight size={16} aria-hidden />
            </Link>
          </span>
        </span>
      )}
      <span className="home-hero-shade" aria-hidden="true" />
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
        <p className="home-hero-lead">{t("home.heroLead")}</p>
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
  );
}
