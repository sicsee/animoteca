"use client";

import { useCallback, useEffect, useState } from "react";
import { Bookmark, BookmarkCheck, LoaderCircle } from "lucide-react";
import { useToast } from "@/components/toast-provider";
import { useLocale } from "@/components/locale-provider";

/**
 * Listas salvas do perfil (Fase 4, frente B) contra o contrato da
 * frente A:
 *   GET    /api/lists/saved?profileId=  -> { savedSlugs: string[] }
 *   POST   /api/lists/saved             { profileId, listSlug }
 *   DELETE /api/lists/saved             { profileId, listSlug }
 * Sem compartilhamento: salvar é só um atalho pessoal do perfil.
 */


export function useSavedLists(profileId: string) {
  const toast = useToast();
  const { t } = useLocale();
  const [savedSlugs, setSavedSlugs] = useState<string[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [pendingSlug, setPendingSlug] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(
          `/api/lists/saved?profileId=${encodeURIComponent(profileId)}`,
          { cache: "no-store" },
        );
        const data = await response.json().catch(() => null);
        if (!response.ok || !Array.isArray(data?.savedSlugs)) {
          throw new Error("saved lists load failed");
        }
        if (!cancelled) {
          setSavedSlugs(
            data.savedSlugs.filter(
              (slug: unknown): slug is string => typeof slug === "string",
            ),
          );
        }
      } catch {
        if (!cancelled) {
          setSavedSlugs([]);
          setLoadError(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profileId]);

  const toggle = useCallback(
    async (listSlug: string) => {
      const isSaved = savedSlugs?.includes(listSlug) ?? false;
      setPendingSlug(listSlug);
      try {
        const response = await fetch("/api/lists/saved", {
          method: isSaved ? "DELETE" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profileId, listSlug }),
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) throw new Error("saved lists toggle failed");
        // A API devolve savedSlugs já atualizado; usa ele como verdade.
        if (Array.isArray(data?.savedSlugs)) {
          setSavedSlugs(
            data.savedSlugs.filter(
              (slug: unknown): slug is string => typeof slug === "string",
            ),
          );
        } else {
          setSavedSlugs((current) => {
            const slugs = current ?? [];
            return isSaved
              ? slugs.filter((slug) => slug !== listSlug)
              : [...slugs, listSlug];
          });
        }
        setLoadError(false);
        toast.success(isSaved ? t("lists.removedToast") : t("lists.savedToast"));
      } catch {
        toast.error(isSaved ? t("lists.removeError") : t("lists.saveError"));
      } finally {
        setPendingSlug(null);
      }
    },
    [profileId, savedSlugs, toast, t],
  );

  return { savedSlugs, loadError, pendingSlug, toggle };
}

export function SavedListButton({
  profileId,
  listSlug,
  variant = "detail",
}: {
  profileId: string;
  listSlug: string;
  variant?: "card" | "detail";
}) {
  const { t } = useLocale();
  const { savedSlugs, pendingSlug, toggle } = useSavedLists(profileId);
  const isSaved = savedSlugs?.includes(listSlug) ?? false;
  const isPending = pendingSlug === listSlug || savedSlugs === null;

  return (
    <button
      type="button"
      onClick={() => void toggle(listSlug)}
      disabled={isPending}
      aria-pressed={isSaved}
      aria-label={isSaved ? t("lists.removeSaved") : t("lists.saveList")}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 7,
        minHeight: variant === "detail" ? 42 : 36,
        padding: variant === "detail" ? "0 16px" : "0 12px",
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
        <LoaderCircle className="spin" size={16} aria-hidden />
      ) : isSaved ? (
        <BookmarkCheck size={16} aria-hidden />
      ) : (
        <Bookmark size={16} aria-hidden />
      )}
      {isSaved ? t("lists.savedBadge") : t("lists.saveList")}
    </button>
  );
}
