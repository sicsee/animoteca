"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronRight, Star } from "lucide-react";
import { StatusSheet, type StatusSheetItem } from "@/components/status-sheet";
import { useLocale } from "@/components/locale-provider";
import { useToast } from "@/components/toast-provider";
import type { AnimeListStatusValue } from "@/lib/anime-status";
import { formatNumber, formatRating, statusLabel } from "@/lib/i18n";

export type ShelfEntry = {
  animeId: string;
  title: string;
  posterUrl: string | null;
  status: AnimeListStatusValue;
  /** Nota do perfil (0–10), quando existe. */
  rating: number | null;
  /** Nota média do AniList (0–100), só exibição. */
  averageScore: number | null;
  genre: string | null;
  year: number | null;
};

type Counts = Record<AnimeListStatusValue, number>;

const MAIN_SECTIONS: AnimeListStatusValue[] = ["WATCHING", "WATCHLIST", "COMPLETED"];
const QUIET_SECTIONS: AnimeListStatusValue[] = ["PAUSED", "DROPPED"];
const SHOWN_PER_SECTION = 12;

/**
 * Home da versão A "Prateleira por status" (escolha do Nicolas,
 * 2026-12-27): "Minha prateleira" com Assistindo / Quero ver /
 * Concluído em grade de capas; Pausado/Dropado recolhidos, sem
 * poluir. Tocar numa capa abre a folha de status + nota. Sem
 * episódio, progresso ou próximo episódio em lugar nenhum.
 */
export function AnimeDashboard({
  entries: initialEntries,
  counts: initialCounts,
  profileId,
}: {
  entries: ShelfEntry[];
  counts: Counts;
  profileId: string;
}) {
  const { locale, t } = useLocale();
  const toast = useToast();
  const router = useRouter();
  const [entries, setEntries] = useState(initialEntries);
  const [counts, setCounts] = useState(initialCounts);
  const [selected, setSelected] = useState<ShelfEntry | null>(null);

  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);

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
          : t("sheet.saved", {
              title: selected.title,
              status: statusLabel(locale, status),
            }),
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

  function card(entry: ShelfEntry) {
    const score =
      entry.rating !== null
        ? formatRating(locale, entry.rating)
        : entry.averageScore !== null
          ? formatRating(locale, entry.averageScore / 10)
          : null;
    const sub = [entry.genre, entry.year ? String(entry.year) : null]
      .filter(Boolean)
      .join(" · ");
    return (
      <button
        key={entry.animeId}
        type="button"
        className="shelf-card"
        aria-label={t("shelf.openSheet", { title: entry.title })}
        onClick={() => setSelected(entry)}
      >
        <span className="shelf-card-cover">
          {entry.posterUrl ? (
            <Image
              src={entry.posterUrl}
              alt=""
              fill
              sizes="(max-width: 640px) 30vw, 150px"
              unoptimized
            />
          ) : (
            <span aria-hidden="true">{entry.title.slice(0, 1)}</span>
          )}
        </span>
        <b>{entry.title}</b>
        <small>
          {score ? (
            <>
              <Star size={12} aria-hidden className="shelf-star" />{" "}
              <span className="sr-only">
                {entry.rating !== null ? t("common.rating") : "AniList"}:{" "}
              </span>
              {score}
              {sub ? " · " : ""}
            </>
          ) : null}
          {sub}
        </small>
      </button>
    );
  }

  function section(status: AnimeListStatusValue) {
    const items = entries.filter((entry) => entry.status === status);
    const shown = items.slice(0, SHOWN_PER_SECTION);
    return (
      <section key={status} className="shelf-section" aria-label={statusLabel(locale, status)}>
        <div className="shelf-section-head">
          <h2>
            {statusLabel(locale, status)}
            {counts[status] > 0 ? (
              <span className="shelf-section-count">
                {formatNumber(locale, counts[status])}
              </span>
            ) : null}
          </h2>
          {counts[status] > shown.length ? (
            <Link href={`/library?status=${status}`}>
              {t("dashboard.viewAll")} <ChevronRight size={15} aria-hidden />
            </Link>
          ) : null}
        </div>
        {shown.length ? (
          <div className="shelf-row">{shown.map(card)}</div>
        ) : (
          <p className="shelf-empty">{t("dashboard.emptySection")}</p>
        )}
      </section>
    );
  }

  return (
    <div className="shelf-page">
      <h1>{t("shelf.title")}</h1>
      <p className="shelf-lead">{t("shelf.lead")}</p>

      {total === 0 ? (
        <div className="shelf-empty-all">
          <p>{t("shelf.emptyAll")}</p>
          <Link href="/discover" className="status-sheet-save shelf-empty-cta">
            {t("nav.add")}
          </Link>
        </div>
      ) : (
        <>
          {MAIN_SECTIONS.map(section)}
          {QUIET_SECTIONS.filter((status) => counts[status] > 0).map((status) => {
            const items = entries
              .filter((entry) => entry.status === status)
              .slice(0, SHOWN_PER_SECTION);
            return (
              <details key={status} className="shelf-quiet">
                <summary>
                  {statusLabel(locale, status)}
                  <span className="shelf-section-count">
                    {formatNumber(locale, counts[status])}
                  </span>
                  <ChevronRight size={16} aria-hidden className="shelf-quiet-chevron" />
                </summary>
                <div className="shelf-row">{items.map(card)}</div>
                {counts[status] > items.length ? (
                  <Link href={`/library?status=${status}`} className="shelf-quiet-all">
                    {t("dashboard.viewAll")}
                  </Link>
                ) : null}
              </details>
            );
          })}
        </>
      )}

      <StatusSheet item={sheetItem} onClose={() => setSelected(null)} onSave={save} />
    </div>
  );
}
