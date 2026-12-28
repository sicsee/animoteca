import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { getProfilesWithActive } from "@/lib/active-profile-server";

/**
 * Conta = uma biblioteca só (2026-12-27). Esta rota legada só devolve
 * a biblioteca única da conta; não cria perfis novos.
 */
export async function GET() {
  const { data, error } = await auth.getSession();
  if (error || !data?.user) return NextResponse.json({ error: "UNAUTHENTICATED", message: "Sua sessão expirou. Entre novamente." }, { status: 401 });
  const { profiles, active, activeSource } = await getProfilesWithActive(data.user);
  return NextResponse.json({ profiles, activeProfileId: active.id, activeSource });
}

export async function POST() {
  const { data, error } = await auth.getSession();
  if (error || !data?.user) return NextResponse.json({ error: "UNAUTHENTICATED", message: "Sua sessão expirou. Entre novamente." }, { status: 401 });
  const { active } = await getProfilesWithActive(data.user);
  return NextResponse.json({ profile: active });
}
