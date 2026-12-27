"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle } from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import { useToast } from "@/components/toast-provider";
import { formatNumber, formatRating } from "@/lib/i18n";

export type ContinueItem = {
  animeId: string;
  title: string;
  posterUrl: string | null;
  year: number | null;
  rating: number | null;
  episodes: Array<{
    id: string;
    seasonNumber: number;
    episodeNumber: number;
    name: string;
    watched: boolean;
  }>;
};

type Episode = ContinueItem["episodes"][number];

function nextOf(item: ContinueItem): Episode | undefined {
  return item.episodes.find((ep) => !ep.watched);
}
function watchedOf(item: ContinueItem): number {
  return item.episodes.filter((ep) => ep.watched).length;
}
function seasonCount(item: ContinueItem): number {
  return new Set(item.episodes.map((ep) => ep.seasonNumber)).size;
}

/**
 * V1 "Sessão de hoje" (escolha do Nicolas, 2026-12-27): próximo episódio
 * gigante + fila "Depois dele". Marcar em 1 toque nos dados reais
 * (PUT /api/episodes/[id]/progress) com toast Desfazer (watched: false).
 */
export function ContinueWatching({ items, profileId }: { items: ContinueItem[]; profileId: string }) {
  const { locale, t } = useLocale();
  const toast = useToast();
  const router = useRouter();
  const [state, setState] = useState(items);
  const [pending, setPending] = useState<string | null>(null);
  const [justMarked, setJustMarked] = useState<string | null>(null);

  /** "T2 · Ep. 5" quando há mais de uma temporada; senão só "Ep. 5". */
  function episodeLabel(item: ContinueItem, ep: Episode): string {
    return seasonCount(item) > 1
      ? t("dashboard.seasonEpisode", {
          season: formatNumber(locale, ep.seasonNumber),
          number: formatNumber(locale, ep.episodeNumber),
        })
      : t("dashboard.episodeShort", { number: formatNumber(locale, ep.episodeNumber) });
  }

  function setWatchedLocal(animeId: string, episodeId: string, watched: boolean) {
    setState((prev) =>
      prev.map((row) =>
        row.animeId === animeId
          ? { ...row, episodes: row.episodes.map((ep) => (ep.id === episodeId ? { ...ep, watched } : ep)) }
          : row,
      ),
    );
  }

  async function putProgress(episodeId: string, watched: boolean): Promise<boolean> {
    const response = await fetch(`/api/episodes/${episodeId}/progress`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profileId, watched }),
    });
    return response.ok;
  }

  async function undo(item: ContinueItem, episode: Episode) {
    try {
      if (!(await putProgress(episode.id, false))) throw new Error();
      setWatchedLocal(item.animeId, episode.id, false);
      toast.success(t("dashboard.undone"));
      router.refresh();
    } catch {
      toast.error(t("episodes.progressError"));
    }
  }

  async function mark(item: ContinueItem, episode: Episode) {
    if (!profileId || pending) return;
    setPending(episode.id);
    try {
      if (!(await putProgress(episode.id, true))) throw new Error();
      setWatchedLocal(item.animeId, episode.id, true);
      setJustMarked(item.animeId);
      window.setTimeout(() => setJustMarked((current) => (current === item.animeId ? null : current)), 1100);
      const finished = item.episodes.length > 0 && watchedOf(item) + 1 >= item.episodes.length;
      toast.success(
        finished
          ? t("dashboard.completedTitle", { title: item.title })
          : t("dashboard.markedEpisode", {
              number: formatNumber(locale, episode.episodeNumber),
              title: item.title,
            }),
        { label: t("common.undo"), onClick: () => void undo(item, episode) },
      );
      router.refresh();
    } catch {
      toast.error(t("episodes.progressError"));
    } finally {
      setPending(null);
    }
  }

  const withNext = state.filter((item) => nextOf(item));
  const hero = withNext[0] ?? state[0];
  const queue = withNext.filter((item) => item.animeId !== hero?.animeId).slice(0, 3);

  if (!hero) {
    return (
      <section className="session-empty" aria-label={t("dashboard.continueWatching")}>
        <h2>{t("dashboard.continueWatching")}</h2>
        <p>{t("dashboard.continueEmpty")}</p>
        <div className="session-empty-actions">
          <Link href="/discover" className="session-mark">{t("dashboard.discover")}</Link>
          <Link href="/watchlist" className="session-mark session-mark--ghost">{t("nav.watchlist")}</Link>
        </div>
      </section>
    );
  }

  const heroNext = nextOf(hero);
  const heroWatched = watchedOf(hero);
  const heroTotal = hero.episodes.length;
  const heroPct = heroTotal ? heroWatched / heroTotal : 0;
  const heroRemaining = heroTotal - heroWatched;
  const heroMeta = [
    hero.year ? String(hero.year) : null,
    hero.rating !== null
      ? t("dashboard.yourRating", { rating: formatRating(locale, hero.rating) })
      : null,
    heroWatched > 0
      ? t("dashboard.stoppedAt", { number: formatNumber(locale, heroWatched) })
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="session" aria-label={t("dashboard.continueWatching")}>
      <Link
        href={`/anime/${hero.animeId}`}
        className="session-cover"
        aria-label={`${hero.title} — ${t("dashboard.openAnime")}`}
      >
        {hero.posterUrl ? (
          <Image src={hero.posterUrl} alt="" fill sizes="(max-width: 820px) 100vw, 300px" unoptimized priority />
        ) : (
          <span aria-hidden="true">{hero.title.slice(0, 1)}</span>
        )}
      </Link>
      <div className="session-info">
        <p className="session-kicker">{t("dashboard.continueWatching")}</p>
        <h2>
          <Link href={`/anime/${hero.animeId}`}>{hero.title}</Link>
        </h2>
        {heroNext ? (
          <>
            <p className="session-next">
              {heroWatched === 0
                ? t("dashboard.startEpisode", { number: formatNumber(locale, heroNext.episodeNumber) })
                : seasonCount(hero) > 1
                  ? t("dashboard.nextSeasonEpisode", {
                      season: formatNumber(locale, heroNext.seasonNumber),
                      number: formatNumber(locale, heroNext.episodeNumber),
                    })
                  : t("dashboard.nextEpisode", { number: formatNumber(locale, heroNext.episodeNumber) })}
              <span>
                {" "}
                {t("dashboard.episodesProgress", {
                  watched: formatNumber(locale, heroWatched),
                  total: formatNumber(locale, heroTotal),
                })}
              </span>
              {heroNext.name ? <span className="session-ep-name"> · {heroNext.name}</span> : null}
            </p>
            {heroMeta ? <p className="session-meta">{heroMeta}</p> : null}
            <div
              className="session-bar"
              role="progressbar"
              aria-valuenow={Math.round(heroPct * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={hero.title}
            >
              <i style={{ transform: `scaleX(${heroPct})` }} />
            </div>
            <p className="session-remaining">
              {heroRemaining === 1
                ? t("dashboard.remainingOne")
                : t("dashboard.remaining", { count: formatNumber(locale, heroRemaining) })}
              {" · "}
              {formatNumber(locale, Math.round(heroPct * 100))}%
            </p>
            <button
              type="button"
              className={`session-mark session-mark--big${justMarked === hero.animeId ? " is-just-marked" : ""}`}
              disabled={pending === heroNext.id}
              aria-busy={pending === heroNext.id}
              onClick={() => void mark(hero, heroNext)}
            >
              {pending === heroNext.id ? (
                <LoaderCircle size={18} className="spin" aria-hidden />
              ) : (
                <Check size={18} aria-hidden />
              )}
              {t("dashboard.markWatched", { number: formatNumber(locale, heroNext.episodeNumber) })}
            </button>
          </>
        ) : heroTotal > 0 ? (
          <p className="session-next">
            {t("dashboard.episodesProgress", {
              watched: formatNumber(locale, heroWatched),
              total: formatNumber(locale, heroTotal),
            })}
          </p>
        ) : (
          <>
            <p className="session-meta">{t("dashboard.noEpisodesSynced")}</p>
            <Link href={`/anime/${hero.animeId}`} className="session-mark session-mark--ghost">
              {t("dashboard.openAnime")}
            </Link>
          </>
        )}

        {queue.length > 0 && (
          <div className="session-queue">
            <h3>{t("dashboard.afterThis")}</h3>
            {queue.map((item) => {
              const next = nextOf(item)!;
              const watched = watchedOf(item);
              return (
                <div className="session-queue-row" key={item.animeId}>
                  <Link
                    href={`/anime/${item.animeId}`}
                    className="session-queue-cover"
                    aria-label={`${item.title} — ${t("dashboard.openAnime")}`}
                  >
                    {item.posterUrl ? (
                      <Image src={item.posterUrl} alt="" fill sizes="40px" unoptimized />
                    ) : (
                      <span aria-hidden="true">{item.title.slice(0, 1)}</span>
                    )}
                  </Link>
                  <div className="session-queue-who">
                    <strong>
                      <Link href={`/anime/${item.animeId}`}>{item.title}</Link>
                    </strong>
                    <span>
                      {seasonCount(item) > 1
                        ? t("dashboard.nextSeasonEpisode", {
                            season: formatNumber(locale, next.seasonNumber),
                            number: formatNumber(locale, next.episodeNumber),
                          })
                        : t("dashboard.nextEpisode", {
                            number: formatNumber(locale, next.episodeNumber),
                          })}
                      {" · "}
                      {formatNumber(locale, watched)}/{formatNumber(locale, item.episodes.length)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`session-mark${justMarked === item.animeId ? " is-just-marked" : ""}`}
                    disabled={pending === next.id}
                    aria-busy={pending === next.id}
                    aria-label={t("library.markNextLabel", {
                      episode: episodeLabel(item, next),
                      title: item.title,
                    })}
                    onClick={() => void mark(item, next)}
                  >
                    {pending === next.id ? (
                      <LoaderCircle size={16} className="spin" aria-hidden />
                    ) : (
                      <Check size={16} aria-hidden />
                    )}
                    {t("dashboard.watchedShort")}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
