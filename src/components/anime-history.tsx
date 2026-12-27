import Image from "next/image";
import Link from "next/link";
import {
  BookmarkPlus,
  Check,
  Heart,
  Play,
  Star,
  Trophy,
  Tv,
} from "lucide-react";
import { resolveAnimePosterUrl } from "@/lib/tmdb-image";
import { intlLocale, translator, type Locale } from "@/lib/i18n";

export type HistoryEventKind =
  | "added"
  | "started"
  | "completed"
  | "rating"
  | "favorite"
  | "top10"
  | "episodes";

export type HistoryEvent = {
  id: string;
  /** Instante do evento (ISO). Para episódios agrupados, o mais recente do grupo. */
  at: string;
  kind: HistoryEventKind;
  heading: string;
  detail?: string;
  animeId: string;
  animeTitle: string;
  posterPath: string | null;
  coverImageUrl: string | null;
  profileName: string;
  profileColor: string;
};

const TIME_ZONE = "America/Sao_Paulo";

const KIND_ICONS: Record<HistoryEventKind, typeof Play> = {
  added: BookmarkPlus,
  started: Play,
  completed: Check,
  rating: Star,
  favorite: Heart,
  top10: Trophy,
  episodes: Tv,
};

/** Chave de dia (AAAA-MM-DD) no fuso de São Paulo, para agrupar sem depender do servidor. */
function dayKey(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function monthLabel(date: Date, locale: Locale) {
  const label = new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: TIME_ZONE,
    month: "long",
    year: "numeric",
  }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function dayLabel(date: Date, locale: Locale) {
  const label = new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: TIME_ZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function timeLabel(date: Date, locale: Locale) {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

type DayGroup = { key: string; label: string; events: HistoryEvent[] };
type MonthGroup = { key: string; label: string; days: DayGroup[] };

/** Agrupa eventos já ordenados (mais recentes primeiro) por mês e dia. */
function groupEvents(events: HistoryEvent[], locale: Locale): MonthGroup[] {
  const months: MonthGroup[] = [];
  for (const event of events) {
    const date = new Date(event.at);
    const day = dayKey(date);
    const month = day.slice(0, 7);
    let monthGroup = months[months.length - 1];
    if (!monthGroup || monthGroup.key !== month) {
      monthGroup = { key: month, label: monthLabel(date, locale), days: [] };
      months.push(monthGroup);
    }
    let dayGroup = monthGroup.days[monthGroup.days.length - 1];
    if (!dayGroup || dayGroup.key !== day) {
      dayGroup = { key: day, label: dayLabel(date, locale), events: [] };
      monthGroup.days.push(dayGroup);
    }
    dayGroup.events.push(event);
  }
  return months;
}

export function AnimeHistory({
  events,
  showProfile,
  truncatedNote,
  locale,
}: {
  locale: Locale;
  events: HistoryEvent[];
  /** Mostra o nome do perfil em cada evento (modo "todos os perfis"). */
  showProfile: boolean;
  /** Aviso quando alguma consulta atingiu o teto e eventos antigos ficaram de fora. */
  truncatedNote?: string | null;
}) {
  const t = translator(locale);
  if (!events.length) {
    return (
      <div className="workspace-empty">
        <p>{t("history.empty")}</p>
        <Link href="/discover">{t("common.exploreAnime")}</Link>
      </div>
    );
  }

  const months = groupEvents(events, locale);

  return (
    <div style={{ display: "grid", gap: 34, marginTop: 30 }}>
      {truncatedNote ? (
        <p className="catalog-state" role="note" style={{ textAlign: "left" }}>
          {truncatedNote}
        </p>
      ) : null}
      {months.map((month) => (
        <section key={month.key} aria-label={month.label}>
          <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 16 }}>{month.label}</h2>
          <div style={{ display: "grid", gap: 24 }}>
            {month.days.map((day) => (
              <section key={day.key} aria-label={day.label}>
                <h3
                  style={{
                    color: "var(--ink-muted)",
                    fontSize: 12,
                    fontWeight: 600,
                    letterSpacing: ".06em",
                    textTransform: "uppercase",
                    marginBottom: 10,
                  }}
                >
                  {day.label}
                </h3>
                <ol style={{ display: "grid", gap: 10, listStyle: "none", margin: 0, padding: 0 }}>
                  {day.events.map((event) => {
                    const Icon = KIND_ICONS[event.kind];
                    const posterUrl = resolveAnimePosterUrl(event);
                    const date = new Date(event.at);
                    return (
                      <li
                        key={event.id}
                        style={{
                          display: "flex",
                          gap: 14,
                          alignItems: "flex-start",
                          padding: 14,
                          border: "1px solid var(--line)",
                          borderRadius: 12,
                          background: "rgba(255,255,255,.025)",
                        }}
                      >
                        <Link
                          href={`/anime/${event.animeId}`}
                          aria-label={t("history.open", { title: event.animeTitle })}
                          style={{
                            position: "relative",
                            flex: "0 0 46px",
                            width: 46,
                            height: 68,
                            overflow: "hidden",
                            borderRadius: 7,
                            background: "var(--bg-soft)",
                            display: "grid",
                            placeItems: "center",
                            color: "var(--ink-dim)",
                            fontSize: 9,
                            textAlign: "center",
                          }}
                        >
                          {posterUrl ? (
                            <Image
                              src={posterUrl}
                              alt=""
                              fill
                              sizes="46px"
                              unoptimized
                              style={{ objectFit: "cover" }}
                            />
                          ) : (
                            t("common.noCover")
                          )}
                        </Link>
                        <div style={{ display: "grid", gap: 3, minWidth: 0, flex: 1 }}>
                          <p
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              alignItems: "center",
                              gap: 7,
                              fontSize: 13,
                            }}
                          >
                            <Icon size={15} aria-hidden />
                            <span>{event.heading}</span>
                            <Link href={`/anime/${event.animeId}`}>
                              <strong>{event.animeTitle}</strong>
                            </Link>
                          </p>
                          {event.detail ? (
                            <p
                              style={{
                                color: "var(--ink-muted)",
                                fontSize: 12,
                                lineHeight: 1.55,
                                overflowWrap: "anywhere",
                              }}
                            >
                              {event.detail}
                            </p>
                          ) : null}
                          <p style={{ color: "var(--ink-dim)", fontSize: 11 }}>
                            <time dateTime={event.at}>{timeLabel(date, locale)}</time>
                            {showProfile ? (
                              <>
                                {" · "}
                                <span
                                  aria-hidden
                                  style={{
                                    display: "inline-block",
                                    width: 8,
                                    height: 8,
                                    borderRadius: "50%",
                                    background: event.profileColor,
                                    marginRight: 5,
                                    verticalAlign: "middle",
                                  }}
                                />
                                {event.profileName}
                              </>
                            ) : null}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
