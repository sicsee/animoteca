import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Bookmark,
  Check,
  Clapperboard,
  Heart,
  PauseCircle,
  PlayCircle,
  Star,
  XCircle,
} from "lucide-react";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { WorkspaceShell } from "@/components/workspace-shell";
import { ProfileTop10Manager } from "@/components/profile-top10-manager";
import { ProfileAccountActions } from "@/components/profile-account-actions";
import { resolveAnimePosterUrl } from "@/lib/tmdb-image";
import {
  ANIME_STATUS_ORDER,
  statusColorClass,
  type AnimeListStatusValue,
} from "@/lib/anime-status";
import {
  formatDate,
  formatNumber,
  formatRating,
  statusLabel,
  translator,
  type Locale,
} from "@/lib/i18n";
import { getLocale } from "@/lib/locale";
import { ratingToStars } from "@/lib/favorites";

export const dynamic = "force-dynamic";

const STATUS_ICONS: Record<AnimeListStatusValue, React.ReactNode> = {
  WATCHLIST: <Bookmark />,
  WATCHING: <PlayCircle />,
  PAUSED: <PauseCircle />,
  DROPPED: <XCircle />,
  COMPLETED: <Check />,
};

type ActivityItem = {
  key: string;
  animeId: string;
  animeTitle: string;
  posterUrl: string | null;
  status: AnimeListStatusValue | null;
  description: string;
  at: Date;
};

