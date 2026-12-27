import { NextResponse } from "next/server";
import { isAnimeListStatus } from "@/lib/anime-status";
import { prisma } from "@/lib/db";
import {
  invalidInput,
  jsonObjectBody,
  ownedProfile,
  profileNotFound,
  sessionUser,
  unauthenticated,
} from "@/lib/profile-api";
import { isLibrarySortKey, isProfileLocale } from "@/lib/profile-tags";

/**
 * Preferências do perfil (Fase 4, frente A). Sem compartilhamento: só o
 * perfil da própria conta.
 *
 * GET /api/settings?profileId=
 *   -> { locale, soundsEnabled, defaultAddStatus, defaultLibrarySort }
 * PUT /api/settings { profileId, locale?, soundsEnabled?,
 *                     defaultAddStatus?, defaultLibrarySort? }
 *   -> mesmo formato do GET, já atualizado (atualização parcial).
 *
 * Validações: locale "pt"|"en"; defaultAddStatus é um AnimeListStatus;
 * defaultLibrarySort é uma ordenação real da biblioteca
 * ("recent"|"added"|"title"|"rating"|"year"|"progress").
 */

const SETTINGS_SELECT = {
  locale: true,
  soundsEnabled: true,
  defaultAddStatus: true,
  defaultLibrarySort: true,
} as const;

export async function GET(request: Request) {
  const user = await sessionUser();
  if (!user) return unauthenticated();
  const profileId = new URL(request.url).searchParams.get("profileId") ?? "";
  const profile = await ownedProfile(user.id, profileId);
  if (!profile) return profileNotFound();
  const settings = await prisma.profile.findUnique({
    where: { id: profileId },
    select: SETTINGS_SELECT,
  });
  if (!settings) return profileNotFound();
  return NextResponse.json(settings);
}

export async function PUT(request: Request) {
  const user = await sessionUser();
  if (!user) return unauthenticated();
  const body = await jsonObjectBody(request);
  if (!body) return invalidInput("Dados de configurações inválidos.");
  const profile = await ownedProfile(user.id, body.profileId);
  if (!profile) return profileNotFound();

  const data: {
    locale?: string;
    soundsEnabled?: boolean;
    defaultAddStatus?:
      | "WATCHLIST"
      | "WATCHING"
      | "PAUSED"
      | "DROPPED"
      | "COMPLETED";
    defaultLibrarySort?: string;
  } = {};
  if ("locale" in body) {
    if (!isProfileLocale(body.locale)) {
      return invalidInput(
        "Idioma inválido: escolha português ou inglês.",
        "INVALID_LOCALE",
      );
    }
    data.locale = body.locale;
  }
  if ("soundsEnabled" in body) {
    if (typeof body.soundsEnabled !== "boolean") {
      return invalidInput(
        "A preferência de sons deve ser verdadeira ou falsa.",
        "INVALID_SOUNDS",
      );
    }
    data.soundsEnabled = body.soundsEnabled;
  }
  if ("defaultAddStatus" in body) {
    if (!isAnimeListStatus(body.defaultAddStatus)) {
      return invalidInput("Status padrão inválido.", "INVALID_STATUS");
    }
    data.defaultAddStatus = body.defaultAddStatus;
  }
  if ("defaultLibrarySort" in body) {
    if (!isLibrarySortKey(body.defaultLibrarySort)) {
      return invalidInput(
        "Ordenação padrão inválida para a biblioteca.",
        "INVALID_SORT",
      );
    }
    data.defaultLibrarySort = body.defaultLibrarySort;
  }
  if (!Object.keys(data).length) {
    return invalidInput("Nenhuma alteração foi enviada.", "NO_CHANGES");
  }

  // O filtro por userId garante que só perfis da própria conta mudam.
  const updated = await prisma.profile.updateMany({
    where: { id: profile.id, userId: user.id },
    data,
  });
  if (!updated.count) return profileNotFound();
  const settings = await prisma.profile.findUnique({
    where: { id: profile.id },
    select: SETTINGS_SELECT,
  });
  if (!settings) return profileNotFound();
  return NextResponse.json(settings);
}
