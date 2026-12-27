import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { WorkspaceShell } from "@/components/workspace-shell";
import { AnimeHistory, type HistoryEvent } from "@/components/anime-history";
import { formatRating, statusLabel, translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";

export async function generateMetadata() {
  return { title: translator(await getLocale())("history.title") };
}
export const dynamic = "force-dynamic";

/**
 * Histórico derivado dos dados existentes (sem tabela de eventos):
 * - AnimeListEntry.createdAt / startedAt / completedAt
 * - AnimeRating.updatedAt (nota, review e favorito; não há createdAt,
 *   então o evento é "avaliação atualizada", não "criada")
 * - AnimeTop10Item.createdAt (+ rank atual)
 * - EpisodeProgress.watchedAt, agrupado por dia + perfil + anime
 *
 * Tetos por consulta para não carregar a conta inteira; quando um teto é
 * atingido, a UI avisa que eventos mais antigos podem ter ficado de fora.
 */
const ENTRY_LIMIT = 200;
const RATING_LIMIT = 200;
const TOP10_LIMIT = 100;
const EPISODE_LIMIT = 600;
/** Início/conclusão no mesmo instante da criação viram um evento só. */
const SAME_MOMENT_MS = 2 * 60 * 1000;

const animeSelect = {
  id: true,
  title: true,
  posterPath: true,
  coverImageUrl: true,
} as const;

type AnimeRef = {
  id: string;
  title: string;
  posterPath: string | null;
  coverImageUrl: string | null;
};

function baseEvent(
  anime: AnimeRef,
  profile: { name: string; color: string },
): Pick<
  HistoryEvent,
  "animeId" | "animeTitle" | "posterPath" | "coverImageUrl" | "profileName" | "profileColor"
> {
  return {
    animeId: anime.id,
    animeTitle: anime.title,
    posterPath: anime.posterPath,
    coverImageUrl: anime.coverImageUrl,
    profileName: profile.name,
    profileColor: profile.color,
  };
}

function snippet(text: string, max = 160) {
  const clean = text.trim().replace(/\s+/g, " ");
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** "T1 E3–E5, E7 · T2 E1" a partir de temporada -> episódios assistidos no dia. */
function episodeRanges(bySeason: Map<number, number[]>) {
  const parts: string[] = [];
  for (const season of [...bySeason.keys()].sort((a, b) => a - b)) {
    const numbers = [...new Set(bySeason.get(season))].sort((a, b) => a - b);
    const ranges: string[] = [];
    let start = numbers[0];
    let previous = numbers[0];
    for (const number of numbers.slice(1)) {
      if (number === previous + 1) {
        previous = number;
      } else {
        ranges.push(start === previous ? `E${start}` : `E${start}–E${previous}`);
        start = previous = number;
      }
    }
    ranges.push(start === previous ? `E${start}` : `E${start}–E${previous}`);
    parts.push(`T${season} ${ranges.join(", ")}`);
  }
  return parts.join(" · ");
}

function dayKeySaoPaulo(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { perfis } = await searchParams;
  const locale = await getLocale();
  const t = translator(locale);
  const showAllProfiles = perfis === "todos";

  const { data } = await auth.getSession();
  if (!data?.user) redirect("/auth/sign-in");

  const profiles = await prisma.profile.findMany({
    where: { userId: data.user.id },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, color: true },
  });

  // Mesmo padrão do dashboard: cookie do perfil ativo, com fallback
  // para o primeiro perfil da conta (o WorkspaceShell também usa o
  // localStorage e manda para /profiles quando não há perfil válido).
  const requestedId = (await cookies()).get("anime_plays_active_profile")?.value;
  const activeProfile = profiles.find((profile) => profile.id === requestedId) ?? profiles[0];
  const scopedProfiles = showAllProfiles ? profiles : activeProfile ? [activeProfile] : [];
  const profileIds = scopedProfiles.map((profile) => profile.id);
  const profileById = new Map(scopedProfiles.map((profile) => [profile.id, profile]));

  const events: HistoryEvent[] = [];
  let truncated = false;

  if (profileIds.length) {
    const [entries, ratings, top10, progress] = await Promise.all([
      prisma.animeListEntry.findMany({
        where: { profileId: { in: profileIds } },
        orderBy: { createdAt: "desc" },
        take: ENTRY_LIMIT + 1,
        select: {
          id: true,
          profileId: true,
          status: true,
          startedAt: true,
          completedAt: true,
          createdAt: true,
          anime: { select: animeSelect },
        },
      }),
      prisma.animeRating.findMany({
        where: { profileId: { in: profileIds } },
        orderBy: { updatedAt: "desc" },
        take: RATING_LIMIT + 1,
        select: {
          id: true,
          profileId: true,
          rating: true,
          review: true,
          isFavorite: true,
          updatedAt: true,
          anime: { select: animeSelect },
        },
      }),
      prisma.animeTop10Item.findMany({
        where: { profileId: { in: profileIds } },
        orderBy: { createdAt: "desc" },
        take: TOP10_LIMIT + 1,
        select: {
          id: true,
          profileId: true,
          rank: true,
          createdAt: true,
          anime: { select: animeSelect },
        },
      }),
      prisma.episodeProgress.findMany({
        where: { profileId: { in: profileIds } },
        orderBy: { watchedAt: "desc" },
        take: EPISODE_LIMIT + 1,
        select: {
          profileId: true,
          watchedAt: true,
          episode: {
            select: {
              episodeNumber: true,
              season: {
                select: {
                  seasonNumber: true,
                  anime: { select: animeSelect },
                },
              },
            },
          },
        },
      }),
    ]);

    truncated =
      entries.length > ENTRY_LIMIT ||
      ratings.length > RATING_LIMIT ||
      top10.length > TOP10_LIMIT ||
      progress.length > EPISODE_LIMIT;

    for (const entry of entries.slice(0, ENTRY_LIMIT)) {
      const profile = profileById.get(entry.profileId);
      if (!profile) continue;
      const base = baseEvent(entry.anime, profile);
      const startedWithEntry =
        entry.startedAt !== null &&
        Math.abs(entry.startedAt.getTime() - entry.createdAt.getTime()) <= SAME_MOMENT_MS;
      const completedWithEntry =
        entry.completedAt !== null &&
        Math.abs(entry.completedAt.getTime() - entry.createdAt.getTime()) <= SAME_MOMENT_MS;

      const addedDetails = [t("history.currentStatus", { status: statusLabel(locale, entry.status) })];
      if (startedWithEntry) addedDetails.push(t("history.startedWhenAdded"));
      if (completedWithEntry) addedDetails.push(t("history.completedWhenAdded"));
      events.push({
        ...base,
        id: `entry-added-${entry.id}`,
        at: entry.createdAt.toISOString(),
        kind: "added",
        heading: t("history.added"),
        detail: addedDetails.join(" · "),
      });

      if (entry.startedAt && !startedWithEntry) {
        events.push({
          ...base,
          id: `entry-started-${entry.id}`,
          at: entry.startedAt.toISOString(),
          kind: "started",
          heading: t("history.started"),
        });
      }
      if (entry.completedAt && !completedWithEntry) {
        events.push({
          ...base,
          id: `entry-completed-${entry.id}`,
          at: entry.completedAt.toISOString(),
          kind: "completed",
          heading: t("history.completed"),
        });
      }
    }

    for (const rating of ratings.slice(0, RATING_LIMIT)) {
      const profile = profileById.get(rating.profileId);
      if (!profile) continue;
      const hasRating = rating.rating !== null;
      const hasReview = Boolean(rating.review?.trim());
      if (!hasRating && !hasReview && !rating.isFavorite) continue;
      const base = baseEvent(rating.anime, profile);
      const details: string[] = [];
      if (hasRating) details.push(t("history.ratingValue", { rating: formatRating(locale, Number(rating.rating)) }));
      if (rating.isFavorite) details.push(t("history.markedFavorite"));
      if (hasReview) details.push(`“${snippet(rating.review ?? "")}”`);
      events.push({
        ...base,
        id: `rating-${rating.id}`,
        at: rating.updatedAt.toISOString(),
        kind: !hasRating && !hasReview ? "favorite" : "rating",
        heading:
          !hasRating && !hasReview
            ? t("history.favorited")
            : hasReview
              ? t("history.ratingReviewUpdated")
              : t("history.ratingUpdated"),
        detail: details.join(" · "),
      });
    }

    for (const item of top10.slice(0, TOP10_LIMIT)) {
      const profile = profileById.get(item.profileId);
      if (!profile) continue;
      events.push({
        ...baseEvent(item.anime, profile),
        id: `top10-${item.id}`,
        at: item.createdAt.toISOString(),
        kind: "top10",
        heading: t("history.top10"),
        detail: t("history.currentPosition", { rank: item.rank }),
      });
    }

    // Episódios agrupados por dia (São Paulo) + perfil + anime.
    type EpisodeGroup = {
      anime: AnimeRef;
      profile: { name: string; color: string };
      latestAt: Date;
      count: number;
      bySeason: Map<number, number[]>;
    };
    const episodeGroups = new Map<string, EpisodeGroup>();
    for (const row of progress.slice(0, EPISODE_LIMIT)) {
      const profile = profileById.get(row.profileId);
      if (!profile) continue;
      const anime = row.episode.season.anime;
      const key = `${dayKeySaoPaulo(row.watchedAt)}:${row.profileId}:${anime.id}`;
      let group = episodeGroups.get(key);
      if (!group) {
        group = { anime, profile, latestAt: row.watchedAt, count: 0, bySeason: new Map() };
        episodeGroups.set(key, group);
      }
      group.count += 1;
      if (row.watchedAt > group.latestAt) group.latestAt = row.watchedAt;
      const seasonNumber = row.episode.season.seasonNumber;
      const list = group.bySeason.get(seasonNumber) ?? [];
      list.push(row.episode.episodeNumber);
      group.bySeason.set(seasonNumber, list);
    }
    for (const [key, group] of episodeGroups) {
      events.push({
        ...baseEvent(group.anime, group.profile),
        id: `episodes-${key}`,
        at: group.latestAt.toISOString(),
        kind: "episodes",
        heading:
          group.count === 1
            ? t("history.watchedOneEpisode")
            : t("history.watchedEpisodes", { count: group.count }),
        detail: episodeRanges(group.bySeason),
      });
    }

    events.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  }

  return (
    <WorkspaceShell>
      <section className="workspace-section">
        <p className="profile-kicker">Anime Plays</p>
        <h1>{t("history.title")}</h1>
        <p className="workspace-lead">
          {showAllProfiles
            ? t("history.allProfilesLead")
            : activeProfile
              ? t("history.profileLead", { name: activeProfile.name })
              : t("history.lead")}
        </p>

        {profiles.length > 1 ? (
          <nav
            className="library-tabs"
            aria-label={t("history.scope")}
            style={{ marginTop: 22 }}
          >
            <Link
              href="/history"
              aria-current={!showAllProfiles ? "page" : undefined}
              style={{
                display: "inline-flex",
                alignItems: "center",
                minHeight: 38,
                padding: "0 12px",
                borderRadius: 7,
                border: "1px solid transparent",
                fontSize: 12,
                ...(!showAllProfiles
                  ? {
                      borderColor: "rgba(232,69,47,.3)",
                      background: "rgba(232,69,47,.1)",
                      color: "var(--brand-ink)",
                    }
                  : { color: "var(--ink-muted)" }),
              }}
            >
              {t("history.activeProfile")}{activeProfile ? ` (${activeProfile.name})` : ""}
            </Link>
            <Link
              href="/history?perfis=todos"
              aria-current={showAllProfiles ? "page" : undefined}
              style={{
                display: "inline-flex",
                alignItems: "center",
                minHeight: 38,
                padding: "0 12px",
                borderRadius: 7,
                border: "1px solid transparent",
                fontSize: 12,
                ...(showAllProfiles
                  ? {
                      borderColor: "rgba(232,69,47,.3)",
                      background: "rgba(232,69,47,.1)",
                      color: "var(--brand-ink)",
                    }
                  : { color: "var(--ink-muted)" }),
              }}
            >
              {t("history.allAccountProfiles")}
            </Link>
          </nav>
        ) : null}

        {!profiles.length ? (
          <div className="workspace-empty">
            <p>{t("history.noProfile")}</p>
            <Link href="/profiles">{t("common.goProfiles")}</Link>
          </div>
        ) : (
          <AnimeHistory
            locale={locale}
            events={events}
            showProfile={showAllProfiles}
            truncatedNote={
              truncated
                ? t("history.truncated")
                : null
            }
          />
        )}
      </section>
    </WorkspaceShell>
  );
}
