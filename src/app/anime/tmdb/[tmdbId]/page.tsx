import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, Star } from "lucide-react";
import { getMovieDetails, getTvDetails } from "@/lib/tmdb";
import { tmdbImage } from "@/lib/tmdb-image";
import { WorkspaceShell } from "@/components/workspace-shell";
import { AnimeDetailLayout } from "@/components/anime-detail-layout";
import { AnimeDetailEditor } from "@/components/anime-detail-editor";
import { AnimeEntryCards } from "@/components/anime-entry-cards";
import { DetailFloatingActions } from "@/components/detail-floating-actions";
import { formatRating, translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";
import {
  loadExistingRegistration,
  loadPreviewAccount,
} from "@/lib/preview-detail-server";

export const dynamic = "force-dynamic";

/**
 * Prévia TMDB no layout unificado do detalhe (2026-12-27): mesmo
 * banner + sheet da ficha do anime adicionado, com o mesmo editor
 * (status já assisti/assistindo/quero assistir, 5 estrelas, review).
 * Fora da lista, salvar cria o registro; já na lista, edita o
 * existente. Sem sessão, mesmo layout com convite para entrar.
 */
export default async function TmdbAnimePreview({
  params,
  searchParams,
}: {
  params: Promise<{ tmdbId: string }>;
  searchParams: Promise<{ kind?: string }>;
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
  const { tmdbId: rawId } = await params;
  const { kind: rawKind } = await searchParams;
  const tmdbId = Number(rawId);
  const kind = rawKind === "MOVIE" ? "MOVIE" : "SERIES";
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) notFound();

  let item: Awaited<ReturnType<typeof getMovieDetails>> | Awaited<ReturnType<typeof getTvDetails>>;
  try {
    item = kind === "MOVIE" ? await getMovieDetails(tmdbId) : await getTvDetails(tmdbId);
  } catch {
    notFound();
  }
  const title = "title" in item ? item.title : item.name;
  const original = "original_title" in item ? item.original_title : item.original_name;
  const date = "release_date" in item ? item.release_date : item.first_air_date;
  const year = date?.slice(0, 4) || null;
  const genres =
    "genres" in item && Array.isArray(item.genres)
      ? item.genres.map((genre) => genre.name).filter(Boolean)
      : [];

  const existing =
    account.state === "ok"
      ? await loadExistingRegistration(account, { tmdbId, kind })
      : null;

  const metadata: Array<[string, string]> = [
    ...(genres.length
      ? [[t("detail.genres"), genres.join(", ")] as [string, string]]
      : []),
    ...(item.vote_average != null
      ? [
          [
            "TMDB",
            `${formatRating(locale, item.vote_average)}/10`,
          ] as [string, string],
        ]
      : []),
  ];

  return shell(
    <AnimeDetailLayout
      locale={locale}
      bannerUrl={tmdbImage(item.backdrop_path, "w780")}
      posterUrl={tmdbImage(item.poster_path)}
      title={title}
      kicker={t(kind === "SERIES" ? "common.series" : "common.movie")}
      alternativeTitles={original && original !== title ? [original] : []}
      meta={
        <>
          <span>
            <CalendarDays size={15} />
            {year ?? t("detail.unknownDate")}
          </span>
          <span>
            <Star size={15} />
            {item.vote_average != null
              ? formatRating(locale, item.vote_average)
              : "—"}{" "}
            TMDB
          </span>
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
              create={{ tmdbId, kind }}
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
      synopsis={item.overview || t("preview.noSynopsis")}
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
