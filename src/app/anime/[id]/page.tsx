import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { CalendarDays, Clapperboard, Star } from "lucide-react";
import { WorkspaceShell } from "@/components/workspace-shell";
import { AnimeDetailEditor } from "@/components/anime-detail-editor";
import { DetailFloatingActions } from "@/components/detail-floating-actions";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import {
  getAnilistAnimeExtras,
  type AnilistAnimeExtras,
} from "@/lib/anilist";
import {
  resolveAnimeBackdropUrl,
  resolveAnimePosterUrl,
} from "@/lib/tmdb-image";
import {
  dictionaryLabel,
  formatDate,
  formatLabel,
  formatNumber,
  formatRating,
  statusLabel,
  translator,
  type Locale,
} from "@/lib/i18n";
import { getLocale } from "@/lib/locale";

export const dynamic = "force-dynamic";

/** Cookie do perfil ativo (ver src/app/api/profiles/active/route.ts). */
const ACTIVE_PROFILE_COOKIE = "anime_plays_active_profile";

/** Tradução dos papéis de equipe mais comuns; o resto fica como veio. */
const STAFF_ROLE_LABELS: Record<string, string> = {
  Director: "Direção",
  "Original Creator": "Criação original",
  "Character Design": "Design de personagens",
  Music: "Música",
  "Series Composition": "Composição da série",
  Script: "Roteiro",
  Producer: "Produção",
  "Animation Director": "Direção de animação",
  "Chief Animation Director": "Direção-chefe de animação",
  "Art Director": "Direção de arte",
  "Sound Director": "Direção de som",
  "Theme Song Performance": "Tema musical",
};

function formatDatePtBr(
  value: Date | string | null | undefined,
  locale: Locale,
) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return formatDate(locale, date);
}

/** genres/tags/studios podem vir como lista de textos ou de objetos com nome. */
function toNameList(value: unknown): string[] {
  if (!Array.isArray(value))
    return typeof value === "string" && value ? [value] : [];
  return value.flatMap((item) => {
    if (typeof item === "string") return item ? [item] : [];
    if (
      item &&
      typeof item === "object" &&
      "name" in item &&
      typeof (item as { name?: unknown }).name === "string"
    ) {
      return [(item as { name: string }).name];
    }
    return [];
  });
}

