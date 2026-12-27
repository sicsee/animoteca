import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Bookmark, Clapperboard, Compass, PauseCircle, Play, Star, Users, XCircle } from "lucide-react";
import { resolveAnimePosterUrl, tmdbImage } from "@/lib/tmdb-image";
import { formatNumber, formatRating, statusLabel, translator, type Locale } from "@/lib/i18n";
import { ContinueWatching, type ContinueItem } from "@/components/continue-watching";

type AnimeItem = { id: string; title: string; kind: "SERIES" | "MOVIE"; posterPath: string | null; coverImageUrl?: string | null; releaseDate: Date | null; seasonYear?: number | null };
type Suggested = { id: number; name: string; poster_path: string | null; first_air_date: string };
type ProfileItem = { id: string; name: string; color: string; avatarUrl: string | null };

export function AnimeDashboard({ stats, recent, watchlist, paused, topRated, suggestions, profiles, tmdbConfigured, activeName, locale, continueWatching, profileId }: {
  stats: { catalog: number; watched: number; watchlist: number; paused: number; dropped: number; rating: string };
  recent: AnimeItem[]; watchlist: AnimeItem[]; paused: AnimeItem[]; topRated: Array<AnimeItem & { rating: string }>;
  suggestions: Suggested[]; profiles: ProfileItem[];
  tmdbConfigured: boolean;
  activeName: string;
  locale: Locale;
  continueWatching: ContinueItem[];
  profileId: string;
}) {
  const t = translator(locale);
  const sections = [
    { title: t("dashboard.recentlyAdded"), href: "/library", icon: Clapperboard, items: recent },
    { title: statusLabel(locale, "WATCHLIST"), href: "/watchlist", icon: Bookmark, items: watchlist },
    { title: t("dashboard.pausedToResume"), href: "/library", icon: PauseCircle, items: paused },
    { title: t("dashboard.bestRatings"), href: "/library?sort=rating", icon: Star, items: topRated },
  ];
  return <div className="dashboard-page">
    <header className="dashboard-welcome"><div><h1>{activeName ? t("dashboard.hello", { name: activeName }) : t("dashboard.welcomeBack")}</h1></div><Link href="/discover" className="dashboard-discover"><Compass size={17} aria-hidden /> {t("dashboard.discover")}</Link></header>
    <ContinueWatching items={continueWatching} profileId={profileId} />
    <section className="dashboard-stats" aria-label={t("dashboard.stats")}><Stat icon={<Clapperboard />} label={t("dashboard.inCatalog")} value={formatNumber(locale, stats.catalog)} /><Stat icon={<Play />} label={t("dashboard.episodesWatched")} value={formatNumber(locale, stats.watched)} /><Stat icon={<Bookmark />} label={statusLabel(locale, "WATCHLIST")} value={formatNumber(locale, stats.watchlist)} /><Stat icon={<PauseCircle />} label={t("status.pausedPlural")} value={formatNumber(locale, stats.paused)} /><Stat icon={<XCircle />} label={t("status.droppedPlural")} value={formatNumber(locale, stats.dropped)} /><Stat icon={<Star />} label={t("dashboard.averageRating")} value={stats.rating === "—" ? stats.rating : formatRating(locale, Number(stats.rating))} /></section>
    {sections.map(({ title, href, icon: Icon, items }) => <section className="dashboard-section" key={title}><div className="dashboard-section-head"><h2><Icon size={18} aria-hidden />{title}</h2><Link href={href}>{t("dashboard.viewAll")} <ArrowRight size={15} aria-hidden /></Link></div>{items.length ? <div className="dashboard-posters">{items.map(item => <Poster key={item.id} anime={item} locale={locale} rating={"rating" in item ? formatRating(locale, Number(item.rating)) : undefined} />)}</div> : <p className="dashboard-empty empty-state">{t("dashboard.emptySection")} <Link href="/discover">{t("dashboard.exploreCatalog")}</Link></p>}</section>)}
    <section className="dashboard-section"><div className="dashboard-section-head"><h2><Compass size={18} aria-hidden />{t("dashboard.suggestions")}</h2><Link href="/discover">{t("dashboard.explore")} <ArrowRight size={15} aria-hidden /></Link></div>{suggestions.length ? <div className="dashboard-posters">{suggestions.slice(0,6).map(item => <article className="dashboard-poster" key={item.id}><div className="dashboard-poster-art">{item.poster_path ? <Image src={tmdbImage(item.poster_path)!} alt={item.name} fill sizes="150px" /> : <span aria-hidden="true">{item.name.slice(0,1)}</span>}</div><strong>{item.name}</strong><small>{item.first_air_date?.slice(0,4) || "—"}</small></article>)}</div> : <p className="dashboard-empty empty-state">{tmdbConfigured ? t("dashboard.suggestionsError") : <>{t("dashboard.configureTmdbBefore")} <code>TMDB_API_KEY</code> <code>.env.local</code> {t("dashboard.configureTmdbAfter")}</>}</p>}</section>
    <section className="dashboard-section"><div className="dashboard-section-head"><h2><Users size={18} aria-hidden />{t("dashboard.profiles")}</h2><Link href="/profiles">{t("dashboard.manage")} <ArrowRight size={15} aria-hidden /></Link></div><div className="dashboard-profiles">{profiles.map(profile => <Link href="/profiles" key={profile.id} className="dashboard-profile"><span aria-hidden="true" style={{ background: profile.color }}>{profile.avatarUrl ? <img src={profile.avatarUrl} alt="" /> : profile.name.slice(0,1).toUpperCase()}</span><strong>{profile.name}</strong></Link>)}</div></section>
  </div>;
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | number }) { return <article className="dashboard-stat"><span aria-hidden="true">{icon}</span><strong>{value}</strong><span>{label}</span></article>; }
function Poster({ anime, rating, locale }: { anime: AnimeItem; rating?: string; locale: Locale }) {
  const t = translator(locale);
  const posterUrl = resolveAnimePosterUrl(anime);
  return (
    <Link href={`/anime/${anime.id}`} className="dashboard-poster">
      <div className="dashboard-poster-art">
        {posterUrl ? (
          <Image src={posterUrl} alt={anime.title} fill sizes="150px" unoptimized />
        ) : (
          <span aria-hidden="true">{anime.title.slice(0, 1)}</span>
        )}
        {rating && (
          <b className="dashboard-rating">
            <span aria-hidden="true">★ {rating}</span>
            <span className="sr-only">{t("common.rating")}: {rating}</span>
          </b>
        )}
      </div>
      <strong>{anime.title}</strong>
      <small>{anime.releaseDate?.getFullYear() ?? anime.seasonYear ?? t(anime.kind === "SERIES" ? "common.series" : "common.movie")}</small>
    </Link>
  );
}
