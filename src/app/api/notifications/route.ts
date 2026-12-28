import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { getProfilesWithActive } from "@/lib/active-profile-server";
import { buildNotifications } from "@/lib/notifications-server";
import { getLocale } from "@/lib/locale";

/** Novidades do sino do header — buscado depois que a tela abre. */
export async function GET() {
  const { data, error } = await auth.getSession();
  if (error || !data?.user) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  const { active } = await getProfilesWithActive(data.user);
  const notifications = await buildNotifications(
    { id: active.id, userId: data.user.id },
    await getLocale(),
  );
  return NextResponse.json({ notifications });
}
