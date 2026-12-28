import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, Layers, Star } from "lucide-react";
import { AnilistError, getAnilistAnime, type AnilistAnime } from "@/lib/anilist";
import { normalizeAnilistAnime } from "@/lib/anime-catalog-service";
import { WorkspaceShell } from "@/components/workspace-shell";
import { AnimeDetailLayout } from "@/components/anime-detail-layout";
import { AnimeDetailEditor } from "@/components/anime-detail-editor";
import { AnimeEntryCards } from "@/components/anime-entry-cards";
import { DetailFloatingActions } from "@/components/detail-floating-actions";
import {
  dictionaryLabel,
  formatLabel,
  formatNumber,
  formatRating,
  translator,
} from "@/lib/i18n";
import { getLocale } from "@/lib/locale";
import { findTmdbMatchForAnilist } from "@/lib/anime-matching";
import {
  loadExistingRegistration,
  loadPreviewAccount,
} from "@/lib/preview-detail-server";

export const dynamic = "force-dynamic";

/**
 * Prévia AniList no layout unificado do detalhe (2026-12-27): mesmo
 * banner + sheet da ficha do anime adicionado, com o mesmo editor
 * (status já assisti/assistindo/quero assistir, 5 estrelas, review).
 * Fora da lista, salvar cria o registro; já na lista, edita o
 * existente. Sem sessão, mesmo layout com convite para entrar.
 */
export default async function AnilistAnimePreview({
  params,
}: {
  params: Promise<{ anilistId: string }>;
}) {
  const locale = await getLocale();
  const t = translator(locale);
  const account = await loadPreviewAccount();
  const shell = (node: ReactNode) =>
    account.state === "ok" ? (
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
  // regra da adição); sem match, fica a descrição do AniList.
  const tmdbMatch = await findTmdbMatchForAnilist({
    format: item.format,
    year: item.seasonYear,
    titles: [item.titleRomaji, item.titleEnglish, item.titleNative],
  }).catch(() => null);
  const synopsis = tmdbMatch?.overview ?? item.description;
  const original = item.titleNative ?? item.titleRomaji;
  const seasonLabel =
    item.season && item.seasonYear
      ? t("preview.seasonOfYear", {
          season: dictionaryLabel(locale, "season", item.season),
          year: item.seasonYear,
        })
      : item.seasonYear
        ? String(item.seasonYear)
        : null;
  const year = item.seasonYear ?? item.startDate?.getUTCFullYear() ?? null;

  const existing =
    account.state === "ok"
      ? await loadExistingRegistration(account, { anilistId })
      : null;

  const metadata: Array<[string, string]> = [
    ...(item.format
      ? [[t("detail.format"), formatLabel(locale, item.format)] as [string, string]]
      : []),
    ...(item.releaseStatus
      ? [
          [
            t("detail.release"),
            dictionaryLabel(locale, "release", item.releaseStatus),
          ] as [string, string],
        ]
      : []),
    ...(seasonLabel
      ? [[t("detail.season"), seasonLabel] as [string, string]]
      : []),
    ...(item.episodeCount != null
      ? [
          [t("detail.episodes"), formatNumber(locale, item.episodeCount)] as [
            string,
            string,
          ],
        ]
      : []),
    ...(item.durationMinutes != null
      ? [
          [
            t("detail.duration"),
            item.format === "MOVIE"
              ? `${item.durationMinutes} min`
              : t("detail.durationPerEpisode", { minutes: item.durationMinutes }),
          ] as [string, string],
        ]
      : []),
    ...(item.genres.length
      ? [[t("detail.genres"), item.genres.join(", ")] as [string, string]]
      : []),
    ...(item.studios.length
      ? [[t("detail.studios"), item.studios.join(", ")] as [string, string]]
      : []),
    ...(item.averageScore != null
      ? [
          [
            t("detail.anilistRating"),
            `${formatNumber(locale, item.averageScore)}/100`,
          ] as [string, string],
        ]
      : []),
  ];

  return shell(
    <AnimeDetailLayout
      locale={locale}
      bannerUrl={item.bannerImageUrl ?? item.coverImageUrl}
      posterUrl={item.coverImageUrl}
      title={item.displayTitle}
      kicker={
        <>
          {item.format ? formatLabel(locale, item.format) : "Anime"}
          {item.releaseStatus
            ? ` · ${dictionaryLabel(locale, "release", item.releaseStatus)}`
            : ""}
        </>
      }
      alternativeTitles={
        original && original !== item.displayTitle ? [original] : []
      }
      meta={
        <>
          <span>
            <CalendarDays size={15} />
            {seasonLabel ?? year ?? t("detail.unknownDate")}
          </span>
          {item.averageScore !== null && (
            <span>
              <Star size={15} />
              AniList {formatRating(locale, item.averageScore / 10)}
            </span>
          )}
          {item.episodeCount !== null && (
            <span>
              <Layers size={15} />
              {t(
                item.episodeCount === 1
                  ? "preview.episodes"
                  : "preview.episodesPlural",
                { count: item.episodeCount },
              )}
            </span>
          )}
        </>
      }
      floating={
        <DetailFloatingActions
          animeId={existing?.animeId ?? null}
          profileId={account.state === "ok" ? account.activeProfile.id : null}
          initialFavorite={existing?.activeIsFavorite ?? false}
        />
      }
      register={
        account.state === "ok" ? (
          existing ? (
            <AnimeDetailEditor
              animeId={existing.animeId}
              entries={existing.editorEntries}
              initialProfiles={account.profiles}
              activeProfileId={account.activeProfile.id}
            />
          ) : (
            <AnimeDetailEditor
              create={{ anilistId }}
              entries={[]}
              initialProfiles={account.profiles}
              activeProfileId={account.activeProfile.id}
            />
          )
        ) : (
          <div className="anime-detail-editor">
            <header>
              <p className="profile-kicker">{t("editor.kicker")}</p>
              <h2>{t("editor.titleAdd")}</h2>
            </header>
            <p className="anime-entry-empty">{t("preview.signInToMark")}</p>
            <Link href="/auth/sign-in" className="app-cta">
              {t("preview.signIn")}
            </Link>
          </div>
        )
      }
      synopsis={synopsis || t("preview.noSynopsis")}
      metadata={metadata}
    >
      <AnimeEntryCards
        locale={locale}
        entries={existing?.cards ?? []}
        activeProfileId={
          account.state === "ok" ? account.activeProfile.id : null
        }
      />
    </AnimeDetailLayout>,
  );
}
