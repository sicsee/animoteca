import "server-only";

import { getSessionUser } from "@/lib/session-server";
import { prisma } from "@/lib/db";

/**
 * Perfil ativo do tracker (2026-12-27): login cai direto no app, sem
 * tela de seleção no caminho. O perfil ativo é lembrado no cookie
 * `anime_plays_active_profile`; sem cookie válido usa o primeiro
 * perfil da conta; conta sem nenhum perfil ganha um perfil padrão
 * criado na hora (nome da conta), editável depois em /settings.
 * A seleção de perfis (/profiles) só aparece ao trocar de perfil.
 */

export const ACTIVE_PROFILE_COOKIE = "anime_plays_active_profile";

export type ActiveProfile = {
  id: string;
  name: string;
  color: string;
  avatarUrl: string | null;
  bio: string | null;
  bannerUrl: string | null;
  defaultAddStatus: string;
  defaultLibrarySort: string;
};

export type ActiveProfileState =
  | { state: "unauthenticated" }
  | { state: "no-profile" }
  | { state: "ok"; profile: ActiveProfile };

type SessionUser = { id: string; name?: string | null; email?: string | null };

const PROFILE_SELECT = {
  id: true,
  name: true,
  color: true,
  avatarUrl: true,
  bio: true,
  bannerUrl: true,
  defaultAddStatus: true,
  defaultLibrarySort: true,
} as const;

function defaultProfileName(user: SessionUser): string {
  const fromName = user.name?.trim();
  if (fromName) return fromName.slice(0, 40);
  const fromEmail = user.email?.split("@")[0]?.trim();
  if (fromEmail) return fromEmail.slice(0, 40);
  return "Meu perfil";
}

/**
 * Perfis da conta + qual está ativo (cookie válido, senão o primeiro).
 * Cria o perfil padrão se a conta ainda não tem nenhum — é o fluxo
 * mínimo do cadastro novo, que também cai direto na home.
 * `activeSource` diz de onde o ativo veio, para o cliente poder
 * respeitar um perfil salvo no aparelho quando ainda não há cookie.
 */
export async function getProfilesWithActive(user: SessionUser): Promise<{
  profiles: ActiveProfile[];
  active: ActiveProfile;
  activeSource: "cookie" | "first" | "created";
}> {
  let profiles = await prisma.profile.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: PROFILE_SELECT,
  });
  let created = false;
  if (!profiles.length) {
    try {
      await prisma.profile.create({
        data: { userId: user.id, name: defaultProfileName(user), color: "#c8100a" },
      });
      created = true;
    } catch {
      // Corrida com outra requisição criando ao mesmo tempo: relê abaixo.
    }
    profiles = await prisma.profile.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
      select: PROFILE_SELECT,
    });
  }
  if (!profiles.length) throw new Error("PROFILE_CREATE_FAILED");

  // Conta = uma biblioteca só: o registro mais antigo é a biblioteca
  // (dados dos demais perfis foram fundidos nele em 2026-12-27).
  return {
    profiles: [profiles[0]],
    active: profiles[0],
    activeSource: created ? "created" : "first",
  };
}

export async function getActiveProfile(): Promise<ActiveProfileState> {
  const user = await getSessionUser();
  if (!user) return { state: "unauthenticated" };
  try {
    const { active } = await getProfilesWithActive(user);
    return { state: "ok", profile: active };
  } catch {
    return { state: "no-profile" };
  }
}
