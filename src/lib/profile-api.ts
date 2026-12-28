import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";

/**
 * Helpers de servidor das APIs por perfil (Fase 4, frente A): sessão
 * Neon Auth + propriedade do perfil, no mesmo padrão das rotas
 * existentes (401 UNAUTHENTICATED / 404 PROFILE_NOT_FOUND, mensagens
 * em português). Sem compartilhamento: um perfil só é acessível pela
 * conta dona dele.
 */

export async function sessionUser() {
  const { data, error } = await auth.getSession();
  return error ? null : (data?.user ?? null);
}

export function unauthenticated() {
  return NextResponse.json(
    { error: "UNAUTHENTICATED", message: "Sua sessão expirou. Entre novamente." },
    { status: 401 },
  );
}

export function profileNotFound() {
  return NextResponse.json(
    { error: "PROFILE_NOT_FOUND", message: "Perfil não encontrado nesta conta." },
    { status: 404 },
  );
}

export function invalidInput(message: string, error = "INVALID_INPUT") {
  return NextResponse.json({ error, message }, { status: 400 });
}

/**
 * Biblioteca única da conta (2026-12-27: lógica de perfis removida).
 * O registro interno continua na tabela profiles (schema compatível),
 * um por conta — o mais antigo, para onde os dados foram fundidos.
 * `profileId` legado é ignorado: a conta da sessão manda.
 */
export async function ownedProfile(userId: string, _profileId?: unknown) {
  const existing = await prisma.profile.findFirst({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (existing) return existing;
  try {
    return await prisma.profile.create({
      data: { userId, name: "Minha página", color: "#c8100a" },
      select: { id: true },
    });
  } catch {
    return prisma.profile.findFirst({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true } });
  }
}

/** Body JSON como objeto simples, ou null quando inválido/ausente. */
export async function jsonObjectBody(
  request: Request,
): Promise<Record<string, unknown> | null> {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  return body as Record<string, unknown>;
}

/** Violação de unicidade do Prisma (corrida entre checagem e escrita). */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}
