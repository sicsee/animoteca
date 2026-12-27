import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  invalidInput,
  jsonObjectBody,
  ownedProfile,
  profileNotFound,
  sessionUser,
  unauthenticated,
} from "@/lib/profile-api";
import { isSavedListSlug } from "@/lib/profile-tags";

/**
 * Listas editoriais salvas pelo perfil (Fase 4, frente A). Guarda só o
 * slug (padrão seguro a-z0-9-, sem depender do catálogo editorial da
 * frente B). Sem compartilhamento: só o perfil da própria conta.
 *
 * GET    /api/lists/saved?profileId=            -> { savedSlugs: string[] }
 * POST   /api/lists/saved { profileId, listSlug } -> salva (idempotente)
 * DELETE /api/lists/saved { profileId, listSlug } -> remove (idempotente)
 * POST/DELETE devolvem { listSlug, saved, savedSlugs } já atualizados.
 */

async function savedSlugs(profileId: string): Promise<string[]> {
  const rows = await prisma.savedAnimeList.findMany({
    where: { profileId },
    orderBy: { createdAt: "asc" },
    select: { listSlug: true },
  });
  return rows.map((row) => row.listSlug);
}

export async function GET(request: Request) {
  const user = await sessionUser();
  if (!user) return unauthenticated();
  const profileId = new URL(request.url).searchParams.get("profileId") ?? "";
  const profile = await ownedProfile(user.id, profileId);
  if (!profile) return profileNotFound();
  return NextResponse.json({ savedSlugs: await savedSlugs(profileId) });
}

/** profileId/listSlug do body; query string é aceita como reserva. */
async function readTarget(request: Request) {
  const body = await jsonObjectBody(request);
  const params = new URL(request.url).searchParams;
  return {
    profileId: body?.profileId ?? params.get("profileId") ?? "",
    listSlug: body?.listSlug ?? params.get("listSlug") ?? "",
  };
}

async function mutate(request: Request, save: boolean) {
  const user = await sessionUser();
  if (!user) return unauthenticated();
  const { profileId: rawProfileId, listSlug } = await readTarget(request);
  const profile = await ownedProfile(user.id, rawProfileId);
  if (!profile) return profileNotFound();
  if (!isSavedListSlug(listSlug)) {
    return invalidInput("Lista inválida.", "INVALID_LIST_SLUG");
  }
  const profileId = profile.id;
  if (save) {
    // Idempotente: salvar de novo a mesma lista não duplica nem erra.
    await prisma.savedAnimeList.upsert({
      where: { profileId_listSlug: { profileId, listSlug } },
      create: { profileId, listSlug },
      update: {},
    });
  } else {
    await prisma.savedAnimeList.deleteMany({ where: { profileId, listSlug } });
  }
  return NextResponse.json({
    listSlug,
    saved: save,
    savedSlugs: await savedSlugs(profileId),
  });
}

export async function POST(request: Request) {
  return mutate(request, true);
}

export async function DELETE(request: Request) {
  return mutate(request, false);
}
