"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil } from "lucide-react";
import { useToast } from "@/components/toast-provider";
import { useLocale } from "@/components/locale-provider";
import type { Translator } from "@/lib/i18n";
import {
  PROFILE_AVATAR_MAX_DATA_URL_LENGTH,
  PROFILE_BANNER_MAX_DATA_URL_LENGTH,
  PROFILE_BIO_MAX_LENGTH,
  ProfileImageUpload,
} from "@/components/profile-image-upload";

type ProfileSettings = {
  id: string;
  name: string;
  color: string;
  avatarUrl: string | null;
  bio?: string | null;
  bannerUrl?: string | null;
};

function apiErrorMessage(data: unknown, fallback: string) {
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (typeof record.message === "string" && record.message)
      return record.message;
  }
  return fallback;
}

/** Validação no cliente, espelhando a da API (mensagens em português). */
function validate(t: Translator, input: {
  name: string;
  color: string;
  bio: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
}): string | null {
  if (!input.name.trim()) return t("profiles.nameRequired");
  if (input.name.trim().length > 40)
    return t("profileForm.nameTooLong");
  if (!/^#[0-9a-fA-F]{6}$/.test(input.color))
    return t("profileForm.invalidColor");
  if (input.bio.trim().length > PROFILE_BIO_MAX_LENGTH)
    return t("profiles.bioTooLong", { max: PROFILE_BIO_MAX_LENGTH });
  if (
    input.avatarUrl?.startsWith("data:") &&
    input.avatarUrl.length > PROFILE_AVATAR_MAX_DATA_URL_LENGTH
  )
    return t("profileForm.avatarTooLarge");
  if (
    input.bannerUrl?.startsWith("data:") &&
    input.bannerUrl.length > PROFILE_BANNER_MAX_DATA_URL_LENGTH
  )
    return t("profileForm.bannerTooLarge");
  return null;
}

export function ProfileSettingsForm({ profile }: { profile: ProfileSettings }) {
  const router = useRouter();
  const toast = useToast();
  const { t } = useLocale();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile.name);
  const [color, setColor] = useState(profile.color);
  const [bio, setBio] = useState(profile.bio ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatarUrl);
  const [bannerUrl, setBannerUrl] = useState<string | null>(
    profile.bannerUrl ?? null,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setName(profile.name);
    setColor(profile.color);
    setBio(profile.bio ?? "");
    setAvatarUrl(profile.avatarUrl);
    setBannerUrl(profile.bannerUrl ?? null);
    setError(null);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const validationError = validate(t, { name, color, bio, avatarUrl, bannerUrl });
    if (validationError) {
      setError(validationError);
      toast.error(validationError);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/profiles/${profile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          color,
          bio: bio.trim() || null,
          avatarUrl,
          bannerUrl,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          apiErrorMessage(data, t("profileForm.updateError")),
        );
      toast.success(t("profiles.updated"));
      setEditing(false);
      router.refresh();
    } catch (caught) {
      const message =
        caught instanceof Error && caught.message
          ? caught.message
          : t("profileForm.updateError");
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  if (!editing)
    return (
      <button
        className="profile-edit-trigger"
        onClick={() => {
          reset();
          setEditing(true);
        }}
      >
        <Pencil size={15} /> {t("profiles.edit")}
      </button>
    );

  return (
    <form
      className="profile-edit-form"
      onSubmit={save}
      style={{ display: "grid", gap: 16, maxWidth: 560 }}
    >
      <label>
        {t("profileForm.name")}
        <input
          value={name}
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
          required
        />
      </label>
      <label>
        Bio{" "}
        <small>
          ({bio.length}/{PROFILE_BIO_MAX_LENGTH} {t("common.characters")})
        </small>
        <textarea
          value={bio}
          maxLength={PROFILE_BIO_MAX_LENGTH}
          rows={3}
          placeholder={t("profiles.bioPlaceholder")}
          onChange={(event) => setBio(event.target.value)}
        />
      </label>
      <ProfileImageUpload
        label="Avatar"
        kind="avatar"
        value={avatarUrl}
        onChange={setAvatarUrl}
        fallbackColor={color}
        fallbackText={(name.trim() || profile.name).slice(0, 1).toUpperCase()}
        disabled={saving}
      />
      <ProfileImageUpload
        label="Banner"
        kind="banner"
        value={bannerUrl}
        onChange={setBannerUrl}
        fallbackColor={color}
        fallbackText={t("profiles.noBanner")}
        disabled={saving}
      />
      <label>
        {t("profileForm.color")}
        <input
          type="color"
          value={color}
          onChange={(event) => setColor(event.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="submit" disabled={saving}>
          <Check size={15} />
          {saving ? t("common.saving") : t("common.save")}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            reset();
            setEditing(false);
          }}
        >
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
