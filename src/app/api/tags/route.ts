import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  invalidInput,
  isUniqueViolation,
  jsonObjectBody,
  ownedProfile,
  profileNotFound,
  sessionUser,
  unauthenticated,
} from "@/lib/profile-api";
import {
  isTagColor,
  normalizeTagDisplayName,
  normalizeTagName,
  TAG_NAME_MAX_LENGTH,
  TAGS_PER_PROFILE_LIMIT,
} from "@/lib/profile-tags";

/**
 * Tags pessoais do perfil (Fase 4, frente A). Sem compartilhamento:
 * só o perfil da própria conta, validado em toda rota.
 *
 * GET  /api/tags?profileId=          -> { tags: [{ id, name, color, usageCount }] }
 * POST /api/tags { profileId, name, color? } -> 201 { tag: { id, name, color, usageCount } }
 */

export async function GET(request: Request) {
  const user = await sessionUser();
  if (!user) return unauthenticated();
  const profileId = new URL(request.url).searchParams.get("profileId") ?? "";
  const profile = await ownedProfile(user.id, profileId);
  if (!profile) return profileNotFound();

  const rows = await prisma.profileTag.findMany({
    where: { profileId },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      color: true,
      _count: { select: { entryTags: true } },
    },
  });
  return NextResponse.json({
    tags: rows.map((tag) => ({
      id: tag.id,
      name: tag.name,
      color: tag.color,
      usageCount: tag._count.entryTags,
    })),
  });
}

export async function POST(request: Request) {
  const user = await sessionUser();
  if (!user) return unauthenticated();
  const body = await jsonObjectBody(request);
  if (!body) return invalidInput("Dados da tag inválidos.");

  const profile = await ownedProfile(user.id, body.profileId);
  if (!profile) return profileNotFound();
  const profileId = profile.id;

  const name =
    typeof body.name === "string" ? normalizeTagDisplayName(body.name) : "";
  if (!name) {
    return invalidInput("Informe um nome para a tag.", "TAG_NAME_REQUIRED");
  }
  if (name.length > TAG_NAME_MAX_LENGTH) {
    return invalidInput(
      `O nome da tag pode ter no máximo ${TAG_NAME_MAX_LENGTH} caracteres.`,
      "TAG_NAME_TOO_LONG",
    );
  }
  let color: string | null = null;
  if (body.color !== undefined && body.color !== null && body.color !== "") {
    if (!isTagColor(body.color)) {
      return invalidInput("Escolha uma cor válida para a tag.", "INVALID_COLOR");
    }
    color = body.color.toLowerCase();
  }

  const normalizedName = normalizeTagName(name);
  const existing = await prisma.profileTag.findUnique({
    where: { profileId_normalizedName: { profileId, normalizedName } },
    select: { name: true },
  });
  if (existing) {
    return NextResponse.json(
      {
        error: "TAG_ALREADY_EXISTS",
        message: `Este perfil já tem uma tag chamada “${existing.name}”.`,
      },
      { status: 409 },
    );
  }
  const total = await prisma.profileTag.count({ where: { profileId } });
  if (total >= TAGS_PER_PROFILE_LIMIT) {
    return invalidInput(
      `Limite de ${TAGS_PER_PROFILE_LIMIT} tags por perfil atingido. Exclua uma tag para criar outra.`,
      "TAG_LIMIT_REACHED",
    );
  }

  try {
    const tag = await prisma.profileTag.create({
      data: { profileId, name, normalizedName, color },
      select: { id: true, name: true, color: true },
    });
    return NextResponse.json({ tag: { ...tag, usageCount: 0 } }, { status: 201 });
  } catch (error) {
    // Corrida: outra requisição criou a mesma tag entre a checagem e o insert.
    if (isUniqueViolation(error)) {
      return NextResponse.json(
        {
          error: "TAG_ALREADY_EXISTS",
          message: `Este perfil já tem uma tag chamada “${name}”.`,
        },
        { status: 409 },
      );
    }
    throw error;
  }
}
