"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle, X } from "lucide-react";
import { RatingStars } from "@/components/rating-stars";
import { useLocale } from "@/components/locale-provider";
import {
  ANIME_STATUS_ORDER,
  type AnimeListStatusValue,
} from "@/lib/anime-status";
import { statusLabel } from "@/lib/i18n";
import { playUiSound } from "@/lib/ui-sounds";

/**
 * Chips de status do tracker (2026-12-27):
 * Já assisti / Assistindo / Quero assistir / Pausado / Dropado, nessa ordem,
 * com o ativo em vermelho do sol. Usado na folha, na ficha e nas prévias.
 */
export function StatusChips({
  value,
  onChange,
  disabled,
  label,
}: {
  value: AnimeListStatusValue;
  onChange: (status: AnimeListStatusValue) => void;
  disabled?: boolean;
  label: string;
}) {
  const { locale } = useLocale();
  return (
    <div className="status-chips" role="group" aria-label={label}>
      {ANIME_STATUS_ORDER.map((status) => (
        <button
          key={status}
          type="button"
          className={`status-chip status-chip--${status.toLowerCase()}${status === value ? " is-on" : ""}`}
          aria-pressed={status === value}
          disabled={disabled}
          onClick={() => onChange(status)}
        >
          {statusLabel(locale, status)}
        </button>
      ))}
    </div>
  );
}

export type StatusSheetItem = {
  title: string;
  posterUrl: string | null;
  /** Linha curta sob o título (gênero · ano etc.). */
  meta?: string | null;
  status: AnimeListStatusValue;
  rating: number | null;
  /** Ficha do anime, quando já existe na biblioteca. */
  detailHref?: string | null;
};

/**
 * Folha inferior da versão A: tocar numa capa abre status + nota e
 * Salvar. Sem episódio/progresso — só status. A nota mantém a escala
 * real do app (0–10); o protótipo mostrava estrelas de exemplo.
 *
 * `onSave` resolve `true` quando salvou (a folha fecha); `false`
 * mantém a folha aberta (o chamador mostra o erro em toast).
 */
export function StatusSheet({
  item,
  onClose,
  onSave,
}: {
  item: StatusSheetItem | null;
  onClose: () => void;
  onSave: (status: AnimeListStatusValue, rating: number | null) => Promise<boolean>;
}) {
  const { t } = useLocale();
  const [status, setStatus] = useState<AnimeListStatusValue>("WATCHLIST");
  const [rating, setRating] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<Element | null>(null);

  // Cada abertura parte do status/nota atuais do item tocado.
  useEffect(() => {
    if (!item) return;
    setStatus(item.status);
    setRating(item.rating);
    setSaving(false);
    returnFocusRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (returnFocusRef.current instanceof HTMLElement) {
        returnFocusRef.current.focus();
      }
    };
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [item, saving, onClose]);

  if (!item) return null;

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      const saved = await onSave(status, rating);
      if (saved) {
        playUiSound(status === "COMPLETED" ? "complete" : "add");
        onClose();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="sheet-scrim" onClick={() => !saving && onClose()} aria-hidden="true" />
      <div
        className="status-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="status-sheet-title"
      >
        <div className="status-sheet-head">
          <span className="status-sheet-cover" aria-hidden="true">
            {item.posterUrl ? (
              <Image src={item.posterUrl} alt="" fill quality={85} sizes="112px" />
            ) : (
              item.title.slice(0, 1)
            )}
          </span>
          <div className="status-sheet-who">
            <h2 id="status-sheet-title">{item.title}</h2>
            <p>{item.meta || t("sheet.question")}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="status-sheet-close"
            aria-label={t("common.close")}
            onClick={onClose}
            disabled={saving}
          >
            <X size={20} aria-hidden />
          </button>
        </div>

        <StatusChips
          value={status}
          onChange={setStatus}
          disabled={saving}
          label={t("editor.status")}
        />

        <div className="status-sheet-rating">
          <span>{t("editor.yourRating")}</span>
          <RatingStars value={rating} onChange={setRating} size="md" disabled={saving} />
        </div>

        <button
          type="button"
          className="status-sheet-save"
          onClick={() => void save()}
          disabled={saving}
          aria-busy={saving}
        >
          {saving ? <LoaderCircle size={18} className="spin" aria-hidden /> : null}
          {saving ? t("common.saving") : t("common.save")}
        </button>

        {item.detailHref ? (
          <Link href={item.detailHref} className="status-sheet-detail" onClick={onClose}>
            {t("dashboard.openAnime")}
          </Link>
        ) : null}
      </div>
    </>
  );
}
