import "server-only";

import { cookies } from "next/headers";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";

/**
 * Perfil ativo no servidor (Fase 4, frente B): mesmo padrão do
 * dashboard e do histórico — sessão Neon Auth, perfis da conta e o
 * cookie `anime_plays_active_profile`, com fallback para o primeiro
 * perfil. Diferença: em vez de redirecionar, devolve o estado para a
 * página mostrar uma mensagem honesta (sem sessão / sem perfil).
 */

export type ActiveProfileState =
  | { state: "unauthenticated" }
  | { state: "no-profile" }
  | {
      state: "ok";
      profile: {
        id: string;
        name: string;
        color: string;
        avatarUrl: string | null;
        bio: string | null;
        bannerUrl: string | null;
      };
    };

export async function getActiveProfile(): Promise<ActiveProfileState> {
  const { data, error } = await auth.getSession();
  if (error || !data?.user) return { state: "unauthenticated" };

  const profiles = await prisma.profile.findMany({
    where: { userId: data.user.id },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, color: true, avatarUrl: true, bio: true, bannerUrl: true },
  });
  if (!profiles.length) return { state: "no-profile" };

  const requestedId = (await cookies()).get(
    "anime_plays_active_profile",
  )?.value;
  const profile =
    profiles.find((candidate) => candidate.id === requestedId) ?? profiles[0];
  return { state: "ok", profile };
}
