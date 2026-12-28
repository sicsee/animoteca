import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { getProfilesWithActive } from "@/lib/active-profile-server";
import { buildNotifications } from "@/lib/notifications-server";
import { getLocale } from "@/lib/locale";
import { prisma } from "@/lib/db";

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

/**
 * Limpar notificações (2026-12-28): grava as chaves atuais como
 * dispensadas na conta/biblioteca. As mesmas não voltam ao
 * recarregar; novidade nova (chave diferente) aparece.
 */
export async function POST(request: Request) {
  const { data, error } = await auth.getSession();
  if (error || !data?.user) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids)
    ? body.ids.filter(
        (id): id is string =>
          typeof id === "string" && /^[a-z]+-[A-Za-z0-9-]+$/.test(id) && id.length <= 120,
      )
    : [];
  if (!ids.length) {
    return NextResponse.json({ error: "NO_IDS" }, { status: 400 });
  }
  const { active } = await getProfilesWithActive(data.user);
  const current = await prisma.profile.findFirst({
    where: { id: active.id, userId: data.user.id },
    select: { dismissedNotificationKeys: true },
  });
  if (!current) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  const merged = [...new Set([...current.dismissedNotificationKeys, ...ids])].slice(-500);
  await prisma.profile.update({
    where: { id: active.id },
    data: { dismissedNotificationKeys: merged },
  });
  return NextResponse.json({ ok: true, cleared: ids.length });
}
