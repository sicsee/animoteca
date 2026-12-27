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

/** Perfil somente se pertencer à conta da sessão; senão, null. */
export async function ownedProfile(userId: string, profileId: unknown) {
  if (typeof profileId !== "string" || !profileId) return null;
  return prisma.profile.findFirst({
    where: { id: profileId, userId },
    select: { id: true },
  });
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
