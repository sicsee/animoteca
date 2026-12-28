import "server-only";

import { getSessionUser } from "@/lib/session-server";
import { prisma } from "@/lib/db";
import {
  getProfilesWithActive,
  type ActiveProfile,
} from "@/lib/active-profile-server";
import type { AnimeEntryCardData } from "@/components/anime-entry-cards";
import type { AnimeListStatusValue } from "@/lib/anime-status";

/**
 * Contexto da prévia AniList/TMDB no layout unificado do detalhe
 * (2026-12-27): sessão + perfis (ativo do cookie, primeiro ou padrão
 * criado — sem seleção no caminho) e, se o anime já existe na conta,
 * os registros dele para o sheet abrir como edição, igual à ficha
 * do adicionado. Sem sessão, a prévia mostra o mesmo layout com
 * convite para entrar no lugar do editor.
 */

export type PreviewAccount =
  | { state: "unauthenticated" }
  | {
      state: "ok";
      userId: string;
      profiles: ActiveProfile[];
      activeProfile: ActiveProfile;
    };

export async function loadPreviewAccount(): Promise<PreviewAccount> {
  const user = await getSessionUser();
  if (!user) return { state: "unauthenticated" };
  const { profiles, active } = await getProfilesWithActive(user);
  return { state: "ok", userId: user.id, profiles, activeProfile: active };
}

export type ExistingAnimeRegistration = {
  animeId: string;
  /** Registros por perfil, no formato do editor do detalhe. */
  editorEntries: Array<{
    profileId: string;
    status: AnimeListStatusValue;
    rating: number | null;
    review: string;
    isFavorite: boolean;
    startedAt: string | null;
    completedAt: string | null;
  }>;
  cards: AnimeEntryCardData[];
  activeIsFavorite: boolean;
};

/** Anime já na conta (por AniList ou TMDB+tipo), com registros dos perfis dela. */
export async function loadExistingRegistration(
  account: Extract<PreviewAccount, { state: "ok" }>,
  where: { anilistId: number } | { tmdbId: number; kind: "SERIES" | "MOVIE" },
): Promise<ExistingAnimeRegistration | null> {
  const ownedProfile = { userId: account.userId };
  const anime = await prisma.anime.findFirst({
    where: {
      ...where,
      OR: [
        { listEntries: { some: { profile: ownedProfile } } },
        { ratings: { some: { profile: ownedProfile } } },
      ],
    },
    select: {
      id: true,
      listEntries: {
        where: { profile: ownedProfile },
        include: { profile: true },
      },
      ratings: { where: { profile: ownedProfile } },
    },
  });
  if (!anime) return null;

  const editorEntries = anime.listEntries.map((entry) => {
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
  const cards: AnimeEntryCardData[] = anime.listEntries.map((entry) => {
    const rating = anime.ratings.find(
      (item) => item.profileId === entry.profileId,
    );
    return {
      key: entry.id,
      profileId: entry.profileId,
      profileName: entry.profile.name,
      profileColor: entry.profile.color,
      profileAvatarUrl: entry.profile.avatarUrl,
      status: entry.status,
      rating: rating?.rating != null ? Number(rating.rating) : null,
      review: rating?.review ?? null,
      isFavorite: rating?.isFavorite ?? false,
      startedAt: entry.startedAt,
      completedAt: entry.completedAt,
    };
  });
  return {
    animeId: anime.id,
    editorEntries,
    cards,
    activeIsFavorite:
      anime.ratings.find(
        (item) => item.profileId === account.activeProfile.id,
      )?.isFavorite ?? false,
  };
}
