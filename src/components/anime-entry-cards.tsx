import { Star } from "lucide-react";
import {
  formatDate,
  formatRating,
  statusLabel,
  translator,
  type Locale,
} from "@/lib/i18n";
import {
  statusColorClass,
  type AnimeListStatusValue,
} from "@/lib/anime-status";
import { ratingToStars } from "@/lib/favorites";

export type AnimeEntryCardData = {
  key: string;
  profileId: string;
  profileName: string;
  profileColor: string;
  profileAvatarUrl: string | null;
  status: AnimeListStatusValue;
  rating: number | null;
  review: string | null;
  isFavorite: boolean;
  startedAt: Date | null;
  completedAt: Date | null;
};

/**
 * Seção "O que achamos" do detalhe, compartilhada entre a ficha do
 * anime adicionado e a prévia AniList/TMDB (layout unificado).
 * Sem registros, mostra o vazio honesto.
 */
export function AnimeEntryCards({
  locale,
  entries,
  activeProfileId,
}: {
  locale: Locale;
  entries: AnimeEntryCardData[];
  activeProfileId: string | null;
}) {
  const t = translator(locale);
  const otherEntries = entries.filter(
    (entry) => entry.profileId !== activeProfileId,
  );
  return (
    <section className="anime-detail-entries">
      <header>
        <p className="profile-kicker">{t("detail.entriesKicker")}</p>
        <h2>{t("detail.whatWeThought")}</h2>
      </header>
      {entries.length ? (
        entries.map((entry) => {
          const isActive = entry.profileId === activeProfileId;
          return (
            <article className="anime-entry-card" key={entry.key}>
              <span
                className="anime-entry-avatar"
                style={{ background: entry.profileColor }}
              >
                {entry.profileAvatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- avatar pode ser data URL
                  <img
                    src={entry.profileAvatarUrl}
                    alt=""
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      borderRadius: "inherit",
                    }}
                  />
                ) : (
                  entry.profileName.slice(0, 1)
                )}
              </span>
              <div className="anime-entry-copy">
                <strong>
                  {entry.profileName}
                  {isActive ? t("detail.activeSuffix") : ""}
                </strong>
                <small>
                  <span
                    className={`anime-entry-status ${statusColorClass(entry.status)}`}
                  >
                    {statusLabel(locale, entry.status)}
                  </span>
                  {entry.isFavorite ? ` · ${t("common.favorite")}` : ""}
                </small>
                {entry.startedAt && (
                  <small>
                    {t("common.start")}: {formatDate(locale, entry.startedAt)}
                  </small>
                )}
                {entry.completedAt && (
                  <small>
                    {t("common.completion")}:{" "}
                    {formatDate(locale, entry.completedAt)}
                  </small>
                )}
                {entry.review && <p>{entry.review}</p>}
              </div>
              {entry.rating !== null && (
                <strong className="anime-entry-rating">
                  <Star size={15} fill="currentColor" />{" "}
                  {formatRating(locale, ratingToStars(entry.rating))} / 5
                </strong>
              )}
            </article>
          );
        })
      ) : (
        <p className="anime-entry-empty">{t("detail.noEntries")}</p>
      )}
      {activeProfileId && otherEntries.length === 0 && entries.length > 0 && (
        <p className="anime-entry-empty">{t("detail.noOtherEntries")}</p>
      )}
    </section>
  );
}
