import Image from "next/image";
import Link from "next/link";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Heart,
  Star,
  Tv,
} from "lucide-react";
import { resolveAnimePosterUrl } from "@/lib/tmdb-image";
import {
  formatNumber,
  formatRating,
  intlLocale,
  translator,
  type Locale,
  type Translator,
} from "@/lib/i18n";
import type {
  MonthlyRetrospective,
  RetrospectiveAnimeRef,
} from "@/lib/retrospective-server";

/**
 * Retrospectiva mensal (Fase 4, frente B) — só exibição na página,
 * sem imagem compartilhável/link/QR (decisão: sem compartilhamento).
 * Textos centralizados para a tradução da frente C (i18n).
 */

/** Nome do mês conforme o idioma (Intl), capitalizado. */
function monthName(locale: Locale, month: number): string {
  const label = new Intl.DateTimeFormat(intlLocale(locale), {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2024, month - 1, 1)));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

function deltaLabel(t: Translator, current: number, previous: number, format: (n: number) => string) {
  if (previous === 0) {
    return current === 0 ? t("retro.same") : t("retro.noBase");
  }
  const diff = current - previous;
  if (diff === 0) return t("retro.same");
  const percent = Math.round((diff / previous) * 100);
  const sign = diff > 0 ? "+" : "−";
  return `${sign}${format(Math.abs(diff))} (${sign}${Math.abs(percent)}%)`;
}

function PosterCard({
  anime,
  badge,
  rating,
  locale,
}: {
  anime: RetrospectiveAnimeRef;
  badge?: string;
  rating?: number;
  locale: Locale;
}) {
  const t = translator(locale);
  const posterUrl = resolveAnimePosterUrl(anime);
  return (
    <Link href={`/anime/${anime.id}`} style={{ display: "block", minWidth: 0 }}>
      <span
        style={{
          position: "relative",
          display: "grid",
          placeItems: "center",
          aspectRatio: "2 / 3",
          overflow: "hidden",
          borderRadius: 9,
          border: "1px solid var(--line)",
          background: "var(--bg-soft)",
          color: "var(--ink-dim)",
          fontSize: 11,
        }}
      >
        {posterUrl ? (
          <Image
            src={posterUrl}
            alt=""
            fill
            sizes="170px"
            unoptimized
            style={{ objectFit: "cover" }}
          />
        ) : (
          t("common.noCover")
        )}
        {rating !== undefined ? (
          <span className="dashboard-rating">★ {formatRating(locale, rating)}</span>
        ) : null}
      </span>
      <strong
        style={{
          display: "block",
          marginTop: 8,
          fontSize: 12,
          fontWeight: 500,
          lineHeight: 1.35,
        }}
      >
        {anime.title}
      </strong>
      {badge ? (
        <small style={{ color: "var(--ink-dim)", fontSize: 10 }}>{badge}</small>
      ) : null}
    </Link>
  );
}

