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
import { TAGS_PER_ENTRY_LIMIT } from "@/lib/profile-tags";

/**
 * Tags pessoais aplicadas a um anime (Fase 4, frente A).
 *
 * GET /api/anime/[animeId]/tags?profileId=
 *   -> { tags: [{ id, name, color }], hasEntry }
 *   (hasEntry=false e tags=[] quando o perfil ainda não tem registro;
 *   a UI usa isso para pedir o salvamento do registro antes de aplicar.)
 * PUT /api/anime/[animeId]/tags { profileId, tagIds: string[] }
 *   -> substitui o conjunto de tags da entrada; { tags: [{ id, name, color }] }
 *   A entrada precisa existir e todas as tags precisam ser do perfil.
 */

type Context = { params: Promise<{ animeId: string }> };

async function entryFor(profileId: string, animeId: string) {
  return prisma.animeListEntry.findUnique({
    where: { animeId_profileId: { animeId, profileId } },
    select: { id: true },
  });
}

export async function GET(request: Request, { params }: Context) {
  const user = await sessionUser();
  if (!user) return unauthenticated();
  const { animeId } = await params;
  const profileId = new URL(request.url).searchParams.get("profileId") ?? "";
  const profile = await ownedProfile(user.id, profileId);
  if (!profile) return profileNotFound();
  const anime = await prisma.anime.findUnique({
    where: { id: animeId },
    select: { id: true },
  });
  if (!anime) {
    return NextResponse.json(
      { error: "ANIME_NOT_FOUND", message: "Anime não encontrado." },
      { status: 404 },
    );
  }
  const entry = await entryFor(profileId, animeId);
  if (!entry) return NextResponse.json({ tags: [], hasEntry: false });
  const rows = await prisma.animeEntryTag.findMany({
    where: { entryId: entry.id },
    orderBy: { tag: { name: "asc" } },
    select: { tag: { select: { id: true, name: true, color: true } } },
  });
  return NextResponse.json({
    tags: rows.map((row) => row.tag),
    hasEntry: true,
  });
}

export async function PUT(request: Request, { params }: Context) {
  const user = await sessionUser();
  if (!user) return unauthenticated();
  const { animeId } = await params;
  const body = await jsonObjectBody(request);
  if (!body) return invalidInput("Dados das tags inválidos.");

  const profile = await ownedProfile(user.id, body.profileId);
  if (!profile) return profileNotFound();
  const profileId = profile.id;

  if (
    !Array.isArray(body.tagIds) ||
    body.tagIds.some((tagId) => typeof tagId !== "string" || !tagId)
  ) {
    return invalidInput("Informe as tags como uma lista de IDs.", "INVALID_TAGS");
  }
  const tagIds = [...new Set(body.tagIds as string[])];
  if (tagIds.length > TAGS_PER_ENTRY_LIMIT) {
    return invalidInput(
      `Um anime pode ter no máximo ${TAGS_PER_ENTRY_LIMIT} tags pessoais.`,
      "TOO_MANY_TAGS",
    );
  }

  const entry = await entryFor(profileId, animeId);
  if (!entry) {
    return NextResponse.json(
      {
        error: "ENTRY_NOT_FOUND",
        message:
          "Este perfil ainda não tem registro deste anime. Salve o registro antes de aplicar tags.",
      },
      { status: 404 },
    );
  }

  // Todas as tags precisam pertencer ao perfil (sem revelar tags alheias).
  const tags = tagIds.length
    ? await prisma.profileTag.findMany({
        where: { id: { in: tagIds }, profileId },
        orderBy: { name: "asc" },
        select: { id: true, name: true, color: true },
      })
    : [];
  if (tags.length !== tagIds.length) {
    return invalidInput(
      "Alguma tag enviada não pertence a este perfil.",
      "INVALID_TAGS",
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.animeEntryTag.deleteMany({ where: { entryId: entry.id } });
    if (tags.length) {
      await tx.animeEntryTag.createMany({
        data: tags.map((tag) => ({ entryId: entry.id, tagId: tag.id })),
      });
    }
  });
  return NextResponse.json({ tags });
}
