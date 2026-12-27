"use client";

import { useEffect, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookmarkPlus, LoaderCircle } from "lucide-react";
import {
  ANIME_STATUS_ORDER,
  isAnimeListStatus,
  type AnimeListStatusValue,
} from "@/lib/anime-status";
import { useToast } from "@/components/toast-provider";
import { useLocale } from "@/components/locale-provider";
import {
  statusLabel,
  translate,
  type Locale,
  type MessageKey,
  type Translator,
} from "@/lib/i18n";
import { playUiSound } from "@/lib/ui-sounds";

export type AnimePreviewProfile = {
  id: string;
  name: string;
  color: string;
  avatarUrl: string | null;
};

/** Como os perfis da conta chegaram do servidor (ver páginas de prévia). */
export type AnimePreviewProfilesState =
  | "ok"
  | "unauthenticated"
  | "empty"
  | "error";

type BaseProps = {
  profiles: AnimePreviewProfile[];
  activeProfileId: string | null;
  profilesState: AnimePreviewProfilesState;
};

type AnimePreviewActionsProps = BaseProps &
  (
    | { anilistId: number; tmdbId?: never; kind?: never }
    | { anilistId?: never; tmdbId: number; kind: "SERIES" | "MOVIE" }
  );

const REVIEW_MAX_LENGTH = 2000;

const panelStyle: CSSProperties = {
  display: "grid",
  gap: 12,
  width: "min(720px, 100%)",
  marginTop: 22,
  padding: 16,
  border: "1px solid var(--line-strong)",
  borderRadius: 10,
  background: "rgba(10, 12, 18, 0.72)",
  backdropFilter: "blur(6px)",
};

const labelStyle: CSSProperties = {
  display: "grid",
  gap: 6,
  color: "var(--ink-muted)",
  fontSize: 11,
};

const inputStyle: CSSProperties = {
  width: "100%",
  minHeight: 42,
  padding: "9px 11px",
  border: "1px solid var(--line-strong)",
  borderRadius: 7,
  background: "var(--bg-elev)",
  color: "var(--ink)",
  font: "inherit",
  fontSize: 12,
  colorScheme: "dark",
};

const twoColumnsStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
  gap: 10,
};

const hintStyle: CSSProperties = {
  color: "var(--ink-dim)",
  fontSize: 11,
  lineHeight: 1.6,
};

/** Valor de <input type="date"> -> ISO ao meio-dia local (dia não vira no fuso). */
function fromDateInputValue(value: string) {
  if (!value) return undefined;
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** Nota digitada ("8,5" ou "8.5") -> número válido ou mensagem de erro. */
function parseRatingInput(t: Translator, value: string): number | undefined | string {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const rating = Number(trimmed.replace(",", "."));
  if (
    !Number.isFinite(rating) ||
    rating < 0 ||
    rating > 10 ||
    Math.abs(rating * 10 - Math.round(rating * 10)) > 1e-9
  ) {
    return t("error.invalidRatingExample");
  }
  return Math.round(rating * 10) / 10;
}

function joinNames(names: string[], locale: Locale) {
  if (names.length <= 1) return names[0] ?? "";
  const conjunction = locale === "en" ? "and" : "e";
  return `${names.slice(0, -1).join(", ")} ${conjunction} ${names[names.length - 1]}`;
}

const API_ERROR_KEYS: Record<string, MessageKey> = {
  UNAUTHENTICATED: "error.sessionExpiredAdd",
  PROFILE_NOT_FOUND: "error.profilesNotFound",
  INVALID_INPUT: "error.invalidInputAdd",
  INVALID_STATUS: "error.invalidStatus",
  INVALID_RATING: "error.invalidRating",
  INVALID_DATE: "error.invalidDate",
  INVALID_DATE_RANGE: "error.invalidDateRange",
  ANIME_SAVE_FAILED: "preview.addError",
};

function apiErrorMessage(data: unknown, locale: Locale) {
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (typeof record.message === "string" && record.message) {
      return record.message;
    }
    if (typeof record.error === "string") {
      if (record.error === "INVALID_REVIEW") {
        return translate(locale, "error.invalidReview", { max: REVIEW_MAX_LENGTH });
      }
      const key = API_ERROR_KEYS[record.error];
      if (key) return translate(locale, key);
    }
  }
  return translate(locale, "preview.addError");
}

type RegistrationOutcome = "created" | "updated" | "preserved";

function outcomeNames(
  body: unknown,
  profiles: AnimePreviewProfile[],
  outcome: RegistrationOutcome,
) {
  if (!body || typeof body !== "object") return [];
  const entries = (body as { entries?: unknown }).entries;
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    if (record.outcome !== outcome || typeof record.profileId !== "string") {
      return [];
    }
    const profile = profiles.find((candidate) => candidate.id === record.profileId);
    return profile ? [profile.name] : [];
  });
}

