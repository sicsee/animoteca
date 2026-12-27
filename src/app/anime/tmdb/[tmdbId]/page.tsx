import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, Star } from "lucide-react";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { getMovieDetails, getTvDetails } from "@/lib/tmdb";
import { tmdbImage } from "@/lib/tmdb-image";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  AnimePreviewActions,
  type AnimePreviewProfile,
  type AnimePreviewProfilesState,
} from "@/components/anime-preview-actions";
import { formatRating, translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";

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

export default async function TmdbAnimePreview({
  params,
  searchParams,
}: {
  params: Promise<{ tmdbId: string }>;
  searchParams: Promise<{ kind?: string }>;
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

  return shell(
    <section className="anime-preview">
      <Link href="/discover" className="anime-preview-back">
        <ArrowLeft size={16} /> {t("preview.backDiscover")}
      </Link>
      <div className="anime-preview-hero">
        {item.backdrop_path && (
          <Image src={tmdbImage(item.backdrop_path, "w780")!} alt="" fill unoptimized sizes="100vw" />
        )}
        <div className="anime-preview-shade" />
        <div className="anime-preview-content">
          <div className="anime-preview-poster">
            {item.poster_path && (
              <Image src={tmdbImage(item.poster_path)!} alt={title} fill unoptimized sizes="180px" />
            )}
          </div>
          <div>
            <p className="profile-kicker">{t(kind === "SERIES" ? "common.series" : "common.movie")}</p>
            <h1>{title}</h1>
            {original && original !== title && (
              <p className="anime-original-title">{original}</p>
            )}
            <div className="anime-detail-meta">
              <span>
                <CalendarDays size={15} />
                {date?.slice(0, 4) || "—"}
              </span>
              <span>
                <Star size={15} />
                {item.vote_average != null ? formatRating(locale, item.vote_average) : "—"} TMDB
              </span>
            </div>
          </div>
        </div>
      </div>
      {/* Formulário completo de cadastro abaixo do hero: dentro dele o
          painel estouraria a largura em telas menores. */}
      <AnimePreviewActions
        tmdbId={tmdbId}
        kind={kind}
        profiles={profiles}
        activeProfileId={activeProfileId}
        profilesState={profilesState}
      />
      <section className="anime-preview-overview">
        <p className="profile-kicker">{t("preview.synopsis")}</p>
        <p>{item.overview || t("preview.noSynopsis")}</p>
      </section>
    </section>,
  );
}
