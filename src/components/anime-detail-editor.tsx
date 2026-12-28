"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/toast-provider";
import { RatingStars } from "@/components/rating-stars";
import { StatusChips } from "@/components/status-sheet";
import {
  isAnimeListStatus,
  type AnimeListStatusValue,
} from "@/lib/anime-status";
import { useLocale } from "@/components/locale-provider";
import {
  statusLabel,
  translate,
  type Locale,
  type MessageKey,
} from "@/lib/i18n";
import { playUiSound } from "@/lib/ui-sounds";

type Entry = {
  profileId: string;
  status: AnimeListStatusValue;
  rating: number | null;
  review: string;
  isFavorite: boolean;
};

type Profile = { id: string; name: string; color: string; avatarUrl: string | null };

const REVIEW_MAX_LENGTH = 2000;

const API_ERROR_KEYS: Record<string, MessageKey> = {
  UNAUTHENTICATED: "error.sessionExpiredSave",
  PROFILE_NOT_FOUND: "error.profileNotFound",
  ANIME_NOT_FOUND: "error.animeNotFound",
  INVALID_INPUT: "error.invalidInput",
  INVALID_STATUS: "error.invalidStatus",
  INVALID_RATING: "error.invalidRating",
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

/**
 * Editor do registro no sheet do detalhe — o MESMO para anime já
 * adicionado e para prévia AniList/TMDB ainda fora da lista
 * (2026-12-27): sem `animeId`, salvar cria o registro via
 * POST /api/anime com o status escolhido (já assisti / assistindo /
 * quero assistir, pausado/dropado secundários), nota em estrelas e
 * review, e leva para a ficha já adicionada.
 */
export type AnimeDetailCreate =
  | { anilistId: number }
  | { tmdbId: number; kind: "SERIES" | "MOVIE" };

export function AnimeDetailEditor({
  animeId,
  create,
  entries,
  initialProfiles,
  activeProfileId,
}: {
  animeId?: string;
  create?: AnimeDetailCreate;
  entries: Entry[];
  initialProfiles?: Profile[];
  activeProfileId?: string | null;
}) {
  const isCreate = !animeId;
  const router = useRouter();
  const toast = useToast();
  const { locale, t } = useLocale();
  // Conta = uma biblioteca só: sem seletor de perfil.
  const [profileId, setProfileId] = useState(
    () =>
      initialProfiles?.find((profile) => profile.id === activeProfileId)?.id ??
      initialProfiles?.[0]?.id ??
      activeProfileId ??
      "",
  );
  const [status, setStatus] = useState<AnimeListStatusValue>("WATCHLIST");
  const [rating, setRating] = useState<number | null>(null);
  const [review, setReview] = useState("");
  const [isFavorite, setFavorite] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyEntry = useCallback(
    (id: string) => {
      const entry = entries.find((item) => item.profileId === id);
      setError(null);
      if (entry) {
        setStatus(entry.status);
        setRating(entry.rating);
        setReview(entry.review);
        setFavorite(entry.isFavorite);
      } else {
        setStatus("WATCHLIST");
        setRating(null);
        setReview("");
        setFavorite(false);
      }
    },
    [entries, locale],
  );

  const loadedRef = useRef(false);
  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    if (profileId) { applyEntry(profileId); return; }
    // Sem biblioteca vinda do servidor: resolve pela sessão.
    void fetch("/api/profiles", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        const id = data?.activeProfileId ?? data?.profiles?.[0]?.id ?? "";
        setProfileId(id);
        applyEntry(id);
      })
      .catch(() => applyEntry(""));
  }, [applyEntry, profileId]);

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
    const parsedRating = rating;
    if (review.length > REVIEW_MAX_LENGTH) {
      fail(t("error.invalidReview", { max: REVIEW_MAX_LENGTH }));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (isCreate) {
        // Prévia fora da lista: cria o registro com o status marcado.
        // Campos vazios são omitidos para não apagar dado de quem já
        // tinha o anime; favorito só vai quando marcado.
        const response = await fetch("/api/anime", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...create,
            profileId,
            status,
            ...(parsedRating !== null ? { rating: parsedRating } : {}),
            ...(review.trim() ? { review: review.trim() } : {}),
            ...(isFavorite ? { isFavorite: true } : {}),
          }),
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(apiErrorMessage(data, t("editor.saveError"), locale));
        }
        const newAnimeId =
          data && typeof data === "object" && typeof data.anime?.id === "string"
            ? data.anime.id
            : null;
        // Já estava na sua biblioteca: o POST preserva o registro,
        // então aplica o status marcado com um PUT (sem apagar nota/
        // review que a pessoa não mexeu neste sheet).
        const outcome = Array.isArray(data?.entries)
          ? data.entries.find(
              (item: { profileId?: unknown }) => item?.profileId === profileId,
            )?.outcome
          : null;
        if (newAnimeId && outcome === "preserved") {
          const put = await fetch(`/api/anime/${newAnimeId}/entries`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              profileId,
              status,
              ...(parsedRating !== null ? { rating: parsedRating } : {}),
              ...(review.trim() ? { review: review.trim() } : {}),
              ...(isFavorite ? { isFavorite: true } : {}),
            }),
          });
          if (!put.ok) {
            const putData = await put.json().catch(() => null);
            throw new Error(
              apiErrorMessage(putData, t("editor.saveError"), locale),
            );
          }
        }
        if (status === "COMPLETED") playUiSound("complete");
        else if (isFavorite) playUiSound("favorite");
        else playUiSound("add");
        toast.success(
          t("editor.addedAs", { status: statusLabel(locale, status) }),
        );
        if (newAnimeId) router.push(`/anime/${newAnimeId}`);
        router.refresh();
        return;
      }
      const response = await fetch(`/api/anime/${animeId}/entries`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
          status,
          rating: parsedRating,
          review,
          isFavorite,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          apiErrorMessage(data, t("editor.saveError"), locale),
        );
      }
      // Reflete o status que o servidor resolveu, quando a API retorna o entry.
      const saved = (
        data && typeof data === "object" && "entry" in data
          ? (data as { entry?: unknown }).entry
          : data
      ) as { status?: unknown } | null;
      if (saved && typeof saved === "object" && isAnimeListStatus(saved.status)) {
        setStatus(saved.status);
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
      !animeId ||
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
        <h2>{isCreate ? t("editor.titleAdd") : t("editor.title")}</h2>
      </header>
      {!hasEntry && profileId ? (
        <p className="anime-entry-empty">
          {t("editor.noEntry")}
        </p>
      ) : null}
      <div className="anime-editor-status">
        <span>{t("editor.status")}</span>
        <StatusChips
          value={status}
          disabled={saving}
          label={t("editor.status")}
          onChange={(value) => {
            setStatus(value);
          }}
        />
      </div>
      <div className="anime-star-rating">
        <span>{t("editor.yourRating")}</span>
        <RatingStars
          value={rating}
          onChange={(value) => {
            setRating(value);
          }}
          size="lg"
        />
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
      {error && <p role="alert">{error}</p>}
      <Button type="submit" disabled={saving || !profileId}>
        <Save size={16} />{" "}
        {saving
          ? t("common.saving")
          : isCreate
            ? t("editor.addEntry")
            : t("editor.saveEntry")}
      </Button>
      {animeId && hasEntry && (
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