export function AnimePreviewActions(props: AnimePreviewActionsProps) {
  const { profiles, activeProfileId, profilesState } = props;
  const router = useRouter();
  const toast = useToast();
  const { locale, t } = useLocale();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<AnimeListStatusValue>("WATCHLIST");
  const [statusTouched, setStatusTouched] = useState(false);
  const [selectedProfileIds, setSelectedProfileIds] = useState<string[]>(() => {
    const initial =
      profiles.find((profile) => profile.id === activeProfileId) ?? profiles[0];
    return initial ? [initial.id] : [];
  });
  const [ratingInput, setRatingInput] = useState("");
  const [review, setReview] = useState("");
  const [isFavorite, setIsFavorite] = useState(false);
  const [startedAt, setStartedAt] = useState("");
  const [completedAt, setCompletedAt] = useState("");

  // Status padrão ao adicionar (configurações do perfil ativo),
  // aplicado só enquanto a pessoa não mexer no seletor.
  useEffect(() => {
    const profileId = activeProfileId ?? localStorage.getItem("anime-plays-profile");
    if (!profileId || statusTouched) return;
    let cancelled = false;
    void fetch(`/api/settings?profileId=${encodeURIComponent(profileId)}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled && data && isAnimeListStatus(data.defaultAddStatus)) {
          setStatus(data.defaultAddStatus);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sem cookie de perfil ativo, o perfil escolhido na tela de perfis fica
  // no localStorage; ele vira o pré-selecionado quando pertence à conta.
  useEffect(() => {
    if (activeProfileId) return;
    const stored = localStorage.getItem("anime-plays-profile");
    if (stored && profiles.some((profile) => profile.id === stored)) {
      setSelectedProfileIds([stored]);
    }
    // Só na montagem: depois disso quem manda é a seleção da pessoa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (profilesState !== "ok" || profiles.length === 0) {
    const degraded =
      profilesState === "unauthenticated"
        ? {
            message: t("preview.signInMessage"),
            href: "/auth/sign-in",
            action: t("preview.signIn"),
          }
        : profilesState === "error"
          ? {
              message: t("preview.loadError"),
              href: "/profiles",
              action: t("preview.viewProfiles"),
            }
          : {
              message: t("preview.noProfiles"),
              href: "/profiles",
              action: t("preview.createOrChoose"),
            };
    return (
      <div style={panelStyle}>
        <p style={{ ...hintStyle, fontSize: 12 }} role="status">
          {degraded.message}
        </p>
        <Link
          href={degraded.href}
          className="anime-preview-add"
          style={{ marginTop: 0, justifySelf: "start", textDecoration: "none" }}
        >
          <BookmarkPlus size={17} /> {degraded.action}
        </Link>
      </div>
    );
  }

  function toggleProfile(profileId: string, checked: boolean) {
    setSelectedProfileIds((current) =>
      checked
        ? Array.from(new Set([...current, profileId]))
        : current.filter((id) => id !== profileId),
    );
  }

  function fail(message: string) {
    setError(message);
    toast.error(message);
  }

  async function add() {
    if (selectedProfileIds.length === 0) {
      fail(t("preview.selectProfile"));
      return;
    }
    const rating = parseRatingInput(t, ratingInput);
    if (typeof rating === "string") {
      fail(rating);
      return;
    }
    if (startedAt && completedAt && completedAt < startedAt) {
      fail(t("error.invalidDateRange"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // Campos opcionais vazios são omitidos: "não informado" nunca apaga
      // nota/review/favorito/datas de quem já tinha o anime. Favorito só
      // vai quando marcado, pelo mesmo motivo.
      const registration = {
        ...(rating !== undefined ? { rating } : {}),
        ...(review.trim() ? { review: review.trim() } : {}),
        ...(isFavorite ? { isFavorite: true } : {}),
        ...(startedAt ? { startedAt: fromDateInputValue(startedAt) } : {}),
        ...(completedAt ? { completedAt: fromDateInputValue(completedAt) } : {}),
      };
      const payload =
        props.anilistId !== undefined
          ? {
              anilistId: props.anilistId,
              profileIds: selectedProfileIds,
              status,
              ...registration,
            }
          : {
              tmdbId: props.tmdbId,
              kind: props.kind,
              profileIds: selectedProfileIds,
              status,
              ...registration,
            };
      const response = await fetch("/api/anime", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(apiErrorMessage(body, locale));

      const created = outcomeNames(body, profiles, "created");
      const updated = outcomeNames(body, profiles, "updated");
      const preserved = outcomeNames(body, profiles, "preserved");
      const parts: string[] = [];
      if (created.length > 0) {
        parts.push(
          t("preview.addedAsFor", { status: statusLabel(locale, status), names: joinNames(created, locale) }),
        );
      }
      if (updated.length > 0) {
        parts.push(
          t("preview.updatedFor", { names: joinNames(updated, locale) }),
        );
      }
      if (preserved.length > 0) {
        parts.push(
          t("preview.alreadyFor", { names: joinNames(preserved, locale) }),
        );
      }
      const message =
        parts.join(" ") ||
        (body?.alreadyInLibrary
          ? t("preview.already")
          : t("preview.addedAs", { status: statusLabel(locale, status) }));
      if (created.length > 0) {
        playUiSound(status === "COMPLETED" ? "complete" : isFavorite ? "favorite" : "add");
      }
      if (created.length > 0 || updated.length > 0) toast.success(message);
      else toast.info(message);
      if (body?.anime?.id) router.push(`/anime/${body.anime.id}`);
      else router.refresh();
    } catch (caught) {
      fail(
        caught instanceof Error && caught.message
          ? caught.message
          : t("preview.addError"),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      style={panelStyle}
      onSubmit={(event) => {
        event.preventDefault();
        void add();
      }}
    >
      <fieldset style={{ border: 0, margin: 0, padding: 0, display: "grid", gap: 8 }}>
        <legend style={{ ...labelStyle, marginBottom: 8 }}>
          {t("preview.registerFor")}
        </legend>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {profiles.map((profile) => {
            const checked = selectedProfileIds.includes(profile.id);
            return (
              <label
                key={profile.id}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  minHeight: 40,
                  padding: "6px 11px 6px 7px",
                  border: `1px solid ${checked ? "rgba(232,69,47,.55)" : "var(--line-strong)"}`,
                  borderRadius: 999,
                  background: checked ? "rgba(232,69,47,.12)" : "rgba(255,255,255,.03)",
                  color: "var(--ink)",
                  fontSize: 12,
                  cursor: saving ? "default" : "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={saving}
                  onChange={(event) => toggleProfile(profile.id, event.target.checked)}
                  aria-label={t("preview.registerForName", { name: profile.name })}
                />
                <span
                  aria-hidden="true"
                  style={{
                    display: "grid",
                    placeItems: "center",
                    width: 26,
                    height: 26,
                    borderRadius: "50%",
                    background: profile.color,
                    color: "#fff",
                    fontSize: 11,
                    overflow: "hidden",
                  }}
                >
                  {profile.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={profile.avatarUrl}
                      alt=""
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  ) : (
                    profile.name.slice(0, 1).toUpperCase()
                  )}
                </span>
                {profile.name}
                {profile.id === activeProfileId ? (
                  <small style={{ color: "var(--ink-dim)" }}>{t("common.activeProfile")}</small>
                ) : null}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div style={twoColumnsStyle}>
        <label style={labelStyle}>
          {t("editor.status")}
          <select
            value={status}
            onChange={(event) =>
              { setStatusTouched(true); setStatus(event.target.value as AnimeListStatusValue); }
            }
            disabled={saving}
            style={inputStyle}
            aria-label={t("preview.statusOnAdd")}
          >
            {ANIME_STATUS_ORDER.map((value) => (
              <option key={value} value={value}>
                {statusLabel(locale, value)}
              </option>
            ))}
          </select>
        </label>
        <label style={labelStyle}>
          {t("preview.ratingOptional")}
          <input
            value={ratingInput}
            onChange={(event) => setRatingInput(event.target.value)}
            disabled={saving}
            style={inputStyle}
            inputMode="decimal"
            placeholder={t("editor.ratingPlaceholder")}
            aria-label={t("preview.ratingOptionalLabel")}
          />
        </label>
      </div>

      <div style={twoColumnsStyle}>
        <label style={labelStyle}>
          {t("preview.startDateOptional")}
          <input
            type="date"
            value={startedAt}
            onChange={(event) => setStartedAt(event.target.value)}
            disabled={saving}
            style={inputStyle}
          />
        </label>
        <label style={labelStyle}>
          {t("preview.completionDateOptional")}
          <input
            type="date"
            value={completedAt}
            onChange={(event) => setCompletedAt(event.target.value)}
            disabled={saving}
            style={inputStyle}
          />
        </label>
      </div>

      <label style={labelStyle}>
        {t("preview.reviewOptional")}
        <textarea
          value={review}
          onChange={(event) => setReview(event.target.value)}
          disabled={saving}
          style={{ ...inputStyle, resize: "vertical" }}
          maxLength={REVIEW_MAX_LENGTH}
          rows={3}
          placeholder={t("preview.reviewPlaceholder")}
        />
        <small style={hintStyle}>
          {t("preview.reviewHint", { count: review.length, max: REVIEW_MAX_LENGTH })}
        </small>
      </label>

      <label
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          color: "var(--ink-muted)",
          fontSize: 12,
          cursor: saving ? "default" : "pointer",
        }}
      >
        <input
          type="checkbox"
          checked={isFavorite}
          onChange={(event) => setIsFavorite(event.target.checked)}
          disabled={saving}
        />
        {t("preview.markFavorite")}
      </label>

      <p style={hintStyle}>
        {t("preview.preserveHint")}
      </p>
      {error ? (
        <p role="alert" style={{ color: "var(--brand-ink)", fontSize: 12, lineHeight: 1.6 }}>
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        className="anime-preview-add"
        style={{ marginTop: 0, justifySelf: "start" }}
        disabled={saving}
      >
        {saving ? (
          <LoaderCircle className="spin" size={17} />
        ) : (
          <BookmarkPlus size={17} />
        )}
        {saving
          ? t("preview.adding")
          : selectedProfileIds.length > 1
            ? t("preview.addForProfiles", { count: selectedProfileIds.length })
            : t("common.add")}
      </button>
    </form>
  );
}
