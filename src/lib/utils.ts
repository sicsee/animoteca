import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

function normalizeLocale(locale: string | undefined): "pt-BR" | "en" {
  return locale === "en" ? "en" : "pt-BR";
}

export function formatDate(date: Date | string | null | undefined, locale: "pt-BR" | "pt" | "en" = "pt-BR") {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat(normalizeLocale(locale), { day: "2-digit", month: "short", year: "numeric" }).format(d);
}

export function formatDateShort(date: Date | string | null | undefined, locale: "pt-BR" | "pt" | "en" = "pt-BR") {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat(normalizeLocale(locale), { day: "2-digit", month: "short" }).format(d);
}

export function formatRuntime(minutes: number | null | undefined, locale: "pt-BR" | "pt" | "en" = "pt-BR") {
  if (!minutes || minutes <= 0) return "-";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (locale === "en") {
    if (h <= 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}m`;
  }
  if (h <= 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}min`;
}

export function parseRatingInput(raw: string): number | null {
  const v = raw.trim().replace(",", ".");
  if (!v) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 10) return null;
  return Math.round(n * 10) / 10;
}

export function clamp(n: number, min: number, max: number) { return Math.min(max, Math.max(min, n)); }

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

export function slugify(input: string) {
  return input.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

export function safeDecodeURIComponent(value: string) {
  try { return decodeURIComponent(value); } catch { return value; }
}

export function formatNumber(n: number, locale: "pt-BR" | "en" = "pt-BR") { return new Intl.NumberFormat(locale).format(n); }
export function ratingToStars(rating: number | null | undefined) { return rating === null || rating === undefined ? 0 : clamp(rating / 2, 0, 5); }

export function displayRating(value: unknown) {
  if (value === null || value === undefined) return "";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isNaN(n) && Number.isFinite(n)) return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, "");
  return String(value);
}

export function formatRating(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return "—";
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, "");
}

export function formatAvgRating(value: unknown): string {
  const n = ratingToNumber(value);
  return n === null ? "—" : n.toFixed(1).replace(/\.0$/, "");
}

export function ratingToNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = String(value).trim().replace(",", ".");
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function clampRating(value: unknown): number | null {
  const n = ratingToNumber(value);
  return n === null ? null : Math.round(Math.min(10, Math.max(0, n)) * 10) / 10;
}

export function getInitials(name: string) { return initials(name); }

export function getAvatarGradient(seed: string) {
  const palettes = ["from-[#1f2440] to-[#39406a]", "from-[#3040a0] to-[#5060b0]", "from-[#8f0f0a] to-[#c8100a]", "from-[#161a2e] to-[#3040a0]"];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return palettes[hash % palettes.length];
}

export function ratingColor(value: unknown): string {
  if (value === null || value === undefined || value === "") return "text-white/30";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return "text-white/30";
  if (n >= 8) return "text-[var(--ink)]";
  if (n >= 6) return "text-[var(--ink-muted)]";
  if (n >= 4) return "text-[var(--ink-dim)]";
  return "text-[var(--brand-ink)]";
}

export function ratingRingColor(value: unknown): string {
  if (value === null || value === undefined || value === "") return "ring-white/10";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return "ring-white/10";
  if (n >= 8) return "ring-[var(--line-strong)]";
  if (n >= 6) return "ring-[var(--line)]";
  if (n >= 4) return "ring-[var(--line)]";
  return "ring-[var(--brand)]/40";
}

export function ratingTone(value: unknown): "great" | "good" | "ok" | "bad" | "none" {
  if (value === null || value === undefined || value === "") return "none";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return "none";
  if (n >= 8) return "great";
  if (n >= 6.5) return "good";
  if (n >= 5) return "ok";
  return "bad";
}

export function ratingRing(value: unknown): string {
  switch (ratingTone(value)) {
    case "great": return "ring-[var(--line-strong)] bg-white/[0.04]";
    case "good": return "ring-[var(--line)] bg-white/[0.03]";
    case "ok": return "ring-[var(--line)] bg-white/[0.02]";
    case "bad": return "ring-[var(--brand)]/35 bg-[var(--brand-soft)]";
    default: return "ring-white/10 bg-white/[0.03]";
  }
}

export function profileAccent(slug: string) { return slug === "ester" ? "#e8452f" : "#93a5f5"; }
export function profileAccentSoft(slug: string) { return slug === "ester" ? "rgba(232,69,47,0.14)" : "rgba(147,165,245,0.14)"; }
