"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, Bookmark, BookmarkCheck, LoaderCircle } from "lucide-react";
import type { EditorialListCardData } from "@/lib/editorial-lists";
import { useSavedLists } from "@/components/saved-list-button";
import { useLocale } from "@/components/locale-provider";

/**
 * Grade de listas editoriais com progresso do perfil ativo.
 * Salvas primeiro; filtro Todas/Salvas como no RaulFlix, sem
 * compartilhamento. Textos centralizados para a frente C (i18n).
 */


export function EditorialListsGrid({
  cards,
  profileId,
}: {
  cards: EditorialListCardData[];
  profileId: string;
}) {
  const { t } = useLocale();
  const { savedSlugs, loadError, pendingSlug, toggle } = useSavedLists(profileId);
  const [filter, setFilter] = useState<"all" | "saved">("all");

  const ordered = useMemo(() => {
    const saved = new Set(savedSlugs ?? []);
    const sorted = [...cards].sort((a, b) => {
      const aSaved = saved.has(a.slug) ? 0 : 1;
      const bSaved = saved.has(b.slug) ? 0 : 1;
      return aSaved - bSaved;
    });
    return filter === "saved"
      ? sorted.filter((card) => saved.has(card.slug))
      : sorted;
  }, [cards, savedSlugs, filter]);

  return (
    <div>
      <nav
        className="library-tabs"
        aria-label={t("lists.filter")}
        style={{ marginTop: 24 }}
      >
        {(
          [
            { key: "all", label: t("common.allF") },
            {
              key: "saved",
              label: `${t("lists.savedOnly")}${savedSlugs ? ` (${savedSlugs.length})` : ""}`,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            aria-pressed={filter === tab.key}
            onClick={() => setFilter(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {loadError ? (
        <p className="catalog-state" role="note" style={{ marginTop: 18, textAlign: "left" }}>
          {t("lists.loadError")}
        </p>
      ) : null}

      {filter === "saved" && savedSlugs !== null && ordered.length === 0 ? (
        <div className="workspace-empty">
          <p>{t("lists.noSaved")}</p>
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
            gap: 16,
            marginTop: 22,
          }}
        >
          {ordered.map((card) => {
            const isSaved = savedSlugs?.includes(card.slug) ?? false;
            const isPending = pendingSlug === card.slug || savedSlugs === null;
            const { progress } = card;
            const percent =
              progress.total > 0
                ? Math.round((progress.completed / progress.total) * 100)
                : 0;
            return (
              <article
                key={card.slug}
                style={{
                  display: "grid",
                  gap: 12,
                  padding: 16,
                  border: "1px solid var(--line)",
                  borderRadius: 12,
                  background: "rgba(255,255,255,.025)",
                }}
              >
                <Link
                  href={`/lists/${card.slug}`}
                  aria-label={`${t("lists.open")}: ${card.title}`}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(4, 1fr)",
                    gap: 6,
                  }}
                >
                  {[0, 1, 2, 3].map((slot) => {
                    const cover = card.coverUrls[slot];
                    return (
                      <span
                        key={slot}
                        style={{
                          position: "relative",
                          display: "grid",
                          placeItems: "center",
                          aspectRatio: "2 / 3",
                          overflow: "hidden",
                          borderRadius: 7,
                          border: "1px solid var(--line)",
                          background: "var(--bg-soft)",
                          color: "var(--ink-dim)",
                          fontSize: 9,
                          textAlign: "center",
                        }}
                      >
                        {cover ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={cover}
                            alt=""
                            loading="lazy"
                            style={{
                              position: "absolute",
                              inset: 0,
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                            }}
                          />
                        ) : (
                          t("common.noCover")
                        )}
                      </span>
                    );
                  })}
                </Link>

                <div style={{ display: "grid", gap: 6 }}>
                  <h2 style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.3 }}>
                    <Link href={`/lists/${card.slug}`}>{card.title}</Link>
                    {isSaved ? (
                      <span
                        style={{
                          marginLeft: 8,
                          padding: "2px 7px",
                          borderRadius: 999,
                          border: "1px solid rgba(232,69,47,.45)",
                          background: "rgba(232,69,47,.12)",
                          color: "var(--brand-ink)",
                          fontSize: 10,
                          fontWeight: 600,
                          verticalAlign: "middle",
                        }}
                      >
                        {t("lists.savedBadge")}
                      </span>
                    ) : null}
                  </h2>
                  <p style={{ color: "var(--ink-muted)", fontSize: 12, lineHeight: 1.55 }}>
                    {card.description}
                  </p>
                </div>

                <div style={{ display: "grid", gap: 7 }}>
                  <div
                    role="progressbar"
                    aria-valuenow={percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={t("lists.completedOf", { completed: progress.completed, total: progress.total })}
                    style={{
                      height: 7,
                      overflow: "hidden",
                      borderRadius: 999,
                      background: "rgba(255,255,255,.09)",
                    }}
                  >
                    <div
                      style={{
                        width: "100%",
                        transform: `scaleX(${percent / 100})`,
                        transformOrigin: "left",
                        height: "100%",
                        borderRadius: 999,
                        background: "var(--brand)",
                      }}
                    />
                  </div>
                  <p style={{ color: "var(--ink-muted)", fontSize: 11, lineHeight: 1.6 }}>
                    {t("lists.completedOf", { completed: progress.completed, total: progress.total })} ·{" "}
                    {t("lists.watching", { count: progress.watching })} ·{" "}
                    {t("lists.inLibrary", { count: progress.inLibrary })}
                    {progress.unresolved > 0 ? (
                      <> · {t(progress.unresolved === 1 ? "lists.unresolvedOne" : "lists.unresolved", { count: progress.unresolved })}</>
                    ) : null}
                  </p>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    marginTop: "auto",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => void toggle(card.slug)}
                    disabled={isPending}
                    aria-pressed={isSaved}
                    aria-label={isSaved ? t("lists.removeSaved") : `${t("lists.save")}: ${card.title}`}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                      minHeight: 36,
                      padding: "0 12px",
                      borderRadius: 8,
                      border: `1px solid ${isSaved ? "rgba(232,69,47,.45)" : "var(--line-strong)"}`,
                      background: isSaved ? "rgba(232,69,47,.12)" : "transparent",
                      color: isSaved ? "var(--brand-ink)" : "var(--ink-muted)",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: isPending ? "wait" : "pointer",
                      opacity: isPending ? 0.65 : 1,
                    }}
                  >
                    {isPending ? (
                      <LoaderCircle className="spin" size={15} aria-hidden />
                    ) : isSaved ? (
                      <BookmarkCheck size={15} aria-hidden />
                    ) : (
                      <Bookmark size={15} aria-hidden />
                    )}
                    {isSaved ? t("lists.savedBadge") : t("lists.save")}
                  </button>
                  <Link
                    href={`/lists/${card.slug}`}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      color: "var(--brand-ink)",
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    {t("lists.open")} <ArrowRight size={14} aria-hidden />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
