import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { getProfilesWithActive } from "@/lib/active-profile-server";

/** Legado: não há troca de perfil; devolve a biblioteca única da conta. */
export async function POST() {
  const { data, error } = await auth.getSession();
  if (error || !data?.user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { active } = await getProfilesWithActive(data.user);
  return NextResponse.json({ profileId: active.id });
}
