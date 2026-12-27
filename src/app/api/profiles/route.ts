import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";

/**
 * Limites do perfil (Fase 3, frente C). Manter em sincronia com
 * src/app/api/profiles/[id]/route.ts e com
 * src/components/profile-image-upload.tsx (cliente).
 *
 * Avatar/banner são data URL recortada/comprimida no cliente e
 * guardada direto no banco — solução temporária sem storage de
 * arquivos. URL http(s) continua aceita por compatibilidade com
 * avatares antigos cadastrados por link.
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
  if (value === null || value === undefined || value === "") {
    return { ok: true, value: null };
  }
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

function validateBio(
  value: unknown,
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value !== "string") {
    return { ok: false, message: "A bio enviada é inválida." };
  }
  const bio = value.trim();
  if (bio.length > BIO_MAX_LENGTH) {
    return {
      ok: false,
      message: `A bio pode ter no máximo ${BIO_MAX_LENGTH} caracteres (a sua tem ${bio.length}).`,
    };
  }
  return { ok: true, value: bio || null };
}

async function currentUser() {
  const { data, error } = await auth.getSession();
  if (error || !data?.user) return null;
  return data.user;
}

export async function GET() {
  const user = await currentUser();
  if (!user)
    return NextResponse.json(
      { error: "UNAUTHENTICATED", message: "Sua sessão expirou. Entre novamente." },
      { status: 401 },
    );
  // Sem bannerUrl na listagem: a data URL do banner é pesada e a
  // tela de seleção de perfis não a usa.
  const profiles = await prisma.profile.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      userId: true,
      name: true,
      avatarUrl: true,
      bio: true,
      color: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  return NextResponse.json({ profiles });
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user)
    return NextResponse.json(
      { error: "UNAUTHENTICATED", message: "Sua sessão expirou. Entre novamente." },
      { status: 401 },
    );
  const body = await request.json().catch(() => null);
  const name =
    typeof body?.name === "string" ? body.name.trim().slice(0, 40) : "";
  const color =
    typeof body?.color === "string" && /^#[0-9a-fA-F]{6}$/.test(body.color)
      ? body.color
      : "#c8100a";
  if (!name)
    return NextResponse.json(
      { error: "NAME_REQUIRED", message: "Informe um nome para o perfil." },
      { status: 400 },
    );

  const bio = validateBio(body?.bio);
  if (!bio.ok)
    return NextResponse.json(
      { error: "INVALID_BIO", message: bio.message },
      { status: 400 },
    );
  const avatar = validateProfileImage(
    body?.avatarUrl,
    "avatar",
    AVATAR_MAX_DATA_URL_LENGTH,
  );
  if (!avatar.ok)
    return NextResponse.json(
      { error: "INVALID_AVATAR", message: avatar.message },
      { status: 400 },
    );
  const banner = validateProfileImage(
    body?.bannerUrl,
    "banner",
    BANNER_MAX_DATA_URL_LENGTH,
  );
  if (!banner.ok)
    return NextResponse.json(
      { error: "INVALID_BANNER", message: banner.message },
      { status: 400 },
    );

  const profile = await prisma.profile.create({
    data: {
      userId: user.id,
      name,
      color,
      bio: bio.value,
      avatarUrl: avatar.value,
      bannerUrl: banner.value,
    },
  });
  return NextResponse.json({ profile }, { status: 201 });
}
