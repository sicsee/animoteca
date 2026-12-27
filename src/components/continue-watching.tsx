"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle, Play } from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import { useToast } from "@/components/toast-provider";
import { formatNumber } from "@/lib/i18n";

export type ContinueItem = {
  animeId: string;
  title: string;
  posterUrl: string | null;
  episodes: Array<{
    id: string;
    seasonNumber: number;
    episodeNumber: number;
    name: string;
    watched: boolean;
  }>;
};

/** Bloco "continuar assistindo / próximo episódio" (probe 3) no visual Capas. */
export function ContinueWatching({ items, profileId }: { items: ContinueItem[]; profileId: string }) {
  const { locale, t } = useLocale();
  const toast = useToast();
  const router = useRouter();
  const [state, setState] = useState(items);
  const [pending, setPending] = useState<string | null>(null);
  const [justMarked, setJustMarked] = useState<string | null>(null);

  async function mark(item: ContinueItem, episodeId: string) {
    if (!profileId || pending) return;
    setPending(episodeId);
    try {
      const response = await fetch(`/api/episodes/${episodeId}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId, watched: true }),
      });
      if (!response.ok) throw new Error();
      setState(prev =>
        prev.map(row =>
          row.animeId === item.animeId
            ? { ...row, episodes: row.episodes.map(ep => (ep.id === episodeId ? { ...ep, watched: true } : ep)) }
            : row,
        ),
      );
      setJustMarked(item.animeId);
      window.setTimeout(() => setJustMarked((current) => (current === item.animeId ? null : current)), 1100);
      toast.success(t("episodes.markedWatched"));
      router.refresh();
    } catch {
      toast.error(t("episodes.progressError"));
    } finally {
      setPending(null);
    }
  }

  if (!state.length) {
    return (
      <section className="continue-block" aria-label={t("dashboard.continueWatching")}>
        <h2>{t("dashboard.continueWatching")}</h2>
        <p className="continue-empty">
          {t("dashboard.continueEmpty")} <Link href="/discover">{t("dashboard.exploreCatalog")}</Link>
        </p>
      </section>
    );
  }

  return (
    <section className="continue-block" aria-label={t("dashboard.continueWatching")}>
      <h2>{t("dashboard.continueWatching")}</h2>
      <div className="continue-list">
        {state.map(item => {
          const total = item.episodes.length;
          const watched = item.episodes.filter(ep => ep.watched).length;
          const next = item.episodes.find(ep => !ep.watched);
          const pct = total ? Math.round((watched / total) * 100) : 0;
          return (
            <article className={`continue-card${justMarked === item.animeId ? " is-just-marked" : ""}`} key={item.animeId}>
              <Link href={`/anime/${item.animeId}`} className="continue-cover" aria-label={`${item.title} — ${t("dashboard.openAnime")}`}>
                {item.posterUrl ? (
                  <Image src={item.posterUrl} alt="" fill sizes="84px" unoptimized />
                ) : (
                  <span aria-hidden="true">{item.title.slice(0, 1)}</span>
                )}
              </Link>
              <div className="continue-info">
                <strong>
                  <Link href={`/anime/${item.animeId}`}>{item.title}</Link>
                </strong>
                {next ? (
                  <>
                    <p className="continue-next">
                      {watched === 0
                        ? t("dashboard.startEpisode", { number: formatNumber(locale, next.episodeNumber) })
                        : t("dashboard.nextEpisode", { number: formatNumber(locale, next.episodeNumber) })}
                      {next.name ? <span> · {next.name}</span> : null}
                    </p>
                    <p className="continue-meta">
                      {t("dashboard.episodesProgress", {
                        watched: formatNumber(locale, watched),
                        total: formatNumber(locale, total),
                      })}
                    </p>
                    <div className="continue-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={item.title}>
                      <i style={{ width: `${pct}%` }} />
                    </div>
                    <button
                      type="button"
                      className={`continue-mark${justMarked === item.animeId ? " is-just-marked" : ""}`}
                      disabled={pending === next.id}
                      onClick={() => void mark(item, next.id)}
                    >
                      {pending === next.id ? <LoaderCircle size={16} className="spin" aria-hidden /> : <Check size={16} aria-hidden />}
                      {t("dashboard.markWatched", { number: formatNumber(locale, next.episodeNumber) })}
                    </button>
                  </>
                ) : total > 0 ? (
                  <p className="continue-next">
                    <Play size={14} aria-hidden /> {t("dashboard.episodesProgress", { watched: formatNumber(locale, watched), total: formatNumber(locale, total) })}
                  </p>
                ) : (
                  <>
                    <p className="continue-meta">{t("dashboard.noEpisodesSynced")}</p>
                    <Link href={`/anime/${item.animeId}`} className="continue-mark continue-mark--ghost">
                      {t("dashboard.openAnime")}
                    </Link>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
