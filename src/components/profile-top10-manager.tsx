"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Save, X } from "lucide-react";
import { resolveAnimePosterUrl } from "@/lib/tmdb-image";
import { useToast } from "@/components/toast-provider";
import { useLocale } from "@/components/locale-provider";

type Anime = {
  id: string;
  title: string;
  posterPath: string | null;
  coverImageUrl?: string | null;
};

/**
 * Top 10 do perfil. Pôster via resolveAnimePosterUrl (TMDB ou capa
 * AniList) — antes só lia posterPath e anime só-AniList virava
 * quadrado vazio (2026-12-27). Adicionar é tocando numa capa da
 * grade, sem select gigante.
 */
export function ProfileTop10Manager({ profileId }: { profileId: string }) {
  const [items, setItems] = useState<Anime[]>([]);
  const [available, setAvailable] = useState<Anime[]>([]);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const { t } = useLocale();

  async function load() {
    try {
      const [rankResponse, libraryResponse] = await Promise.all([
        fetch("/api/account/top10"),
        fetch(`/api/anime/entries?profileId=${encodeURIComponent(profileId)}`),
      ]);
      if (!rankResponse.ok || !libraryResponse.ok) throw new Error();
      const [rank, library] = await Promise.all([
        rankResponse.json(),
        libraryResponse.json(),
      ]);
      setItems(rank.items.map((item: { anime: Anime }) => item.anime));
      setAvailable(library.entries.map((item: { anime: Anime }) => item.anime));
    } catch {
      toast.error(t("top10.loadError"));
    }
  }
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId]);

  function move(index: number, offset: number) {
    const next = [...items];
    const target = index + offset;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setItems(next);
  }

  async function save() {
    setSaving(true);
    try {
      const response = await fetch("/api/account/top10", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ animeIds: items.map((item) => item.id) }),
      });
      if (!response.ok) throw new Error();
      toast.success(t("top10.updated"));
      setEditing(false);
    } catch {
      toast.error(t("top10.saveError"));
    } finally {
      setSaving(false);
    }
  }

  const candidates = available.filter(
    (anime) => !items.some((item) => item.id === anime.id),
  );
  const full = items.length >= 10;

  return (
    <section className="profile-top10">
      <header>
        <div>
          <p className="profile-kicker">{t("profile.personalSelection")}</p>
          <h2>{t("top10.title")}</h2>
        </div>
        <button type="button" onClick={() => setEditing((value) => !value)}>
          {editing ? t("top10.finishEditing") : t("top10.editList")}
        </button>
      </header>

      {editing && (
        <div>
          <p className="top10-add-hint">
            {full ? t("top10.full") : t("top10.addHint")}
          </p>
          {candidates.length ? (
            <div className="top10-pick" aria-label={t("top10.addFromLibrary")}>
              {candidates.map((anime) => {
                const posterUrl = resolveAnimePosterUrl(anime);
                return (
                  <button
                    key={anime.id}
                    type="button"
                    className="top10-pick-card"
                    disabled={full}
                    aria-label={`${t("common.add")}: ${anime.title}`}
                    onClick={() =>
                      setItems((current) =>
                        current.length >= 10 ? current : [...current, anime],
                      )
                    }
                  >
                    <span className="top10-pick-cover">
                      {posterUrl ? (
                        <Image src={posterUrl} alt="" fill quality={85} sizes="240px" />
                      ) : (
                        <span aria-hidden="true">{anime.title.slice(0, 1)}</span>
                      )}
                    </span>
                    <b>{anime.title}</b>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="profile-empty">{t("top10.empty")}</p>
          )}
        </div>
      )}

      {items.length ? (
        <ol className="profile-top10-list">
          {items.map((item, index) => {
            const posterUrl = resolveAnimePosterUrl(item);
            return (
              <li key={item.id}>
                <b>{String(index + 1).padStart(2, "0")}</b>
                {posterUrl ? (
                  <Image src={posterUrl} alt="" width={46} height={66} />
                ) : (
                  <span className="top10-poster-empty" aria-hidden="true">
                    {item.title.slice(0, 1)}
                  </span>
                )}
                <strong>{item.title}</strong>
                {editing && (
                  <div>
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                      aria-label={t("top10.moveUp")}
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      type="button"
                      disabled={index === items.length - 1}
                      onClick={() => move(index, 1)}
                      aria-label={t("top10.moveDown")}
                    >
                      <ArrowDown size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setItems((current) =>
                          current.filter((anime) => anime.id !== item.id),
                        )
                      }
                      aria-label={t("top10.remove")}
                    >
                      <X size={15} />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        !editing && <p className="profile-empty">{t("top10.empty")}</p>
      )}

      {editing && (
        <button
          type="button"
          className="top10-save"
          disabled={saving}
          onClick={() => void save()}
        >
          <Save size={15} />
          {saving ? t("common.saving") : t("top10.save")}
        </button>
      )}
    </section>
  );
}
