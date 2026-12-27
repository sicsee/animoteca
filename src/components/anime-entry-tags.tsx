"use client";

import { useEffect, useState } from "react";
import { Check, Plus, Tag } from "lucide-react";
import { useToast } from "@/components/toast-provider";
import { useLocale } from "@/components/locale-provider";
import {
  normalizeTagDisplayName,
  normalizeTagName,
  TAG_COLOR_PALETTE,
  TAG_DEFAULT_COLOR,
  TAG_NAME_MAX_LENGTH,
  TAGS_PER_ENTRY_LIMIT,
  type ProfileTagSummary,
  type ProfileTagWithUsage,
} from "@/lib/profile-tags";

/**
 * "Minhas tags" no editor da ficha (Fase 4, frente A): tags pessoais do
 * perfil selecionado no editor — não são as tags do AniList exibidas na
 * ficha. Aplicar/remover salva na hora (PUT substitui o conjunto);
 * criar uma tag nova já a aplica quando o perfil tem registro.
 *
 * Textos centralizados em TEXTS para a frente de i18n traduzir depois.
 */

function apiErrorMessage(data: unknown, fallback: string) {
  if (data && typeof data === "object") {
    const message = (data as Record<string, unknown>).message;
    if (typeof message === "string" && message) return message;
  }
  return fallback;
}

