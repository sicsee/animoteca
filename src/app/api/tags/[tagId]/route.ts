import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  invalidInput,
  isUniqueViolation,
  jsonObjectBody,
  sessionUser,
  unauthenticated,
} from "@/lib/profile-api";
import {
  isTagColor,
  normalizeTagDisplayName,
  normalizeTagName,
  TAG_NAME_MAX_LENGTH,
} from "@/lib/profile-tags";

/**
 * Tag pessoal individual (Fase 4, frente A). Só o dono do perfil da tag
 * altera/exclui; tag de outra conta responde 404 (não vaza existência).
 *
 * PATCH  /api/tags/[tagId] { name?, color? } -> { tag: { id, name, color, usageCount } }
 * DELETE /api/tags/[tagId]                   -> 204 (ligações caem em cascade)
 */

type Context = { params: Promise<{ tagId: string }> };

function tagNotFound() {
  return NextResponse.json(
    { error: "TAG_NOT_FOUND", message: "Tag não encontrada nesta conta." },
    { status: 404 },
  );
}

export async function PATCH(request: Request, { params }: Context) {
  const user = await sessionUser();
  if (!user) return unauthenticated();
  const { tagId } = await params;
  const body = await jsonObjectBody(request);
  if (!body) return invalidInput("Dados da tag inválidos.");

  const current = await prisma.profileTag.findFirst({
    where: { id: tagId, profile: { userId: user.id } },
    select: { id: true, profileId: true, name: true, normalizedName: true },
  });
  if (!current) return tagNotFound();

  const data: { name?: string; normalizedName?: string; color?: string | null } =
    {};
  if ("name" in body) {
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
    const normalizedName = normalizeTagName(name);
    if (normalizedName !== current.normalizedName) {
      const clash = await prisma.profileTag.findUnique({
        where: {
          profileId_normalizedName: {
            profileId: current.profileId,
            normalizedName,
          },
        },
        select: { name: true },
      });
      if (clash) {
        return NextResponse.json(
          {
            error: "TAG_ALREADY_EXISTS",
            message: `Este perfil já tem uma tag chamada “${clash.name}”.`,
          },
          { status: 409 },
        );
      }
    }
    data.name = name;
    data.normalizedName = normalizedName;
  }
  if ("color" in body) {
    if (body.color === null || body.color === "") {
      data.color = null;
    } else if (isTagColor(body.color)) {
      data.color = body.color.toLowerCase();
    } else {
      return invalidInput("Escolha uma cor válida para a tag.", "INVALID_COLOR");
    }
  }
  if (!Object.keys(data).length) {
    return invalidInput("Nenhuma alteração foi enviada.", "NO_CHANGES");
  }

  try {
    const tag = await prisma.profileTag.update({
      where: { id: current.id },
      data,
      select: {
        id: true,
        name: true,
        color: true,
        _count: { select: { entryTags: true } },
      },
    });
    return NextResponse.json({
      tag: {
        id: tag.id,
        name: tag.name,
        color: tag.color,
        usageCount: tag._count.entryTags,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return NextResponse.json(
        {
          error: "TAG_ALREADY_EXISTS",
          message: "Sua biblioteca já tem uma tag com esse nome.",
        },
        { status: 409 },
      );
    }
    throw error;
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  const user = await sessionUser();
  if (!user) return unauthenticated();
  const { tagId } = await params;
  // O filtro pelo dono do perfil garante que só tags da própria conta
  // somem; as ligações com entradas caem em cascade no banco.
  const deleted = await prisma.profileTag.deleteMany({
    where: { id: tagId, profile: { userId: user.id } },
  });
  if (!deleted.count) return tagNotFound();
  return new NextResponse(null, { status: 204 });
}
