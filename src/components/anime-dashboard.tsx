import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Bookmark, BookOpen, Compass, PauseCircle, Star, Users } from "lucide-react";
import { tmdbImage } from "@/lib/tmdb-image";
import { formatNumber, formatRating, statusLabel, translator, type Locale } from "@/lib/i18n";
import { ContinueWatching, type ContinueItem } from "@/components/continue-watching";

type Suggested = { id: number; name: string; poster_path: string | null; first_air_date: string };

/**
 * Tela principal V1 "Sessão de hoje" (2026-12-27): sessão gigante no topo,
 * uma linha de estatísticas, atalhos e sugestões clicáveis. A parede de
 * 7 blocos/~50 capas saiu; o resto mora na biblioteca/dock.
 */
export function AnimeDashboard({
  stats,
  suggestions,
  activeName,
  locale,
  continueWatching,
  profileId,
}: {
  stats: {
    watching: number;
    watchlist: number;
    paused: number;
    completed: number;
    watched: number;
    rating: string;
  };
  suggestions: Suggested[];
  activeName: string;
  locale: Locale;
  continueWatching: ContinueItem[];
  profileId: string;
}) {
  const t = translator(locale);
  const statsLine = [
    t("dashboard.watchingCount", { count: formatNumber(locale, stats.watching) }),
    t("dashboard.queueCount", { count: formatNumber(locale, stats.watchlist) }),
    t("dashboard.completedCount", { count: formatNumber(locale, stats.completed) }),
    t("dashboard.episodesMarked", { count: formatNumber(locale, stats.watched) }),
    stats.rating !== "—"
      ? `${t("dashboard.averageRating")} ${formatRating(locale, Number(stats.rating))}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const shortcuts = [
    { href: "/library", icon: BookOpen, label: t("dashboard.openLibrary"), count: null as number | null },
    { href: "/watchlist", icon: Bookmark, label: statusLabel(locale, "WATCHLIST"), count: stats.watchlist },
    { href: "/library?status=PAUSED", icon: PauseCircle, label: t("status.pausedPlural"), count: stats.paused },
    { href: "/library?ordem=rating", icon: Star, label: t("dashboard.bestRatingsShort"), count: null },
    { href: "/discover", icon: Compass, label: t("nav.discover"), count: null },
    { href: "/profiles", icon: Users, label: t("dashboard.profiles"), count: null },
  ];

  return (
    <div className="dashboard-page">
      <header className="dashboard-welcome">
        <div>
          <h1>{activeName ? t("dashboard.hello", { name: activeName }) : t("dashboard.welcomeBack")}</h1>
          <p className="dashboard-lede">{t("dashboard.sessionLead")}</p>
        </div>
      </header>

      <ContinueWatching items={continueWatching} profileId={profileId} />

      <p className="dashboard-stats-line" aria-label={t("dashboard.stats")}>
        {statsLine}
      </p>

      <nav className="dashboard-shortcuts" aria-label={t("dashboard.shortcuts")}>
        {shortcuts.map(({ href, icon: Icon, label, count }) => (
          <Link key={href + label} href={href} className="dashboard-shortcut">
            <Icon size={17} aria-hidden />
            <span>{label}</span>
            {count !== null ? <b>{formatNumber(locale, count)}</b> : null}
          </Link>
        ))}
      </nav>

      {suggestions.length > 0 && (
        <section className="dashboard-section">
          <div className="dashboard-section-head">
            <h2>
              <Compass size={18} aria-hidden />
              {t("dashboard.suggestions")}
            </h2>
            <Link href="/discover">
              {t("dashboard.explore")} <ArrowRight size={15} aria-hidden />
            </Link>
          </div>
          <div className="dashboard-posters">
            {suggestions.slice(0, 6).map((item) => (
              <Link key={item.id} href={`/anime/tmdb/${item.id}`} className="dashboard-poster">
                <div className="dashboard-poster-art">
                  {item.poster_path ? (
                    <Image src={tmdbImage(item.poster_path)!} alt="" fill sizes="150px" />
                  ) : (
                    <span aria-hidden="true">{item.name.slice(0, 1)}</span>
                  )}
                </div>
                <strong>{item.name}</strong>
                <small>{item.first_air_date?.slice(0, 4) || "—"}</small>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