export default async function AnimeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const locale = await getLocale();
  const t = translator(locale);
  const { data } = await auth.getSession();
  if (!data?.user) redirect("/auth/sign-in");
  const ownedProfile = { userId: data.user.id };
  const anime = await prisma.anime.findFirst({
    where: {
      id,
      OR: [
        { listEntries: { some: { profile: ownedProfile } } },
        { ratings: { some: { profile: ownedProfile } } },
      ],
    },
    include: {
      listEntries: { where: { profile: ownedProfile }, include: { profile: true } },
      ratings: { where: { profile: ownedProfile }, include: { profile: true } },
    },
  });
  if (!anime) notFound();

  // Perfil ativo (cookie) validado contra a conta; sem cookie ou com
  // cookie de outro usuário, tratamos como "nenhum perfil ativo".
  const activeProfileId = (await cookies()).get(ACTIVE_PROFILE_COOKIE)?.value;
  const activeProfile = activeProfileId
    ? await prisma.profile.findFirst({
        where: { id: activeProfileId, userId: data.user.id },
        select: { id: true, name: true, color: true, avatarUrl: true },
      })
    : null;

  // Relações/personagens/equipe vêm do AniList (cache de 30 min no
  // módulo). Título só-TMDB ou falha do AniList: ficha local normal,
  // sem essas seções.
  let extras: AnilistAnimeExtras | null = null;
  if (anime.anilistId != null) {
    try {
      extras = await getAnilistAnimeExtras(anime.anilistId);
    } catch {
      extras = null;
    }
  }

  const entries = anime.listEntries.map((entry) => {
    const rating = anime.ratings.find(
      (item) => item.profileId === entry.profileId,
    );
    return {
      profileId: entry.profileId,
      status: entry.status,
      rating: rating?.rating != null ? Number(rating.rating) : null,
      review: rating?.review ?? "",
      isFavorite: rating?.isFavorite ?? false,
      startedAt: entry.startedAt?.toISOString() ?? null,
      completedAt: entry.completedAt?.toISOString() ?? null,
    };
  });

  const backdropUrl = resolveAnimeBackdropUrl(anime);
  const posterUrl = resolveAnimePosterUrl(anime);
  const year = anime.releaseDate?.getFullYear() ?? anime.seasonYear ?? null;
  const alternativeTitles = [
    ...new Set(
      [
        anime.originalTitle,
        anime.titleRomaji,
        anime.titleEnglish,
        anime.titleNative,
      ].filter(
        (title): title is string => Boolean(title) && title !== anime.title,
      ),
    ),
  ];

  const seasonLabel = anime.season
    ? anime.seasonYear
      ? t("preview.seasonOfYear", { season: dictionaryLabel(locale, "season", String(anime.season)), year: anime.seasonYear })
      : dictionaryLabel(locale, "season", String(anime.season))
    : anime.seasonYear
      ? String(anime.seasonYear)
      : null;
  const genres = toNameList(anime.genres as unknown);
  const tags = toNameList(anime.tags as unknown).slice(0, 8);
  const studios = toNameList(anime.studios as unknown);

  const metadata: Array<[string, string]> = [
    ...(anime.format
      ? [
          [
            t("detail.format"),
            formatLabel(locale, String(anime.format)),
          ] as [string, string],
        ]
      : []),
    ...(anime.releaseStatus
      ? [
          [
            t("detail.release"),
            dictionaryLabel(locale, "release", String(anime.releaseStatus)),
          ] as [string, string],
        ]
      : []),
    ...(seasonLabel
      ? [[t("detail.season"), seasonLabel] as [string, string]]
      : []),
    ...(anime.episodeCount != null
      ? [[t("detail.episodes"), formatNumber(locale, anime.episodeCount)] as [string, string]]
      : []),
    ...(anime.durationMinutes != null
      ? [
          [
            t("detail.duration"),
            anime.kind === "MOVIE"
              ? `${anime.durationMinutes} min`
              : t("detail.durationPerEpisode", { minutes: anime.durationMinutes }),
          ] as [string, string],
        ]
      : []),
    ...(genres.length
      ? [[t("detail.genres"), genres.join(", ")] as [string, string]]
      : []),
    ...(studios.length
      ? [[t("detail.studios"), studios.join(", ")] as [string, string]]
      : []),
    ...(tags.length ? [["Tags", tags.join(", ")] as [string, string]] : []),
    ...(anime.averageScore != null
      ? [
          [t("detail.anilistRating"), `${formatNumber(locale, Number(anime.averageScore))}/100`] as [
            string,
            string,
          ],
        ]
      : []),
    ...(anime.popularity != null
      ? [
          [
            t("detail.anilistPopularity"),
            formatNumber(locale, Number(anime.popularity)),
          ] as [string, string],
        ]
      : []),
  ];

  const otherEntries = anime.listEntries.filter(
    (entry) => entry.profileId !== activeProfile?.id,
  );

  return (
    <WorkspaceShell>
      <div className="anime-detail-page">
        <section className="anime-detail-hero">
          {backdropUrl && (
            <Image
              src={backdropUrl}
              alt=""
              fill
              priority
              unoptimized
              sizes="100vw"
            />
          )}
          <div className="anime-detail-shade" />
          <DetailFloatingActions
            animeId={anime.id}
            profileId={activeProfile?.id ?? null}
            initialFavorite={
              anime.ratings.find((item) => item.profileId === activeProfile?.id)
                ?.isFavorite ?? false
            }
          />
          <div className="anime-detail-summary">
            <div className="anime-detail-poster">
              {posterUrl ? (
                <Image
                  src={posterUrl}
                  alt={anime.title}
                  fill
                  priority
                  unoptimized
                  sizes="180px"
                />
              ) : (
                <Clapperboard />
              )}
            </div>
            <div className="anime-detail-heading">
              <p className="profile-kicker">
                {t(anime.kind === "SERIES" ? "common.series" : "common.movie")} <span>·</span>{" "}
                {year ?? "—"}
              </p>
              <h1>{anime.title}</h1>
              {alternativeTitles.length > 0 && (
                <p className="anime-original-title">
                  {alternativeTitles.join(" · ")}
                </p>
              )}
              <div className="anime-detail-meta">
                <span>
                  <CalendarDays size={15} />
                  {year ?? t("detail.unknownDate")}
                </span>
                {anime.averageScore != null ? (
                  <span>
                    <Star size={15} />
                    AniList {formatRating(locale, Number(anime.averageScore) / 10)}
                  </span>
                ) : (
                  <span>
                    <Star size={15} />
                    Anime Plays
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>
        <div className="anime-detail-body anime-detail-sheet">
          {/* Editor de nota/status no topo da ficha (2026-12-27). */}
          <div id="seu-registro">
            <AnimeDetailEditor animeId={anime.id} entries={entries} />
          </div>
          <section className="anime-overview">
            <p className="profile-kicker">{t("detail.synopsis")}</p>
            <p>
              {anime.overview ||
                t("detail.noSynopsis")}
            </p>
            {metadata.length > 0 && (
              <div className="anime-detail-meta">
                {metadata.map(([label, value]) => (
                  <span key={label}>
                    <strong>{label}:</strong> {value}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="anime-detail-entries">
            <header>
              <p className="profile-kicker">{t("detail.entriesKicker")}</p>
              <h2>{t("detail.whatWeThought")}</h2>
            </header>
            {anime.listEntries.length ? (
              anime.listEntries.map((entry) => {
                const rating = anime.ratings.find(
                  (item) => item.profileId === entry.profileId,
                );
                const startedAt = formatDatePtBr(entry.startedAt, locale);
                const completedAt = formatDatePtBr(entry.completedAt, locale);
                const isActive = entry.profileId === activeProfile?.id;
                return (
                  <article className="anime-entry-card" key={entry.id}>
                    <span
                      className="anime-entry-avatar"
                      style={{ background: entry.profile.color }}
                    >
                      {entry.profile.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- avatar pode ser data URL
                        <img
                          src={entry.profile.avatarUrl}
                          alt=""
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                            borderRadius: "inherit",
                          }}
                        />
                      ) : (
                        entry.profile.name.slice(0, 1)
                      )}
                    </span>
                    <div className="anime-entry-copy">
                      <strong>
                        {entry.profile.name}
                        {isActive ? t("detail.activeSuffix") : ""}
                      </strong>
                      <small>
                        {statusLabel(locale, entry.status)}
                        {rating?.isFavorite ? ` · ${t("common.favorite")}` : ""}
                      </small>
                      {startedAt && <small>{t("common.start")}: {startedAt}</small>}
                      {completedAt && <small>{t("common.completion")}: {completedAt}</small>}
                      {rating?.review && <p>{rating.review}</p>}
                    </div>
                    {rating?.rating != null && (
                      <strong className="anime-entry-rating">
                        <Star size={15} fill="currentColor" />{" "}
                        {formatRating(locale, Number(rating.rating))}
                      </strong>
                    )}
                  </article>
                );
              })
            ) : (
              <p className="anime-entry-empty">
                {t("detail.noEntries")}
              </p>
            )}
            {activeProfile && otherEntries.length === 0 && anime.listEntries.length > 0 && (
              <p className="anime-entry-empty">
                {t("detail.noOtherEntries")}
              </p>
            )}
          </section>

          {extras && extras.relations.length > 0 && (
            <section className="anime-detail-entries">
              <header>
                <p className="profile-kicker">AniList</p>
                <h2>{t("detail.relations")}</h2>
              </header>
              <div className="detail-related-row">
                {extras.relations.map((relation) => (
                  <Link
                    key={relation.anilistId}
                    href={`/anime/anilist/${relation.anilistId}`}
                    className="detail-related-card"
                  >
                    <span
                      style={{
                        position: "relative",
                        display: "block",
                        aspectRatio: "2 / 3",
                        borderRadius: 10,
                        overflow: "hidden",
                        background: "rgba(127,127,127,0.25)",
                      }}
                    >
                      {relation.coverImageUrl && (
                        <Image
                          src={relation.coverImageUrl}
                          alt=""
                          fill
                          unoptimized
                          sizes="160px"
                          style={{ objectFit: "cover" }}
                        />
                      )}
                    </span>
                    <strong>{relation.displayTitle}</strong>
                    <small>
                      {dictionaryLabel(locale, "relation", relation.relationType)}
                      {relation.format
                        ? ` · ${formatLabel(locale, relation.format)}`
                        : ""}
                    </small>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {extras && extras.characters.length > 0 && (
            <section className="anime-detail-entries">
              <header>
                <p className="profile-kicker">AniList</p>
                <h2>{t("detail.mainCharacters")}</h2>
              </header>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
                  gap: 16,
                }}
              >
                {extras.characters.map((character) => (
                  <article key={character.id} style={{ display: "grid", gap: 6 }}>
                    <span
                      style={{
                        position: "relative",
                        display: "block",
                        aspectRatio: "2 / 3",
                        borderRadius: 10,
                        overflow: "hidden",
                        background: "rgba(127,127,127,0.25)",
                      }}
                    >
                      {character.imageUrl && (
                        <Image
                          src={character.imageUrl}
                          alt=""
                          fill
                          unoptimized
                          sizes="160px"
                          style={{ objectFit: "cover" }}
                        />
                      )}
                    </span>
                    <strong>{character.name}</strong>
                    <small>
                      {dictionaryLabel(locale, "character", character.role)}
                      {character.voiceActorName
                        ? ` · ${t("detail.voice", { name: character.voiceActorName })}`
                        : ""}
                    </small>
                  </article>
                ))}
              </div>
            </section>
          )}

          {extras && extras.staff.length > 0 && (
            <section className="anime-detail-entries">
              <header>
                <p className="profile-kicker">AniList</p>
                <h2>{t("detail.mainStaff")}</h2>
              </header>
              <div className="profile-recent-list">
                {extras.staff.map((member) => (
                  <div
                    key={`${member.id}-${member.role}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <span
                      style={{
                        position: "relative",
                        width: 44,
                        height: 44,
                        flex: "0 0 44px",
                        borderRadius: "50%",
                        overflow: "hidden",
                        background: "rgba(127,127,127,0.25)",
                        display: "grid",
                        placeItems: "center",
                        fontWeight: 700,
                      }}
                    >
                      {member.imageUrl ? (
                        <Image
                          src={member.imageUrl}
                          alt=""
                          fill
                          unoptimized
                          sizes="44px"
                          style={{ objectFit: "cover" }}
                        />
                      ) : (
                        member.name.slice(0, 1)
                      )}
                    </span>
                    <span>
                      <strong>{member.name}</strong>
                      <br />
                      <small>
                        {locale === "pt" ? STAFF_ROLE_LABELS[member.role] ?? member.role : member.role}
                      </small>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

        </div>
      </div>
    </WorkspaceShell>
  );
}
