"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { useToast } from "@/components/toast-provider";
import { useLocale } from "@/components/locale-provider";
import { isLocale } from "@/lib/i18n";
import { primeUiSounds } from "@/lib/ui-sounds";
import { Button } from "@/components/ui/button";

type Profile = {
  id: string;
  name: string;
  color: string;
  avatarUrl: string | null;
  bio?: string | null;
};
const colors = ["#c8100a", "#8f0f0a", "#3040a0", "#5060b0", "#39406a", "#6b7396"];

function apiErrorMessage(data: unknown, fallback: string) {
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (typeof record.message === "string" && record.message)
      return record.message;
  }
  return fallback;
}

export function ProfileManager() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selected, setSelected] = useState("");
  const [name, setName] = useState("");
  const [color, setColor] = useState(colors[0]);
  // Avatar, banner e bio são editados só na configuração do perfil
  // (/settings), não neste fluxo de seleção/criação.
  const [editing, setEditing] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const { t, setLocale } = useLocale();
  const router = useRouter();

  async function load() {
    try {
      const response = await fetch("/api/profiles", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setProfiles(data.profiles);
      const stored = localStorage.getItem("anime-plays-profile");
      if (stored && data.profiles.some((p: Profile) => p.id === stored)) setSelected(stored);
    } catch { toast.error(t("profiles.loadError")); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  function resetForm() {
    setName("");
    setColor(colors[0]);
    setEditing(null);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!name.trim()) { toast.error(t("profiles.nameRequired")); return; }
    setSaving(true);
    try {
      const response = await fetch(editing ? `/api/profiles/${editing}` : "/api/profiles", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          color,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(apiErrorMessage(data, t("profiles.saveError")));
      toast.success(editing ? t("profiles.updated") : t("profiles.created"));
      resetForm();
      await load();
    } catch (caught) {
      toast.error(
        caught instanceof Error && caught.message
          ? caught.message
          : t("profiles.saveError"),
      );
    }
    finally { setSaving(false); }
  }

  async function remove(id: string) {
    if (!window.confirm(t("profiles.deleteConfirm"))) return;
    try {
      const response = await fetch(`/api/profiles/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error();
      if (selected === id) { localStorage.removeItem("anime-plays-profile"); setSelected(""); }
      if (editing === id) resetForm();
      toast.success(t("profiles.deleted")); await load();
    } catch { toast.error(t("profiles.deleteError")); }
  }

  function choose(id: string) {
    setSelected(id); localStorage.setItem("anime-plays-profile", id); void fetch("/api/profiles/active", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profileId: id }) }).then(async response => { if (!response.ok) throw new Error(); toast.success(t("profiles.selected"));
      // Idioma/sons do perfil escolhido passam a valer na interface.
      try {
        const settingsResponse = await fetch(`/api/settings?profileId=${encodeURIComponent(id)}`, { cache: "no-store" });
        const settings = settingsResponse.ok ? await settingsResponse.json().catch(() => null) : null;
        if (settings && isLocale(settings.locale)) setLocale(settings.locale);
      } catch {}
      primeUiSounds(id);
      router.push("/app"); }).catch(() => toast.error(t("profiles.selectError")));
  }

  return <section className="profile-manager">
    <header className="profile-manager-head">
      <Image src="/logo.png" alt="Anime Plays" width={58} height={58} priority />
      <div><p className="profile-kicker">Anime Plays</p><h1>{t("profiles.whoWatching")}</h1><p>{t("profiles.lead")}</p></div>
    </header>
    {loading ? <p role="status" className="profile-status">{t("profiles.loading")}</p> : profiles.length ? <div className="profile-grid">
      {profiles.map(profile => <article className={`profile-tile ${selected === profile.id ? "is-selected" : ""}`} key={profile.id}>
        <button className="profile-choice" onClick={() => choose(profile.id)} aria-pressed={selected === profile.id}>
          <span className="profile-avatar" style={{ backgroundColor: profile.color }}>{profile.avatarUrl ? <img src={profile.avatarUrl} alt="" /> : profile.name.slice(0, 1).toUpperCase()}</span>
          <span className="profile-name">{profile.name}</span>
          {profile.bio && <span className="profile-status">{profile.bio}</span>}
          <span className="profile-choice-mark">{selected === profile.id ? <Check size={16} /> : t("profiles.select")}</span>
        </button>
        <div className="profile-actions">
          <button onClick={() => { setEditing(profile.id); setName(profile.name); setColor(profile.color); }} aria-label={t("profiles.editName", { name: profile.name })}><Pencil size={15} /></button>
          <button onClick={() => void remove(profile.id)} aria-label={t("profiles.deleteName", { name: profile.name })}><Trash2 size={15} /></button>
        </div>
      </article>)}
    </div> : <p className="profile-status">{t("profiles.none")}</p>}
    <form className="profile-form" onSubmit={save}>
      <label htmlFor="profile-name">{editing ? t("profiles.edit") : t("profiles.new")}</label>
      <div className="profile-form-row"><input id="profile-name" value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder={t("profiles.namePlaceholder")} required />
        <div className="profile-colors" aria-label={t("profiles.color")}>{colors.map(value => <button key={value} type="button" aria-label={t("profiles.useColor", { color: value })} aria-pressed={color === value} style={{ background: value }} onClick={() => setColor(value)} />)}</div>
        <Button type="submit" disabled={saving}>{editing ? t("common.save") : <><Plus size={17} /> {t("profiles.create")}</>}</Button>
        {editing && <Button type="button" variant="outline" onClick={resetForm}>{t("common.cancel")}</Button>}
      </div>
    </form>
    {selected && <p className="profile-status" role="status">{t("profiles.activeNote", { name: profiles.find(p => p.id === selected)?.name ?? "" })}</p>}
  </section>;
}