export default async function AccountPage() {
  const locale = await getLocale();
  const t = translator(locale);
  const { data } = await auth.getSession();
  if (!data?.user) redirect("/auth/sign-in");

  // Conta = uma biblioteca só: registro mais antigo da conta.
  const profile = await prisma.profile.findFirst({
    where: { userId: data.user.id },
    orderBy: { createdAt: "asc" },
    include: {
      listEntries: { include: { anime: true } },
      ratings: { orderBy: { updatedAt: "desc" }, include: { anime: true } },
      top10: { orderBy: { rank: "asc" }, include: { anime: true } },
    },
  });
  if (!profile) redirect("/app");

  const statusCounts = Object.fromEntries(
    ANIME_STATUS_ORDER.map((status) => [
      status,
      profile.listEntries.filter((entry) => entry.status === status).length,
    ]),
  ) as Record<AnimeListStatusValue, number>;

  const ratedValues = profile.ratings
    .map((item) => item.rating)
    .filter((rating): rating is NonNullable<typeof rating> => rating !== null);
  const averageRating = ratedValues.length
    ? (
        ratedValues.reduce((sum, value) => sum + Number(value), 0) /
        ratedValues.length
      ).toFixed(1)
    : "—";
  const favorites = profile.ratings.filter((item) => item.isFavorite);
  const pausedOrDropped = profile.listEntries.filter(
    (entry) => entry.status === "PAUSED" || entry.status === "DROPPED",
  );

  // Atividade recente derivada dos registros reais (sem tabela de
  // eventos): mudanças de status e avaliações/favoritos.
  const activity: ActivityItem[] = [
    ...profile.listEntries.map((entry) => ({
      key: `entry-${entry.id}`,
      animeId: entry.animeId,
      animeTitle: entry.anime.title,
      posterUrl: resolveAnimePosterUrl(entry.anime),
      status: entry.status,
      description: statusLabel(locale, entry.status),
      at: entry.updatedAt,
    })),
    ...profile.ratings.map((item) => ({
      key: `rating-${item.id}`,
      animeId: item.animeId,
      animeTitle: item.anime.title,
      posterUrl: resolveAnimePosterUrl(item.anime),
      status:
        profile.listEntries.find((entry) => entry.animeId === item.animeId)
          ?.status ?? null,
      description: [
        item.rating !== null
          ? t("profile.ratingValue", { rating: formatRating(locale, ratingToStars(Number(item.rating))) })
          : null,
        item.isFavorite ? t("common.favorite") : null,
        item.review ? t("profile.withReview") : null,
      ]
        .filter(Boolean)
        .join(" · ") || t("profile.ratingUpdated"),
      at: item.updatedAt,
    })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 8);

  return (
    <WorkspaceShell>
      <section className="profile-detail-page">
        <div
          className="profile-banner"
          aria-hidden={!profile.bannerUrl}
          style={{
            position: "relative",
            width: "100%",
            aspectRatio: "3 / 1",
            maxHeight: 320,
            borderRadius: 16,
            overflow: "hidden",
            background: profile.bannerUrl
              ? undefined
              : profile.color,
          }}
        >
          {profile.bannerUrl && (
            <Image
              src={profile.bannerUrl}
              alt={t("profile.bannerAlt", { name: profile.name })}
              fill
              unoptimized
              sizes="100vw"
              style={{ objectFit: "cover" }}
            />
          )}
        </div>

        <header className="profile-detail-hero">
          <span
            className="profile-detail-avatar"
            style={{ background: profile.color }}
          >
            {profile.avatarUrl ? (
              <Image
                src={profile.avatarUrl}
                alt=""
                width={92}
                height={92}
                unoptimized
              />
            ) : (
              profile.name.slice(0, 1).toUpperCase()
            )}
          </span>
          <div>
            <p className="profile-kicker">{t("profile.kicker")}</p>
            <h1>{profile.name}</h1>
            <p style={{ whiteSpace: "pre-wrap" }}>
              {profile.bio || t("profile.noBio")}
            </p>
          </div>
        </header>

        <ProfileAccountActions />

        <div className="profile-stat-grid">
          <Stat
            icon={<Clapperboard />}
            value={formatNumber(locale, profile.listEntries.length)}
            label={t("profile.inLibrary")}
          />
          {ANIME_STATUS_ORDER.map((status) => (
            <Stat
              key={status}
              icon={STATUS_ICONS[status]}
              value={formatNumber(locale, statusCounts[status])}
              label={statusLabel(locale, status)}
            />
          ))}
          <Stat icon={<Heart />} value={formatNumber(locale, favorites.length)} label={t("common.favorites")} />
          <Stat icon={<Star />} value={averageRating === "—" ? averageRating : `${formatRating(locale, ratingToStars(Number(averageRating)))} ★`} label={t("profile.averageRating")} />
        </div>

        {/* Destinos secundários (base 2026-12-27): fora do dock pílula,
            moram aqui no Perfil. */}
        <nav className="profile-more" aria-label={t("profile.more")}>
          <Link href="/watchlist">{t("nav.watchlist")}</Link>
          <Link href="/lists">{t("nav.lists")}</Link>
          <Link href="/history">{t("nav.history")}</Link>
          <Link href="/retrospective">{t("nav.retrospective")}</Link>
          <Link href="/settings">{t("nav.settings")}</Link>
        </nav>

        <ProfileTop10Manager profileId={profile.id} />

        <section className="profile-detail-section">
          <header>
            <p className="profile-kicker">{t("profile.personalSelection")}</p>
            <h2>{t("common.favorites")}</h2>
          </header>
          {favorites.length ? (
            <div className="dashboard-posters">
              {favorites.map((item) => (
                <AnimeLink key={item.id} anime={item.anime} />
              ))}
            </div>
          ) : (
            <p className="profile-empty">
              {t("profile.favoritesEmpty")}
            </p>
          )}
        </section>

        <section className="profile-detail-section">
          <header>
            <p className="profile-kicker">{t("profile.onHold")}</p>
            <h2>{t("profile.pausedAndDropped")}</h2>
          </header>
          {pausedOrDropped.length ? (
            <div className="profile-activity-list">
              {pausedOrDropped.map((entry) => {
                const posterUrl = resolveAnimePosterUrl(entry.anime);
                return (
                  <Link
                    href={`/anime/${entry.animeId}`}
                    key={entry.id}
                    className="profile-activity-card"
                  >
                    <span className="profile-activity-cover">
                      {posterUrl ? (
                        <Image src={posterUrl} alt="" fill sizes="56px" />
                      ) : (
                        <span aria-hidden="true">
                          {entry.anime.title.slice(0, 1)}
                        </span>
                      )}
                    </span>
                    <span className="profile-activity-info">
                      <b>{entry.anime.title}</b>
                      <span
                        className={`profile-activity-status ${statusColorClass(entry.status)}`}
                      >
                        {statusLabel(locale, entry.status)}
                      </span>
                      <small>
                        {[
                          entry.startedAt
                            ? `${t("common.start")}: ${formatDatePtBr(entry.startedAt, locale)}`
                            : null,
                          entry.completedAt
                            ? `${t("common.completion")}: ${formatDatePtBr(entry.completedAt, locale)}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") || t("profile.noDates")}
                      </small>
                    </span>
                  </Link>
                );
              })}
            </div>
          ) : (
            <p className="profile-empty">
              {t("profile.noPausedDropped")}
            </p>
          )}
        </section>

        <section className="profile-detail-section">
          <header>
            <p className="profile-kicker">{t("profile.activity")}</p>
            <h2>{t("profile.recentActivity")}</h2>
          </header>
          {activity.length ? (
            <div className="profile-activity-list">
              {activity.map((item) => (
                <Link
                  href={`/anime/${item.animeId}`}
                  key={item.key}
                  className="profile-activity-card"
                >
                  <span className="profile-activity-cover">
                    {item.posterUrl ? (
                      <Image src={item.posterUrl} alt="" fill sizes="56px" />
                    ) : (
                      <span aria-hidden="true">
                        {item.animeTitle.slice(0, 1)}
                      </span>
                    )}
                  </span>
                  <span className="profile-activity-info">
                    <b>{item.animeTitle}</b>
                    {item.status ? (
                      <span
                        className={`profile-activity-status ${statusColorClass(item.status)}`}
                      >
                        {statusLabel(locale, item.status)}
                      </span>
                    ) : null}
                    <small>
                      {item.description} · {formatDatePtBr(item.at, locale)}
                    </small>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="profile-empty">
              {t("profile.activityEmpty")}
            </p>
          )}
          <p>
            <Link href="/history">{t("profile.fullHistory")}</Link>
          </p>
        </section>
      </section>
    </WorkspaceShell>
  );
}

function Stat({
  icon,
  value,
  label,
}: {
  icon: React.ReactNode;
  value: string | number;
  label: string;
}) {
  return (
    <article className="profile-stat">
      <span>{icon}</span>
      <strong>{value}</strong>
      <small>{label}</small>
    </article>
  );
}

function formatDatePtBr(value: Date | null, locale: Locale) {
  return value ? formatDate(locale, value) : null;
}

function AnimeLink({
  anime,
}: {
  anime: {
    id: string;
    title: string;
    posterPath: string | null;
    coverImageUrl?: string | null;
  };
}) {
  const posterUrl = resolveAnimePosterUrl(anime);
  return (
    <Link href={`/anime/${anime.id}`} className="dashboard-poster">
      <div className="dashboard-poster-art">
        {posterUrl && (
          <Image src={posterUrl} alt="" fill sizes="150px" />
        )}
      </div>
      <strong>{anime.title}</strong>
    </Link>
  );
}