export function MonthlyRetrospectiveView({
  data,
  profileName,
  yearOptions,
  locale,
}: {
  data: MonthlyRetrospective;
  profileName: string;
  yearOptions: number[];
  locale: Locale;
}) {
  const t = translator(locale);
  const currentMonthName = monthName(locale, data.month);
  const previousMonthName = monthName(locale, data.previous.month);
  const monthNames = Array.from({ length: 12 }, (_, index) =>
    monthName(locale, index + 1),
  );
  const isEmpty =
    data.completed.length === 0 &&
    data.episodeCount === 0 &&
    data.ratingsCount === 0 &&
    data.favorites.length === 0;

  const prevLink = `/retrospective?ano=${data.previous.year}&mes=${data.previous.month}`;
  const nextYear = data.month === 12 ? data.year + 1 : data.year;
  const nextMonth = data.month === 12 ? 1 : data.month + 1;
  const nextLink = `/retrospective?ano=${nextYear}&mes=${nextMonth}`;

  const stats = [
    {
      icon: <Check aria-hidden />,
      label: t("retro.statsCompleted"),
      value: formatNumber(locale, data.completed.length),
    },
    {
      icon: <Tv aria-hidden />,
      label: t("retro.statsEpisodes"),
      value: formatNumber(locale, data.episodeCount),
    },
    {
      icon: <Clock3 aria-hidden />,
      label: t("retro.estimatedTime"),
      value: formatMinutes(data.estimatedMinutes),
    },
    {
      icon: <Star aria-hidden />,
      label: t("retro.averageRating"),
      value:
        data.averageRating !== null
          ? formatRating(locale, data.averageRating)
          : "—",
      note: data.ratingsCount
        ? t(data.ratingsCount === 1 ? "retro.ratingsBasisOne" : "retro.ratingsBasis", { count: data.ratingsCount })
        : undefined,
    },
    {
      icon: <CalendarDays aria-hidden />,
      label: t("retro.activeDays"),
      value: formatNumber(locale, data.activeDays),
    },
  ];

  const comparisons = [
    {
      label: t("retro.comparisonCompleted"),
      current: formatNumber(locale, data.completed.length),
      delta: deltaLabel(t, data.completed.length, data.previous.completedCount, (n) => formatNumber(locale, n)),
    },
    {
      label: t("retro.comparisonEpisodes"),
      current: formatNumber(locale, data.episodeCount),
      delta: deltaLabel(t, data.episodeCount, data.previous.episodeCount, (n) => formatNumber(locale, n)),
    },
    {
      label: t("retro.estimatedTime"),
      current: formatMinutes(data.estimatedMinutes),
      delta: deltaLabel(
        t,
        data.estimatedMinutes,
        data.previous.estimatedMinutes,
        formatMinutes,
      ),
    },
  ];

  const maxGenreTitles = Math.max(1, ...data.topGenres.map((g) => g.titles));

  return (
    <div>
      <form
        method="get"
        action="/retrospective"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          gap: 12,
          marginTop: 26,
        }}
      >
        <label style={{ display: "grid", gap: 6, fontSize: 11, color: "var(--ink-dim)" }}>
          {t("retro.month")}
          <select
            name="mes"
            defaultValue={data.month}
            className="library-sort"
            style={{
              minHeight: 42,
              padding: "0 10px",
              border: "1px solid var(--line)",
              borderRadius: 8,
              background: "var(--bg-elev)",
              color: "var(--ink)",
              fontSize: 13,
            }}
          >
            {monthNames.map((name, index) => (
              <option key={name} value={index + 1}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label style={{ display: "grid", gap: 6, fontSize: 11, color: "var(--ink-dim)" }}>
          {t("retro.year")}
          <select
            name="ano"
            defaultValue={data.year}
            style={{
              minHeight: 42,
              padding: "0 10px",
              border: "1px solid var(--line)",
              borderRadius: 8,
              background: "var(--bg-elev)",
              color: "var(--ink)",
              fontSize: 13,
            }}
          >
            {yearOptions.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          style={{
            minHeight: 42,
            padding: "0 16px",
            borderRadius: 8,
            border: "1px solid rgba(232,69,47,.4)",
            background: "rgba(232,69,47,.12)",
            color: "var(--brand-ink)",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {t("retro.view")}
        </button>
        <span style={{ display: "inline-flex", gap: 8, marginLeft: "auto" }}>
          <Link
            href={prevLink}
            aria-label={t("retro.previousMonth")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              minHeight: 42,
              padding: "0 12px",
              border: "1px solid var(--line)",
              borderRadius: 8,
              color: "var(--ink-muted)",
              fontSize: 12,
            }}
          >
            <ChevronLeft size={15} aria-hidden /> {previousMonthName}
          </Link>
          <Link
            href={nextLink}
            aria-label={t("retro.nextMonth")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              minHeight: 42,
              padding: "0 12px",
              border: "1px solid var(--line)",
              borderRadius: 8,
              color: "var(--ink-muted)",
              fontSize: 12,
            }}
          >
            {monthNames[nextMonth - 1]} <ChevronRight size={15} aria-hidden />
          </Link>
        </span>
      </form>

      <h2 style={{ marginTop: 34, fontSize: 20, fontWeight: 600 }}>
        {t("retro.monthOfYear", { month: currentMonthName, year: data.year, name: profileName })}
      </h2>

      {isEmpty ? (
        <div className="workspace-empty">
          <p>
            <strong style={{ color: "var(--ink)" }}>{t("retro.emptyTitle")}.</strong>{" "}
            {t("retro.emptyBody")}
          </p>
          <Link href="/discover">{t("common.exploreAnime")}</Link>
        </div>
      ) : (
        <>
          <section
            className="dashboard-stats"
            aria-label={t("retro.monthSummary")}
            style={{
              gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
              margin: "20px 0 8px",
            }}
          >
            {stats.map((stat) => (
              <article className="dashboard-stat" key={stat.label}>
                {stat.icon}
                <strong>{stat.value}</strong>
                <span>{stat.label}</span>
                {stat.note ? (
                  <span style={{ fontSize: 10 }}>{stat.note}</span>
                ) : null}
              </article>
            ))}
          </section>

          <section style={{ marginTop: 30 }}>
            <h3 style={{ fontSize: 15, fontWeight: 600 }}>
              {t("retro.comparisonTitle", { month: previousMonthName.toLowerCase(), year: data.previous.year })}
            </h3>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: 12,
                marginTop: 14,
              }}
            >
              {comparisons.map((row) => (
                <article
                  key={row.label}
                  style={{
                    padding: 16,
                    border: "1px solid var(--line)",
                    borderRadius: 10,
                    background: "rgba(255,255,255,.025)",
                  }}
                >
                  <p style={{ color: "var(--ink-muted)", fontSize: 11 }}>{row.label}</p>
                  <p style={{ marginTop: 6, fontSize: 20, fontWeight: 600 }}>
                    {row.current}
                  </p>
                  <p style={{ marginTop: 4, color: "var(--ink-dim)", fontSize: 11 }}>
                    {row.delta}
                  </p>
                </article>
              ))}
            </div>
          </section>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 28,
              marginTop: 36,
            }}
          >
            {data.bestRated ? (
              <section>
                <h3 style={{ fontSize: 15, fontWeight: 600 }}>
                  {t("retro.bestRated")}
                </h3>
                <p style={{ marginTop: 6, color: "var(--ink-dim)", fontSize: 11 }}>
                  {t("retro.bestRatedNote")}
                </p>
                <div style={{ maxWidth: 170, marginTop: 16 }}>
                  <PosterCard anime={data.bestRated} rating={data.bestRated.rating} locale={locale} />
                </div>
              </section>
            ) : null}

            {data.topGenres.length ? (
              <section>
                <h3 style={{ fontSize: 15, fontWeight: 600 }}>{t("retro.genres")}</h3>
                <p style={{ marginTop: 6, color: "var(--ink-dim)", fontSize: 11 }}>
                  {t("retro.genresNote")}
                </p>
                <ul
                  style={{
                    display: "grid",
                    gap: 10,
                    listStyle: "none",
                    margin: "16px 0 0",
                    padding: 0,
                  }}
                >
                  {data.topGenres.map((row) => (
                    <li key={row.genre} style={{ display: "grid", gap: 5 }}>
                      <span
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 12,
                          fontSize: 12,
                        }}
                      >
                        <span>{row.genre}</span>
                        <span style={{ color: "var(--ink-dim)" }}>
                          {t(row.titles === 1 ? "retro.titlesOne" : "retro.titles", { count: row.titles })}
                        </span>
                      </span>
                      <span
                        aria-hidden
                        style={{
                          height: 6,
                          overflow: "hidden",
                          borderRadius: 999,
                          background: "rgba(255,255,255,.09)",
                        }}
                      >
                        <span
                          style={{
                            display: "block",
                            width: "100%",
                            transform: `scaleX(${maxGenreTitles ? row.titles / maxGenreTitles : 0})`,
                            transformOrigin: "left",
                            height: "100%",
                            borderRadius: 999,
                            background: "var(--brand)",
                          }}
                        />
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section>
              <h3 style={{ fontSize: 15, fontWeight: 600 }}>{t("retro.tagsTitle")}</h3>
              {data.topTags.length ? (
                <ul
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 8,
                    listStyle: "none",
                    margin: "16px 0 0",
                    padding: 0,
                  }}
                >
                  {data.topTags.map((tag) => (
                    <li
                      key={tag.id}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 7,
                        padding: "6px 11px",
                        borderRadius: 999,
                        border: "1px solid var(--line-strong)",
                        fontSize: 12,
                      }}
                    >
                      <span
                        aria-hidden
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: "50%",
                          background: tag.color ?? "var(--ink-dim)",
                        }}
                      />
                      {tag.name}
                      <span style={{ color: "var(--ink-dim)", fontSize: 11 }}>
                        {t(tag.titles === 1 ? "retro.titlesOne" : "retro.titles", { count: tag.titles })}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p
                  style={{
                    marginTop: 12,
                    color: "var(--ink-muted)",
                    fontSize: 12,
                    lineHeight: 1.6,
                  }}
                >
                  {t("retro.tagsEmpty")}
                </p>
              )}
            </section>
          </div>

          {data.completed.length ? (
            <section style={{ marginTop: 38 }}>
              <h3 style={{ fontSize: 15, fontWeight: 600 }}>
                {t("retro.completedTitle")} ({formatNumber(locale, data.completed.length)})
              </h3>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
                  gap: 16,
                  marginTop: 16,
                }}
              >
                {data.completed.map((anime) => (
                  <PosterCard
                    key={anime.id}
                    anime={anime}
                    badge={t(anime.isMovie ? "common.movie" : "common.series")}
                    locale={locale}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {data.favorites.length ? (
            <section style={{ marginTop: 38 }}>
              <h3
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 15,
                  fontWeight: 600,
                }}
              >
                <Heart size={16} aria-hidden /> {t("retro.favoritesTitle")}
              </h3>
              <p style={{ marginTop: 6, color: "var(--ink-dim)", fontSize: 11 }}>
                {t("retro.favoritesNote")}
              </p>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
                  gap: 16,
                  marginTop: 16,
                }}
              >
                {data.favorites.map((anime) => (
                  <PosterCard key={anime.id} anime={anime} locale={locale} />
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}

      <p
        style={{
          marginTop: 38,
          color: "var(--ink-dim)",
          fontSize: 11,
          lineHeight: 1.7,
          maxWidth: 760,
        }}
      >
        {t("retro.methodology")}
        {data.durationsAssumed > 0 ? (
          <> {t(data.durationsAssumed === 1 ? "retro.assumedOne" : "retro.assumed", { count: data.durationsAssumed })}</>
        ) : null}
      </p>
    </div>
  );
}
