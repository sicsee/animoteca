"use client";

/**
 * Configurações do perfil ativo (Fase 4, frente C) contra a API da
 * frente A: GET/PUT /api/settings. Salvar persiste idioma, sons,
 * status padrão ao adicionar e ordenação padrão da biblioteca; o
 * idioma também vai para o cookie `anime_plays_lang` (servidor) e
 * para o LocaleProvider (cliente), e a página é atualizada com
 * router.refresh() para os Server Components refletirem a troca.
 */

import { useEffect, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Save } from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import { useToast } from "@/components/toast-provider";
import {
  ANIME_STATUS_ORDER,
  isAnimeListStatus,
  type AnimeListStatusValue,
} from "@/lib/anime-status";
import {
  isLocale,
  statusLabel,
  translate,
  type Locale,
  type MessageKey,
} from "@/lib/i18n";
import {
  isLibrarySortKey,
  LIBRARY_SORT_KEYS,
  type LibrarySortKey,
} from "@/lib/profile-tags";
import { setUiSoundsEnabled } from "@/lib/ui-sounds";

type Settings = {
  locale: Locale;
  soundsEnabled: boolean;
  defaultAddStatus: AnimeListStatusValue;
  defaultLibrarySort: LibrarySortKey;
};

const panelStyle: CSSProperties = {
  display: "grid",
  gap: 18,
  width: "min(640px, 100%)",
  marginTop: 24,
  padding: 20,
  border: "1px solid var(--line-strong)",
  borderRadius: 12,
  background: "rgba(10, 12, 18, 0.72)",
};

const labelStyle: CSSProperties = {
  display: "grid",
  gap: 6,
  color: "var(--ink)",
  fontSize: 13,
  fontWeight: 600,
};

const hintStyle: CSSProperties = {
  color: "var(--ink-dim)",
  fontSize: 11,
  fontWeight: 400,
  lineHeight: 1.6,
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
  fontSize: 13,
  fontWeight: 400,
  colorScheme: "dark",
};

function parseSettings(data: unknown): Settings | null {
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  if (!isLocale(record.locale)) return null;
  if (typeof record.soundsEnabled !== "boolean") return null;
  if (!isAnimeListStatus(record.defaultAddStatus)) return null;
  return {
    locale: record.locale,
    soundsEnabled: record.soundsEnabled,
    defaultAddStatus: record.defaultAddStatus,
    // Ordenação antiga removida (ex.: "progress", pré-versão A) volta
    // para o padrão em vez de derrubar a tela de configurações.
    defaultLibrarySort: isLibrarySortKey(record.defaultLibrarySort)
      ? record.defaultLibrarySort
      : "recent",
  };
}

export function SettingsForm({ profileId }: { profileId: string }) {
  const { locale, t, setLocale } = useLocale();
  const toast = useToast();
  const router = useRouter();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(
          `/api/settings?profileId=${encodeURIComponent(profileId)}`,
          { cache: "no-store" },
        );
        const data = await response.json().catch(() => null);
        const parsed = response.ok ? parseSettings(data) : null;
        if (!parsed) throw new Error("settings load failed");
        if (!cancelled) setSettings(parsed);
      } catch {
        if (!cancelled) setLoadError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profileId]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!settings || saving) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId, ...settings }),
      });
      const data = await response.json().catch(() => null);
      const saved = response.ok ? parseSettings(data) : null;
      if (!saved) throw new Error("settings save failed");
      setSettings(saved);
      // Idioma: cookie + provider + refresh dos Server Components.
      setLocale(saved.locale);
      setUiSoundsEnabled(saved.soundsEnabled, profileId);
      toast.success(translate(saved.locale, "settings.saved"));
      router.refresh();
    } catch {
      const message = t("settings.saveError");
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <p className="catalog-state catalog-error" role="alert">
        {t("settings.loadError")}
      </p>
    );
  }
  if (!settings) {
    return (
      <p className="catalog-state" role="status">
        {t("settings.loading")}
      </p>
    );
  }

  return (
    <form style={panelStyle} onSubmit={save}>
      <label style={labelStyle}>
        {t("settings.language")}
        <select
          value={settings.locale}
          onChange={(event) => {
            if (isLocale(event.target.value)) {
              setSettings({ ...settings, locale: event.target.value });
            }
          }}
          disabled={saving}
          style={inputStyle}
          aria-label={t("settings.language")}
        >
          <option value="pt">{t("settings.portuguese")}</option>
          <option value="en">{t("settings.english")}</option>
        </select>
        <span style={hintStyle}>{t("settings.languageHint")}</span>
      </label>

      <label style={labelStyle}>
        {t("settings.sounds")}
        <select
          value={settings.soundsEnabled ? "on" : "off"}
          onChange={(event) =>
            setSettings({
              ...settings,
              soundsEnabled: event.target.value === "on",
            })
          }
          disabled={saving}
          style={inputStyle}
          aria-label={t("settings.sounds")}
        >
          <option value="off">{t("settings.soundsOff")}</option>
          <option value="on">{t("settings.soundsOn")}</option>
        </select>
        <span style={hintStyle}>{t("settings.soundsHint")}</span>
      </label>

      <label style={labelStyle}>
        {t("settings.defaultAddStatus")}
        <select
          value={settings.defaultAddStatus}
          onChange={(event) => {
            if (isAnimeListStatus(event.target.value)) {
              setSettings({
                ...settings,
                defaultAddStatus: event.target.value,
              });
            }
          }}
          disabled={saving}
          style={inputStyle}
          aria-label={t("settings.defaultAddStatus")}
        >
          {ANIME_STATUS_ORDER.map((status) => (
            <option key={status} value={status}>
              {statusLabel(locale, status)}
            </option>
          ))}
        </select>
        <span style={hintStyle}>{t("settings.defaultAddStatusHint")}</span>
      </label>

      <label style={labelStyle}>
        {t("settings.defaultSort")}
        <select
          value={settings.defaultLibrarySort}
          onChange={(event) => {
            if (isLibrarySortKey(event.target.value)) {
              setSettings({
                ...settings,
                defaultLibrarySort: event.target.value,
              });
            }
          }}
          disabled={saving}
          style={inputStyle}
          aria-label={t("settings.defaultSort")}
        >
          {LIBRARY_SORT_KEYS.map((sort) => (
            <option key={sort} value={sort}>
              {t(`library.sort.${sort}` as MessageKey)}
            </option>
          ))}
        </select>
        <span style={hintStyle}>{t("settings.defaultSortHint")}</span>
      </label>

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
          <Save size={17} />
        )}
        {saving ? t("common.saving") : t("settings.save")}
      </button>
    </form>
  );
}