export function AnimeEntryTags({
  animeId,
  profileId,
  hasEntry,
  disabled = false,
}: {
  animeId: string;
  profileId: string;
  hasEntry: boolean;
  disabled?: boolean;
}) {
  const toast = useToast();
  const { locale, t } = useLocale();
  const [tags, setTags] = useState<ProfileTagWithUsage[]>([]);
  const [appliedIds, setAppliedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState<string | null>(null);

  // Recarrega ao trocar de perfil no editor (e quando o registro passa a
  // existir após salvar, para liberar a aplicação).
  useEffect(() => {
    if (!profileId) {
      setTags([]);
      setAppliedIds([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    async function load() {
      try {
        const [tagsResponse, appliedResponse] = await Promise.all([
          fetch(`/api/tags?profileId=${encodeURIComponent(profileId)}`, {
            cache: "no-store",
          }),
          fetch(
            `/api/anime/${animeId}/tags?profileId=${encodeURIComponent(profileId)}`,
            { cache: "no-store" },
          ),
        ]);
        const tagsData = await tagsResponse.json().catch(() => null);
        const appliedData = await appliedResponse.json().catch(() => null);
        if (!tagsResponse.ok) {
          throw new Error(apiErrorMessage(tagsData, t("tags.loadError")));
        }
        if (!appliedResponse.ok) {
          throw new Error(apiErrorMessage(appliedData, t("tags.loadError")));
        }
        if (cancelled) return;
        setTags(Array.isArray(tagsData?.tags) ? tagsData.tags : []);
        const applied: ProfileTagSummary[] = Array.isArray(appliedData?.tags)
          ? appliedData.tags
          : [];
        setAppliedIds(applied.map((tag) => tag.id));
      } catch (caught) {
        if (cancelled) return;
        setError(
          caught instanceof Error && caught.message
            ? caught.message
            : t("tags.loadError"),
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [animeId, profileId, hasEntry]);

  async function applyTagIds(nextIds: string[]) {
    const response = await fetch(`/api/anime/${animeId}/tags`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profileId, tagIds: nextIds }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(apiErrorMessage(data, t("tags.saveError")));
    }
    const saved: ProfileTagSummary[] = Array.isArray(data?.tags)
      ? data.tags
      : [];
    setAppliedIds(saved.map((tag) => tag.id));
  }

  async function toggle(tag: ProfileTagWithUsage) {
    if (!hasEntry || busy || disabled) return;
    const isApplied = appliedIds.includes(tag.id);
    if (!isApplied && appliedIds.length >= TAGS_PER_ENTRY_LIMIT) {
      toast.error(t("tags.limitReached", { limit: TAGS_PER_ENTRY_LIMIT }));
      return;
    }
    const previous = appliedIds;
    const next = isApplied
      ? appliedIds.filter((id) => id !== tag.id)
      : [...appliedIds, tag.id];
    setAppliedIds(next);
    setBusy(true);
    setError(null);
    try {
      await applyTagIds(next);
    } catch (caught) {
      setAppliedIds(previous);
      const message =
        caught instanceof Error && caught.message
          ? caught.message
          : t("tags.saveError");
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function createTag() {
    if (busy || disabled || !profileId) return;
    const name = normalizeTagDisplayName(newName);
    if (!name) {
      setError(t("tags.nameRequired"));
      return;
    }
    if (name.length > TAG_NAME_MAX_LENGTH) {
      setError(t("tags.nameTooLong", { max: TAG_NAME_MAX_LENGTH }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId, name, color: newColor }),
      });
      const data = await response.json().catch(() => null);
      if (response.status === 409) {
        // Já existe (ex.: "Ação" vs "acao"): aplica a existente em vez
        // de só mostrar o erro.
        const existing = tags.find(
          (tag) => normalizeTagName(tag.name) === normalizeTagName(name),
        );
        if (existing && hasEntry && !appliedIds.includes(existing.id)) {
          if (appliedIds.length >= TAGS_PER_ENTRY_LIMIT) {
            throw new Error(t("tags.limitReached", { limit: TAGS_PER_ENTRY_LIMIT }));
          }
          await applyTagIds([...appliedIds, existing.id]);
          setNewName("");
          toast.success(t("tags.alreadyExistedApplied", { name: existing.name }));
          return;
        }
        throw new Error(apiErrorMessage(data, t("tags.createError")));
      }
      if (!response.ok) {
        throw new Error(apiErrorMessage(data, t("tags.createError")));
      }
      const created = data?.tag as ProfileTagWithUsage | undefined;
      if (!created?.id) throw new Error(t("tags.createError"));
      setTags((current) =>
        [...current, created].sort((a, b) =>
          a.name.localeCompare(b.name, locale === "en" ? "en-US" : "pt-BR"),
        ),
      );
      setNewName("");
      if (hasEntry && appliedIds.length < TAGS_PER_ENTRY_LIMIT) {
        await applyTagIds([...appliedIds, created.id]);
        toast.success(t("tags.createdAndApplied", { name: created.name }));
      } else {
        toast.success(t("tags.created", { name: created.name }));
      }
    } catch (caught) {
      const message =
        caught instanceof Error && caught.message
          ? caught.message
          : t("tags.createError");
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  const controlsDisabled = disabled || busy || loading || !profileId;

  return (
    <div
      style={{
        display: "grid",
        gap: 10,
        padding: "14px 0 4px",
        borderTop: "1px solid var(--line)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <Tag size={15} aria-hidden /> {t("tags.title")}
        </span>
        <small style={{ color: "var(--ink-dim)", fontSize: 11 }}>
          {t("tags.appliedCount", { count: appliedIds.length, limit: TAGS_PER_ENTRY_LIMIT })}
        </small>
      </div>
      <p className="anime-entry-empty" style={{ margin: 0 }}>
        {t("tags.hint")}
      </p>
      {!hasEntry && profileId ? (
        <p className="anime-entry-empty" style={{ margin: 0 }}>
          {t("tags.noEntry")}
        </p>
      ) : null}

      {loading ? (
        <p className="anime-entry-empty" role="status" style={{ margin: 0 }}>
          {t("tags.loading")}
        </p>
      ) : tags.length ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {tags.map((tag) => {
            const isApplied = appliedIds.includes(tag.id);
            const color = tag.color ?? TAG_DEFAULT_COLOR;
            return (
              <button
                key={tag.id}
                type="button"
                aria-pressed={isApplied}
                disabled={controlsDisabled || !hasEntry}
                onClick={() => void toggle(tag)}
                title={tag.name}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  minHeight: 34,
                  padding: "0 12px",
                  borderRadius: 999,
                  border: `1px solid ${isApplied ? color : "var(--line)"}`,
                  background: isApplied ? `${color}2e` : "transparent",
                  color: "var(--ink)",
                  fontSize: 12,
                  fontWeight: isApplied ? 600 : 400,
                  cursor:
                    controlsDisabled || !hasEntry ? "default" : "pointer",
                  opacity: !hasEntry ? 0.55 : 1,
                }}
              >
                <span
                  aria-hidden
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: "50%",
                    background: color,
                    flexShrink: 0,
                  }}
                />
                {tag.name}
                {isApplied ? (
                  <Check size={13} aria-hidden />
                ) : (
                  <Plus size={13} aria-hidden />
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="anime-entry-empty" style={{ margin: 0 }}>
          {t("tags.empty")}
        </p>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <input
          value={newName}
          maxLength={TAG_NAME_MAX_LENGTH}
          onChange={(event) => setNewName(event.target.value)}
          onKeyDown={(event) => {
            // Dentro do <form> do editor: Enter cria a tag, não salva o registro.
            if (event.key === "Enter") {
              event.preventDefault();
              void createTag();
            }
          }}
          placeholder={t("tags.newPlaceholder")}
          aria-label={t("tags.newLabel")}
          disabled={controlsDisabled}
          style={{ flex: "1 1 180px", minHeight: 38 }}
        />
        <button
          type="button"
          onClick={() => void createTag()}
          disabled={controlsDisabled || !newName.trim()}
          style={{
            minHeight: 38,
            padding: "0 14px",
            border: "1px solid var(--line)",
            borderRadius: 8,
            color: "var(--ink)",
            fontSize: 12,
            fontWeight: 600,
            cursor: controlsDisabled ? "default" : "pointer",
          }}
        >
          {busy ? t("tags.creating") : t("tags.create")}
        </button>
      </div>
      <div
        role="group"
        aria-label={t("tags.noColor")}
        style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}
      >
        <button
          type="button"
          aria-pressed={newColor === null}
          disabled={controlsDisabled}
          onClick={() => setNewColor(null)}
          style={{
            minHeight: 26,
            padding: "0 10px",
            borderRadius: 999,
            border: `1px solid ${newColor === null ? "var(--ink-muted)" : "var(--line)"}`,
            color: "var(--ink-muted)",
            fontSize: 11,
            cursor: controlsDisabled ? "default" : "pointer",
          }}
        >
          {t("tags.noColor")}
        </button>
        {TAG_COLOR_PALETTE.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={t("tags.colorLabel", { color })}
            aria-pressed={newColor === color}
            disabled={controlsDisabled}
            onClick={() => setNewColor(color)}
            style={{
              width: 24,
              height: 24,
              borderRadius: "50%",
              background: color,
              border:
                newColor === color
                  ? "2px solid var(--ink)"
                  : "2px solid transparent",
              cursor: controlsDisabled ? "default" : "pointer",
              padding: 0,
            }}
          />
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
