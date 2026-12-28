/**
 * Perfil ativo no cliente (tracker, 2026-12-27): resolve sem passar
 * pela seleção de perfis. O servidor (/api/profiles) lembra o ativo
 * no cookie e cria o perfil padrão de conta nova; aqui só
 * sincronizamos o localStorage (legado) e, quando ainda não há
 * cookie, respeitamos o perfil salvo neste aparelho.
 */

export type ClientProfile = {
  id: string;
  name: string;
  color: string;
  avatarUrl: string | null;
};

export type ResolveActiveProfileResult =
  | { status: "ok"; profile: ClientProfile; profiles: ClientProfile[] }
  | { status: "unauthenticated" }
  | { status: "error" };

const STORAGE_KEY = "anime-plays-profile";

export async function resolveActiveProfile(): Promise<ResolveActiveProfileResult> {
  let response: Response;
  try {
    response = await fetch("/api/profiles", { cache: "no-store" });
  } catch {
    return { status: "error" };
  }
  if (response.status === 401) return { status: "unauthenticated" };
  if (!response.ok) return { status: "error" };

  const data = await response.json().catch(() => null);
  const profiles: ClientProfile[] = Array.isArray(data?.profiles) ? data.profiles : [];
  if (!profiles.length) return { status: "error" };

  const stored = localStorage.getItem(STORAGE_KEY);
  const storedProfile = profiles.find((profile) => profile.id === stored);
  const serverActive =
    profiles.find((profile) => profile.id === data?.activeProfileId) ?? profiles[0];

  // Sem cookie no servidor, o perfil salvo neste aparelho manda
  // (legado de antes do cookie); com cookie, ele é a memória oficial.
  const chosen =
    data?.activeSource !== "cookie" && storedProfile ? storedProfile : serverActive;

  localStorage.setItem(STORAGE_KEY, chosen.id);
  if (chosen.id !== data?.activeProfileId) {
    // Grava o cookie para as próximas visitas já caírem neste perfil.
    await fetch("/api/profiles/active", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profileId: chosen.id }),
    }).catch(() => null);
  }
  return { status: "ok", profile: chosen, profiles };
}
