import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { isDevLanRequest, trustedAuthOrigin } from "@/lib/auth/dev-lan-origin";
import { prisma } from "@/lib/db";

/**
 * POST /api/account/delete — exclui a própria conta.
 *
 * O endpoint delete-user do Neon Auth responde 404 neste projeto
 * (recurso não habilitado no servidor hospedado), então a exclusão é
 * feita aqui, sem migration:
 * 1. Exige sessão, confirmação digitando o e-mail da conta e a senha
 *    atual (verificada com um sign-in no Neon Auth).
 * 2. Apaga todos os perfis da conta; as cascades do schema levam
 *    entradas, notas, progresso, tags, Top 10 e listas salvas. O
 *    catálogo compartilhado de animes permanece (não é dado do
 *    usuário).
 * 3. Tenta apagar o usuário no Neon Auth. Se o servidor recusar
 *    (delete-user desabilitado), revoga todas as sessões e troca a
 *    senha por uma aleatória descartada, para as credenciais antigas
 *    não reabrirem uma conta vazia; a resposta diz honestamente que
 *    o registro de autenticação permaneceu (authUserDeleted: false)
 *    e só some de vez habilitando delete-user no Neon ou apagando
 *    pelo console.
 *
 * As chamadas ao Neon Auth são diretas (não via SDK server) porque o
 * SDK repassa o Origin da requisição recebida e descarta
 * fetchOptions: vindo do IP da LAN em dev, tudo tomaria
 * INVALID_ORIGIN. Aqui o Origin é o confiável (trustedAuthOrigin) e
 * os cookies da sessão são repassados quando o endpoint exige.
 */
async function neonAuthPost(
  request: Request,
  path: string,
  body: Record<string, unknown>,
  forwardCookies: boolean,
): Promise<{ status: number; ok: boolean }> {
  const base = process.env.NEON_AUTH_BASE_URL;
  if (!base) return { status: 0, ok: false };
  const url = new URL(path, base.endsWith("/") ? base : `${base}/`);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Origin: trustedAuthOrigin(request),
  };
  const cookie = request.headers.get("cookie");
  if (forwardCookies && cookie) headers.Cookie = cookie;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      cache: "no-store",
    });
    // Consome o corpo para liberar a conexão; o conteúdo não é usado
    // (e nunca deve vazar para a resposta/cliente).
    await response.text().catch(() => "");
    return { status: response.status, ok: response.ok };
  } catch {
    return { status: 0, ok: false };
  }
}

export async function POST(request: Request) {
  const { data, error } = await auth.getSession();
  if (error || !data?.user) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  const user = data.user;
  const email = typeof user.email === "string" ? user.email : null;
  if (!email) {
    return NextResponse.json({ error: "EMAIL_UNAVAILABLE" }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const password = typeof body?.password === "string" ? body.password : "";
  const confirmation =
    typeof body?.confirmation === "string" ? body.confirmation.trim() : "";
  if (!password || confirmation.toLowerCase() !== email.toLowerCase()) {
    return NextResponse.json(
      { error: "CONFIRMATION_MISMATCH" },
      { status: 400 },
    );
  }

  const signIn = await neonAuthPost(
    request,
    "sign-in/email",
    { email, password },
    false,
  );
  if (signIn.status === 401) {
    return NextResponse.json({ error: "INVALID_PASSWORD" }, { status: 403 });
  }
  if (!signIn.ok) {
    return NextResponse.json(
      { error: "AUTH_UNAVAILABLE" },
      { status: 502 },
    );
  }

  const deletedProfiles = await prisma.profile.deleteMany({
    where: { userId: user.id },
  });

  let authUserDeleted = false;
  let authLocked = false;
  const deletion = await neonAuthPost(
    request,
    "delete-user",
    { password },
    true,
  );
  if (deletion.ok) {
    authUserDeleted = true;
  } else {
    // Sem delete-user no servidor: tranca a conta (senha aleatória
    // descartada + sessões revogadas) para ela não ser reaberta
    // vazia com as credenciais antigas.
    const scrambled = await neonAuthPost(
      request,
      "change-password",
      {
        currentPassword: password,
        newPassword: `${randomUUID()}-${randomUUID()}`,
        revokeOtherSessions: true,
      },
      true,
    );
    await neonAuthPost(request, "revoke-sessions", {}, true);
    authLocked = scrambled.ok;
  }

  const response = NextResponse.json({
    deleted: true,
    deletedProfiles: deletedProfiles.count,
    authUserDeleted,
    authLocked,
  });
  response.cookies.set("anime_plays_active_profile", "", {
    path: "/",
    maxAge: 0,
  });
  // Limpa os cookies de sessão do Neon Auth: sem isso o cookie de
  // cache de sessão (session_data, TTL de minutos) continua
  // respondendo get-session mesmo com as sessões revogadas.
  const cookieNames = new Set([
    "__Secure-neon-auth.session_token",
    "__Secure-neon-auth.local.session_data",
  ]);
  for (const pair of (request.headers.get("cookie") ?? "").split(";")) {
    const name = pair.split("=")[0]?.trim();
    if (name?.startsWith("__Secure-neon-auth")) cookieNames.add(name);
    else if (name?.startsWith("neon-auth.")) cookieNames.add(`__Secure-${name}`);
  }
  // Em dev/LAN o navegador guarda os cookies sem o prefixo
  // __Secure- (ver dev-lan-origin.ts); limpa os dois nomes.
  const devLan = isDevLanRequest(request);
  if (devLan) {
    for (const name of [...cookieNames]) {
      cookieNames.add(name.replace(/^__Secure-/, ""));
    }
  }
  for (const name of cookieNames) {
    response.cookies.set(name, "", {
      path: "/",
      maxAge: 0,
      httpOnly: true,
      secure: !devLan || name.startsWith("__Secure-"),
      sameSite: "lax",
    });
  }
  return response;
}
