"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Heart } from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import { useToast } from "@/components/toast-provider";

/**
 * Botões flutuantes da ficha (base 2026-12-27): voltar e favoritar
 * sobre o banner. Favoritar respeita o limite de 3 — o servidor
 * responde 409 e a mensagem dele aparece no toast.
 */
export function DetailFloatingActions({
  animeId,
  profileId,
  initialFavorite,
}: {
  /** Null na prévia ainda fora da lista: só o voltar aparece. */
  animeId: string | null;
  profileId: string | null;
  initialFavorite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const { t } = useLocale();
  const [favorite, setFavorite] = useState(initialFavorite);
  const [saving, setSaving] = useState(false);

  async function toggleFavorite() {
    const activeId = profileId ?? localStorage.getItem("anime-plays-profile");
    if (!animeId || !activeId || saving) return;
    const next = !favorite;
    setSaving(true);
    try {
      const response = await fetch(`/api/anime/${animeId}/entries`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: activeId, isFavorite: next }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          typeof data?.message === "string" ? data.message : t("favEditor.saveError"),
        );
      }
      setFavorite(next);
      toast.success(t(next ? "detail.favoriteAdded" : "detail.favoriteRemoved"));
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("favEditor.saveError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="detail-float detail-float--back"
        aria-label={t("detail.back")}
        onClick={() => router.back()}
      >
        <ArrowLeft size={20} aria-hidden />
      </button>
      {animeId ? (
        <button
          type="button"
          className={`detail-float detail-float--fav${favorite ? " is-on" : ""}`}
        aria-label={t(favorite ? "detail.favoriteRemove" : "detail.favoriteAdd")}
        aria-pressed={favorite}
        disabled={saving}
        onClick={() => void toggleFavorite()}
      >
          <Heart size={20} aria-hidden fill={favorite ? "currentColor" : "none"} />
        </button>
      ) : null}
    </>
  );
}
