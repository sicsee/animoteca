"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/toast-provider";
import { RatingStars } from "@/components/rating-stars";
import { AnimeEntryTags } from "@/components/anime-entry-tags";
import {
  ANIME_STATUS_ORDER,
  isAnimeListStatus,
  type AnimeListStatusValue,
} from "@/lib/anime-status";
import { useLocale } from "@/components/locale-provider";
import {
  statusLabel,
  translate,
  type Locale,
  type MessageKey,
  type Translator,
} from "@/lib/i18n";
import { playUiSound } from "@/lib/ui-sounds";

type Entry = {
  profileId: string;
  status: AnimeListStatusValue;
  rating: number | null;
  review: string;
  isFavorite: boolean;
  startedAt?: string | null;
  completedAt?: string | null;
};

type Profile = { id: string; name: string; color: string; avatarUrl: string | null };

const REVIEW_MAX_LENGTH = 2000;

/** ISO do servidor -> valor de <input type="date"> no fuso de São Paulo. */
function toDateInputValue(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(date);
}

/** Valor do input -> ISO (meio-dia local, para o dia não virar no fuso) ou null para limpar. */
function fromDateInputValue(value: string) {
  if (!value) return null;
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Nota digitada ("8,5" ou "8.5") -> número, null (sem nota) ou erro. */
function parseRatingInput(t: Translator, value: string): number | null | string {
  const trimmed = value.trim();
  if (!trimmed) return null;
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

function ratingToInput(rating: number | null, locale: Locale) {
  if (rating === null) return "";
  return locale === "pt" ? String(rating).replace(".", ",") : String(rating);
}

const API_ERROR_KEYS: Record<string, MessageKey> = {
  UNAUTHENTICATED: "error.sessionExpiredSave",
  PROFILE_NOT_FOUND: "error.profileNotFound",
  ANIME_NOT_FOUND: "error.animeNotFound",
  INVALID_INPUT: "error.invalidInput",
  INVALID_STATUS: "error.invalidStatus",
  INVALID_RATING: "error.invalidRating",
  INVALID_DATE: "error.invalidDate",
  INVALID_DATE_RANGE: "error.invalidDateRange",
};

function apiErrorMessage(data: unknown, fallback: string, locale: Locale) {
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (typeof record.message === "string" && record.message) return record.message;
    if (typeof record.error === "string" && record.error) {
      if (record.error === "INVALID_REVIEW") {
        return translate(locale, "error.invalidReview", { max: REVIEW_MAX_LENGTH });
      }
      const key = API_ERROR_KEYS[record.error];
      return key ? translate(locale, key) : fallback;
    }
  }
  return fallback;
}

export function AnimeDetailEditor({
  animeId,
  entries,
}: {
  animeId: string;
  entries: Entry[];
}) {
  const router = useRouter();
  const toast = useToast();
  const { locale, t } = useLocale();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [profileId, setProfileId] = useState("");
  const [status, setStatus] = useState<AnimeListStatusValue>("WATCHLIST");
  const [rating, setRating] = useState<number | null>(null);
  const [ratingInput, setRatingInput] = useState("");
  const [review, setReview] = useState("");
  const [isFavorite, setFavorite] = useState(false);
  const [startedAt, setStartedAt] = useState("");
  const [completedAt, setCompletedAt] = useState("");
  // Datas como vieram do servidor: só enviamos o campo quando ele muda,
  // para o servidor preencher automaticamente ao trocar de status e para
  // limpar (null) apenas quando a pessoa apaga uma data existente.
  const [initialStartedAt, setInitialStartedAt] = useState("");
  const [initialCompletedAt, setInitialCompletedAt] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyEntry = useCallback(
    (id: string) => {
      const entry = entries.find((item) => item.profileId === id);
      setError(null);
      if (entry) {
        setStatus(entry.status);
        setRating(entry.rating);
        setRatingInput(ratingToInput(entry.rating, locale));
        setReview(entry.review);
        setFavorite(entry.isFavorite);
        setStartedAt(toDateInputValue(entry.startedAt));
        setCompletedAt(toDateInputValue(entry.completedAt));
        setInitialStartedAt(toDateInputValue(entry.startedAt));
        setInitialCompletedAt(toDateInputValue(entry.completedAt));
      } else {
        setStatus("WATCHLIST");
        setRating(null);
        setRatingInput("");
        setReview("");
        setFavorite(false);
        setStartedAt("");
        setCompletedAt("");
        setInitialStartedAt("");
        setInitialCompletedAt("");
      }
    },
    [entries, locale],
  );

  // Perfis da conta para editar o registro de qualquer perfil (não só o
  // ativo). Começa pelo perfil ativo do navegador, como antes.
  const profilesLoadedRef = useRef(false);
  useEffect(() => {
    // Só na montagem: router.refresh() após salvar troca `entries`, mas o
    // formulário já reflete o salvo e não deve voltar ao perfil ativo.
    if (profilesLoadedRef.current) return;
    profilesLoadedRef.current = true;
    let cancelled = false;
    async function loadProfiles() {
      const stored = localStorage.getItem("anime-plays-profile") ?? "";
      try {
        const response = await fetch("/api/profiles", { cache: "no-store" });
        if (!response.ok) throw new Error();
        const data = await response.json();
        const loaded: Profile[] = Array.isArray(data?.profiles) ? data.profiles : [];
        if (cancelled) return;
        setProfiles(loaded);
        const initial =
          loaded.find((profile) => profile.id === stored)?.id ??
          loaded[0]?.id ??
          "";
        setProfileId(initial);
        applyEntry(initial);
      } catch {
        if (cancelled) return;
        // Sem a lista de perfis, mantém o comportamento anterior: edita o
        // perfil ativo (a API valida a propriedade ao salvar).
        setProfileId(stored);
        applyEntry(stored);
      }
    }
    void loadProfiles();
    return () => {
      cancelled = true;
    };
  }, [applyEntry]);

  function chooseProfile(id: string) {
    setProfileId(id);
    applyEntry(id);
  }

  function fail(message: string) {
    setError(message);
    toast.error(message);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!profileId) {
      fail(t("editor.selectProfile"));
      return;
    }
    const parsedRating = parseRatingInput(t, ratingInput);
    if (typeof parsedRating === "string") {
      fail(parsedRating);
      return;
    }
    if (review.length > REVIEW_MAX_LENGTH) {
      fail(t("error.invalidReview", { max: REVIEW_MAX_LENGTH }));
      return;
    }
    if (startedAt && completedAt && completedAt < startedAt) {
      fail(t("error.invalidDateRange"));
      return;
    }
    if (completedAt && status !== "COMPLETED") {
      fail(t("editor.completionNeedsCompleted"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/anime/${animeId}/entries`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
          status,
          rating: parsedRating,
          review,
          isFavorite,
          ...(startedAt !== initialStartedAt
            ? { startedAt: fromDateInputValue(startedAt) }
            : {}),
          ...(completedAt !== initialCompletedAt
            ? { completedAt: fromDateInputValue(completedAt) }
            : {}),
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          apiErrorMessage(data, t("editor.saveError"), locale),
        );
      }
      // Reflete as datas/status que o servidor resolveu, quando a API retorna o entry.
      const saved = (
        data && typeof data === "object" && "entry" in data
          ? (data as { entry?: unknown }).entry
          : data
      ) as
        | { status?: unknown; startedAt?: string | null; completedAt?: string | null }
        | null;
      if (
        saved &&
        typeof saved === "object" &&
        ("status" in saved || "startedAt" in saved || "completedAt" in saved)
      ) {
        if (isAnimeListStatus(saved.status)) setStatus(saved.status);
        if ("startedAt" in saved) {
          setStartedAt(toDateInputValue(saved.startedAt));
          setInitialStartedAt(toDateInputValue(saved.startedAt));
        }
        if ("completedAt" in saved) {
          setCompletedAt(toDateInputValue(saved.completedAt));
          setInitialCompletedAt(toDateInputValue(saved.completedAt));
        }
      }
      const savedRating =
        data && typeof data === "object" && "rating" in data
          ? (data as { rating?: unknown }).rating
          : null;
      if (savedRating && typeof savedRating === "object") {
        const record = savedRating as {
          rating?: number | null;
          review?: string | null;
          isFavorite?: boolean;
        };
        if ("rating" in record) {
          setRating(record.rating ?? null);
          setRatingInput(ratingToInput(record.rating ?? null, locale));
        }
        if (typeof record.review === "string") setReview(record.review);
        if (typeof record.isFavorite === "boolean") setFavorite(record.isFavorite);
      }
      if (status === "COMPLETED") playUiSound("complete");
      else if (isFavorite) playUiSound("favorite");
      toast.success(t("editor.updated"));
      router.refresh();
    } catch (caught) {
      fail(
        caught instanceof Error && caught.message
          ? caught.message
          : t("editor.saveErrorShort"),
      );
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (
      !profileId ||
      !window.confirm(t("editor.removeConfirm"))
    ) {
      return;
    }
    setError(null);
    try {
      const response = await fetch(
        `/api/anime/${animeId}/entries?profileId=${encodeURIComponent(profileId)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(apiErrorMessage(data, t("editor.removeError"), locale));
      }
      toast.success(t("editor.removed"));
      router.push("/library");
      router.refresh();
    } catch (caught) {
      fail(
        caught instanceof Error && caught.message
          ? caught.message
          : t("editor.removeError"),
      );
    }
  }

  const hasEntry = entries.some((item) => item.profileId === profileId);

  return (
    <form className="anime-detail-editor" onSubmit={save}>
      <header>
        <p className="profile-kicker">{t("editor.kicker")}</p>
        <h2>{t("editor.title")}</h2>
      </header>
      <label>
        {t("editor.profile")}
        <select
          value={profileId}
          onChange={(event) => chooseProfile(event.target.value)}
          disabled={saving || profiles.length === 0}
          aria-label={t("editor.profileLabel")}
        >
          {profiles.length === 0 ? (
            <option value={profileId}>{t("history.activeProfile")}</option>
          ) : (
            profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}
                {entries.some((item) => item.profileId === profile.id)
                  ? ""
                  : t("editor.noEntrySuffix")}
              </option>
            ))
          )}
        </select>
      </label>
      {!hasEntry && profileId ? (
        <p className="anime-entry-empty">
          {t("editor.noEntry")}
        </p>
      ) : null}
      <label>
        {t("editor.status")}
        <select
          value={status}
          onChange={(event) => {
            if (!isAnimeListStatus(event.target.value)) return;
            setStatus(event.target.value);
            if (event.target.value !== "COMPLETED") setCompletedAt("");
          }}
        >
          {ANIME_STATUS_ORDER.map((value) => (
            <option key={value} value={value}>
              {statusLabel(locale, value)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("editor.startDate")}
        <input
          type="date"
          value={startedAt}
          onChange={(event) => setStartedAt(event.target.value)}
        />
      </label>
      <label>
        {t("editor.completionDate")}
        <input
          type="date"
          value={completedAt}
          onChange={(event) => setCompletedAt(event.target.value)}
        />
      </label>
      <p className="anime-entry-empty">
        {t("editor.datesHint")}
      </p>
      <div className="anime-star-rating">
        <span>{t("editor.yourRating")}</span>
        <RatingStars
          value={rating}
          onChange={(value) => {
            setRating(value);
            setRatingInput(ratingToInput(value, locale));
          }}
          max={10}
          size="lg"
        />
        <label>
          {t("editor.exactRating")}
          <input
            value={ratingInput}
            onChange={(event) => {
              setRatingInput(event.target.value);
              const parsed = parseRatingInput(t, event.target.value);
              if (typeof parsed !== "string") setRating(parsed);
            }}
            inputMode="decimal"
            placeholder={t("editor.ratingPlaceholder")}
            aria-label={t("editor.exactRatingLabel")}
          />
        </label>
      </div>
      <label>
        {t("editor.review")}
        <textarea
          value={review}
          maxLength={REVIEW_MAX_LENGTH}
          onChange={(event) => setReview(event.target.value)}
          placeholder={t("editor.reviewPlaceholder")}
          rows={4}
        />
        <small>
          {review.length}/{REVIEW_MAX_LENGTH} {t("common.characters")}
        </small>
      </label>
      <label className="anime-favorite-toggle">
        <input
          type="checkbox"
          checked={isFavorite}
          onChange={(event) => setFavorite(event.target.checked)}
        />{" "}
        {t("editor.markFavorite")}
      </label>
      <AnimeEntryTags
        animeId={animeId}
        profileId={profileId}
        hasEntry={hasEntry}
        disabled={saving}
      />
      {error && <p role="alert">{error}</p>}
      <Button type="submit" disabled={saving || !profileId}>
        <Save size={16} /> {saving ? t("common.saving") : t("editor.saveEntry")}
      </Button>
      {hasEntry && (
        <button
          className="anime-remove-entry"
          type="button"
          onClick={() => void remove()}
        >
          {t("editor.removeEntry")}
        </button>
      )}
    </form>
  );
}
