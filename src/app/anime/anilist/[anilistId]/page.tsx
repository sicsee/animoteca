import type { ReactNode } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, Clock3, Layers, Star } from "lucide-react";
import { AnilistError, getAnilistAnime, type AnilistAnime } from "@/lib/anilist";
import { normalizeAnilistAnime } from "@/lib/anime-catalog-service";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  AnimePreviewActions,
  type AnimePreviewProfile,
  type AnimePreviewProfilesState,
} from "@/components/anime-preview-actions";
import {
  dictionaryLabel,
  formatDate,
  formatLabel,
  translator,
} from "@/lib/i18n";
import { getLocale } from "@/lib/locale";
import { findTmdbMatchForAnilist } from "@/lib/anime-matching";

export const dynamic = "force-dynamic";

type PreviewProfiles = {
  profiles: AnimePreviewProfile[];
  activeProfileId: string | null;
  profilesState: AnimePreviewProfilesState;
};

/**
 * Perfis da conta para o cadastro conjunto, carregados no servidor a
 * partir da sessão Neon Auth. O perfil ativo vem do cookie gravado por
 * POST /api/profiles/active (validado contra os perfis da conta).
 * Sem sessão/perfis, a prévia degrada com mensagem e link (componente).
 */
async function loadPreviewProfiles(): Promise<PreviewProfiles> {
  const { data, error } = await auth.getSession();
  if (error || !data?.user) {
    return { profiles: [], activeProfileId: null, profilesState: "unauthenticated" };
  }
  try {
    const profiles: AnimePreviewProfile[] = await prisma.profile.findMany({
      where: { userId: data.user.id },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, color: true, avatarUrl: true },
    });
    if (profiles.length === 0) {
      return { profiles: [], activeProfileId: null, profilesState: "empty" };
    }
    const activeCookie = (await cookies()).get("anime_plays_active_profile")?.value;
    const activeProfileId = profiles.some((profile) => profile.id === activeCookie)
      ? (activeCookie as string)
      : null;
    return { profiles, activeProfileId, profilesState: "ok" };
  } catch {
    return { profiles: [], activeProfileId: null, profilesState: "error" };
  }
}

export default async function AnilistAnimePreview({
  params,
}: {
  params: Promise<{ anilistId: string }>;
}) {
  const locale = await getLocale();
  const t = translator(locale);
  const { profiles, activeProfileId, profilesState } = await loadPreviewProfiles();
  // O WorkspaceShell exige perfil ativo no navegador e redireciona para
  // /profiles; nos estados degradados a prévia aparece sem o shell, com a
  // mensagem e o link de login/perfis do componente de ações.
  const shell = (node: ReactNode) =>
    profilesState === "ok" ? (
      <WorkspaceShell>{node}</WorkspaceShell>
    ) : (
      <main>{node}</main>
    );
  const { anilistId: rawId } = await params;
  const anilistId = Number(rawId);
  if (!Number.isInteger(anilistId) || anilistId <= 0) notFound();

  let detail: AnilistAnime | null;
  try {
    detail = await getAnilistAnime(anilistId);
  } catch (error) {
    if (error instanceof AnilistError && error.status === 429) {
      return shell(
        <section className="anime-preview">
          <Link href="/discover" className="anime-preview-back">
            <ArrowLeft size={16} /> {t("preview.backDiscover")}
          </Link>
          <p className="catalog-state catalog-error" role="alert">
            {error.message}
          </p>
        </section>,
      );
    }
    notFound();
  }
  if (!detail) notFound();

  const item = normalizeAnilistAnime(detail, anilistId);
  // Sinopse em português quando há match confiável no TMDB (a mesma
  // regra da adição); sem match, fica a descrição do AniList. A busca
  // TMDB tem cache de 1 h no fetch e qualquer falha vira null.
  const tmdbMatch = await findTmdbMatchForAnilist({
    format: item.format,
    year: item.seasonYear,
    titles: [item.titleRomaji, item.titleEnglish, item.titleNative],
  }).catch(() => null);
  const synopsis = tmdbMatch?.overview ?? item.description;
  const original = item.titleNative ?? item.titleRomaji;
  const seasonLabel =
    item.season && item.seasonYear
      ? t("preview.seasonOfYear", { season: dictionaryLabel(locale, "season", item.season), year: item.seasonYear })
      : item.seasonYear
        ? String(item.seasonYear)
        : null;
  const nextAiringLabel = item.nextAiringAt
    ? formatDate(locale, item.nextAiringAt)
    : null;

  return shell(
    <section className="anime-preview">
      <Link href="/discover" className="anime-preview-back">
        <ArrowLeft size={16} /> {t("preview.backDiscover")}
      </Link>
      <div className="anime-preview-hero">
        {item.bannerImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.bannerImageUrl}
            alt=""
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        )}
        <div className="anime-preview-shade" />
        <div className="anime-preview-content">
          <div className="anime-preview-poster">
            {item.coverImageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.coverImageUrl}
                alt={item.displayTitle}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                }}
              />
            )}
          </div>
          <div>
            <p className="profile-kicker">
              {item.format ? formatLabel(locale, item.format) : "Anime"}
              {item.releaseStatus
                ? ` · ${dictionaryLabel(locale, "release", item.releaseStatus)}`
                : ""}
            </p>
            <h1>{item.displayTitle}</h1>
            {original && original !== item.displayTitle && (
              <p className="anime-original-title">{original}</p>
            )}
            <div className="anime-detail-meta">
              {seasonLabel && (
                <span>
                  <CalendarDays size={15} />
                  {seasonLabel}
                </span>
              )}
              {item.averageScore !== null && (
                <span>
                  <Star size={15} />
                  {item.averageScore}% AniList
                </span>
              )}
              {item.episodeCount !== null && (
                <span>
                  <Layers size={15} />
                  {t(item.episodeCount === 1 ? "preview.episodes" : "preview.episodesPlural", { count: item.episodeCount })}
                </span>
              )}
              {item.durationMinutes !== null && (
                <span>
                  <Clock3 size={15} />
                  {item.durationMinutes} min{item.format === "MOVIE" ? "" : "/ep"}
                </span>
              )}
              {item.nextAiringEpisodeNumber !== null && nextAiringLabel && (
                <span>
                  {t("preview.nextEpisode", { number: item.nextAiringEpisodeNumber, date: nextAiringLabel })}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
      {/* Formulário completo de cadastro abaixo do hero: dentro dele o
          painel estouraria a largura em telas menores. */}
      <AnimePreviewActions
        anilistId={item.anilistId}
        profiles={profiles}
        activeProfileId={activeProfileId}
        profilesState={profilesState}
      />
      <section className="anime-preview-overview">
        <p className="profile-kicker">{t("preview.synopsis")}</p>
        <p>{synopsis || t("preview.noSynopsis")}</p>
        {(item.genres.length > 0 || item.studios.length > 0) && (
          <p style={{ marginTop: 14, color: "var(--ink-dim)", fontSize: 12, lineHeight: 1.8 }}>
            {item.genres.length > 0 && <>{t("preview.genres", { genres: item.genres.join(", ") })}</>}
            {item.genres.length > 0 && item.studios.length > 0 && <br />}
            {item.studios.length > 0 && <>{t("preview.studio", { studios: item.studios.join(", ") })}</>}
          </p>
        )}
      </section>
    </section>,
  );
}
