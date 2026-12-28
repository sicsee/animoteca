"use client";

import { Star, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocale } from "@/components/locale-provider";
import { formatRating } from "@/lib/i18n";
import { ratingToStars, starsToRating } from "@/lib/favorites";

type Props = {
  /** Nota armazenada na escala existente 0–10 (null = sem nota). */
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
  className?: string;
  size?: "sm" | "md" | "lg";
};

/**
 * Nota em 5 estrelas (base aprovada 2026-12-27), sem quebrar os dados:
 * a nota continua guardada em 0–10 e a exibição é nota/2, com meia
 * estrela (nota ímpar). Toque na metade esquerda da estrela = meia,
 * na direita = inteira; tocar de novo no mesmo valor limpa a nota.
 */
export function RatingStars({ value, onChange, disabled, className, size = "md" }: Props) {
  const { locale, t } = useLocale();
  const stars = ratingToStars(value);
  const starSize = size === "lg" ? 30 : size === "sm" ? 18 : 24;

  function pick(starIndex: number, half: boolean) {
    const next = starsToRating(starIndex + (half ? 0.5 : 1));
    onChange(next === value ? null : next);
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-semibold tabular-nums text-[var(--ink)]">
            {value !== null && value > 0 ? formatRating(locale, stars) : "—"}
          </span>
          <span className="text-sm text-[var(--ink-dim)]">
            / 5{value !== null && value > 0 ? ` · ${formatRating(locale, value)}/10` : ""}
          </span>
        </div>
        {value !== null && value > 0 && !disabled ? (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 py-1 text-xs text-[var(--ink-dim)] transition hover:bg-white/[0.06] hover:text-[var(--ink)] active:scale-95"
            aria-label={t("common.clearRating")}
            title={t("common.clearRating")}
          >
            <X className="h-3.5 w-3.5" />
            <span>{t("common.clear")}</span>
          </button>
        ) : null}
      </div>

      <div className="flex items-center gap-1" role="radiogroup" aria-label={t("common.rating")}>
        {[0, 1, 2, 3, 4].map((index) => {
          const fill = Math.min(1, Math.max(0, stars - index));
          return (
            <span key={index} className="relative inline-flex h-11 w-11">
              <Star size={starSize} aria-hidden className="absolute inset-0 m-auto text-[var(--ink-dim)]/50" />
              {fill > 0 && (
                <span aria-hidden className="absolute inset-0 m-auto overflow-hidden" style={{ width: starSize * fill, height: starSize }}>
                  <Star size={starSize} className="fill-[#ffc53d] text-[#ffc53d]" />
                </span>
              )}
              <button
                type="button" disabled={disabled} role="radio"
                aria-checked={stars === index + 0.5}
                aria-label={t("stars.ratingOf", { n: formatRating(locale, index + 0.5) })}
                title={`${formatRating(locale, index + 0.5)}/5`}
                onClick={() => pick(index, true)}
                className="absolute inset-y-0 left-0 w-1/2 rounded-l-xl transition-transform duration-150 hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--link)] disabled:cursor-not-allowed disabled:opacity-60"
              />
              <button
                type="button" disabled={disabled} role="radio"
                aria-checked={stars === index + 1}
                aria-label={t("stars.ratingOf", { n: formatRating(locale, index + 1) })}
                title={`${index + 1}/5`}
                onClick={() => pick(index, false)}
                className="absolute inset-y-0 right-0 w-1/2 rounded-r-xl transition-transform duration-150 hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--link)] disabled:cursor-not-allowed disabled:opacity-60"
              />
            </span>
          );
        })}
      </div>
    </div>
  );
}
