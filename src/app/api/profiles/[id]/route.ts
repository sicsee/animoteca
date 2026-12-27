import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";

type Context = { params: Promise<{ id: string }> };

/**
 * Limites do perfil (Fase 3, frente C). Manter em sincronia com
 * src/app/api/profiles/route.ts e com
 * src/components/profile-image-upload.tsx (cliente).
 *
 * Avatar/banner são data URL recortada/comprimida no cliente e
 * guardada direto no banco — solução temporária sem storage de
 * arquivos. URL http(s) continua aceita por compatibilidade com
 * avatares antigos cadastrados por link. Enviar `null` remove a
 * imagem e volta ao padrão (inicial do nome / cor do perfil).
 */
const BIO_MAX_LENGTH = 280;
const AVATAR_MAX_DATA_URL_LENGTH = 350 * 1024;
const BANNER_MAX_DATA_URL_LENGTH = 700 * 1024;
const IMAGE_URL_MAX_LENGTH = 2048;
const DATA_IMAGE_PATTERN =
  /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

type ImageValidation =
  | { ok: true; value: string | null }
  | { ok: false; message: string };

function validateProfileImage(
  value: unknown,
  label: "avatar" | "banner",
  maxDataUrlLength: number,
): ImageValidation {
  const nome = label === "avatar" ? "O avatar" : "O banner";
  if (value === null || value === "") return { ok: true, value: null };
  if (typeof value !== "string") {
    return { ok: false, message: `${nome} enviado é inválido.` };
  }
  if (value.startsWith("data:")) {
    if (!DATA_IMAGE_PATTERN.test(value)) {
      return {
        ok: false,
        message: `${nome} deve ser uma imagem JPEG, PNG ou WebP válida.`,
      };
    }
    if (value.length > maxDataUrlLength) {
      const kb = Math.round(maxDataUrlLength / 1024);
      return {
        ok: false,
        message: `${nome} é muito grande (máximo de ${kb} KB após a compressão). Envie uma imagem menor.`,
      };
    }
    return { ok: true, value };
  }
  if (/^https?:\/\/\S+$/.test(value) && value.length <= IMAGE_URL_MAX_LENGTH) {
    return { ok: true, value };
  }
  return {
    ok: false,
    message: `${nome} deve ser um upload de imagem ou uma URL http(s) válida.`,
  };
}

async function currentUser() {
  const { data, error } = await auth.getSession();
  return error ? null : (data?.user ?? null);
}

export async function PATCH(request: Request, { params }: Context) {
  const user = await currentUser();
  if (!user)
    return NextResponse.json(
      { error: "UNAUTHENTICATED", message: "Sua sessão expirou. Entre novamente." },
      { status: 401 },
    );
  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Dados do perfil inválidos." },
      { status: 400 },
    );
  }

  const data: {
    name?: string;
    color?: string;
    avatarUrl?: string | null;
    bio?: string | null;
    bannerUrl?: string | null;
  } = {};

  if ("name" in body) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name)
      return NextResponse.json(
        { error: "NAME_REQUIRED", message: "Informe um nome para o perfil." },
        { status: 400 },
      );
    if (name.length > 40)
      return NextResponse.json(
        {
          error: "NAME_TOO_LONG",
          message: "O nome do perfil pode ter no máximo 40 caracteres.",
        },
        { status: 400 },
      );
    data.name = name;
  }
  if ("color" in body) {
    if (typeof body.color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(body.color))
      return NextResponse.json(
        { error: "INVALID_COLOR", message: "Escolha uma cor válida para o perfil." },
        { status: 400 },
      );
    data.color = body.color;
  }
  if ("bio" in body) {
    if (body.bio !== null && typeof body.bio !== "string")
      return NextResponse.json(
        { error: "INVALID_BIO", message: "A bio enviada é inválida." },
        { status: 400 },
      );
    const bio = typeof body.bio === "string" ? body.bio.trim() : "";
    if (bio.length > BIO_MAX_LENGTH)
      return NextResponse.json(
        {
          error: "INVALID_BIO",
          message: `A bio pode ter no máximo ${BIO_MAX_LENGTH} caracteres (a sua tem ${bio.length}).`,
        },
        { status: 400 },
      );
    data.bio = bio || null;
  }
  if ("avatarUrl" in body) {
    const avatar = validateProfileImage(
      body.avatarUrl,
      "avatar",
      AVATAR_MAX_DATA_URL_LENGTH,
    );
    if (!avatar.ok)
      return NextResponse.json(
        { error: "INVALID_AVATAR", message: avatar.message },
        { status: 400 },
      );
    data.avatarUrl = avatar.value;
  }
  if ("bannerUrl" in body) {
    const banner = validateProfileImage(
      body.bannerUrl,
      "banner",
      BANNER_MAX_DATA_URL_LENGTH,
    );
    if (!banner.ok)
      return NextResponse.json(
        { error: "INVALID_BANNER", message: banner.message },
        { status: 400 },
      );
    data.bannerUrl = banner.value;
  }
  if (!Object.keys(data).length)
    return NextResponse.json(
      { error: "NO_CHANGES", message: "Nenhuma alteração foi enviada." },
      { status: 400 },
    );

  // O filtro por userId garante que só perfis da própria conta mudam.
  const updated = await prisma.profile.updateMany({
    where: { id, userId: user.id },
    data,
  });
  if (!updated.count)
    return NextResponse.json(
      { error: "PROFILE_NOT_FOUND", message: "Perfil não encontrado nesta conta." },
      { status: 404 },
    );
  const profile = await prisma.profile.findFirst({
    where: { id, userId: user.id },
  });
  return NextResponse.json({ profile });
}

export async function DELETE(_request: Request, { params }: Context) {
  const user = await currentUser();
  if (!user)
    return NextResponse.json(
      { error: "UNAUTHENTICATED", message: "Sua sessão expirou. Entre novamente." },
      { status: 401 },
    );
  const { id } = await params;
  const deleted = await prisma.profile.deleteMany({
    where: { id, userId: user.id },
  });
  if (!deleted.count)
    return NextResponse.json(
      { error: "PROFILE_NOT_FOUND", message: "Perfil não encontrado nesta conta." },
      { status: 404 },
    );
  return new NextResponse(null, { status: 204 });
}
