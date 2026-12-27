"use client";

import { Star, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocale } from "@/components/locale-provider";
import { formatRating } from "@/lib/i18n";

type Props = {
  value: number | null;
  onChange: (value: number | null) => void;
  max?: number;
  disabled?: boolean;
  className?: string;
  size?: "sm" | "md" | "lg";
};

export function RatingStars({ value, onChange, max = 10, disabled, className, size = "md" }: Props) {
  const { locale, t } = useLocale();
  const current = value ?? 0;
  const starSize = size === "lg" ? "h-5 w-5 sm:h-6 sm:w-6" : size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4 sm:h-5 sm:w-5";
  const hit = size === "lg" ? "h-11 w-11" : "h-10 w-10 sm:h-11 sm:w-11";

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-semibold tabular-nums text-[var(--ink)]">
            {current > 0 ? formatRating(locale, current) : "—"}
          </span>
          <span className="text-sm text-[var(--ink-dim)]">/ {max}</span>
        </div>
        {current > 0 && !disabled ? (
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

      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5" role="radiogroup" aria-label={t("common.rating")}>
        {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
          const filled = n <= current;
          const active = n === current;
          return (
            <button
              key={n}
              type="button"
              disabled={disabled}
              role="radio"
              aria-checked={active}
              onClick={() => onChange(n === current ? null : n)}
              className={cn(
                "inline-flex items-center justify-center rounded-xl transition-[background-color,color,transform] duration-150",
                hit,
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--link)]",
                "disabled:cursor-not-allowed disabled:opacity-60",
                active ? "bg-[var(--brand-soft)] ring-1 ring-[var(--brand)] scale-[1.04]" : "hover:bg-white/[0.05] hover:scale-105 active:scale-95",
                filled ? "text-[var(--brand-ink)]" : "text-[var(--ink-dim)]/50 hover:text-[var(--ink-muted)]",
              )}
              aria-label={t("common.ratingOf", { n, max })}
              title={`${n}/${max}`}
            >
              <Star className={cn(starSize, "transition-transform duration-150", filled ? "fill-current scale-110" : "")} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
