import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { isDevLanRequest, trustedAuthOrigin } from "@/lib/auth/dev-lan-origin";
import { prisma } from "@/lib/db";

/**
 * POST /api/account/delete — exclui a própria conta POR COMPLETO:
 * dados do app E o usuário no Neon Auth. Conta excluída não pode
 * ressuscitar via "esqueci minha senha".
 *
 * Por que não é só chamar delete-user: na Neon Auth gerenciada
 * (Managed Better Auth) esse endpoint não existe (404) — o
 * `user.deleteUser.enabled` do Better Auth é config do servidor
 * hospedado e não há toggle no console para ligar. O caminho
 * suportado de apagar um usuário é a API da Neon:
 *   DELETE /projects/{id}/branches/{id}/auth/users/{auth_user_id}
 * com NEON_API_KEY. Sem a chave configurada, apagamos a linha do
 * usuário direto no schema `neon_auth` — ele mora no NOSSO banco
 * (docs da Neon: "It stores users in neon_auth.user"), e as FKs de
 * session/account/member/invitation são ON DELETE CASCADE.
 * Também removemos os códigos OTP pendentes do e-mail
 * (neon_auth.verification), senão um código antigo ainda valeria.
 *
 * Ordem (nunca meio-apagado silencioso):
 * 1. Sessão + confirmação digitando o e-mail + senha atual
 *    verificada com sign-in no Neon Auth.
 * 2. Apaga o usuário do Neon Auth PRIMEIRO. Se isso falhar,
 *    responde erro honesto e NADA do app é apagado.
 * 3. Apaga os perfis/dados do app (cascades do schema). Se isso
 *    falhar depois do login apagado, a conta já não ressuscita;
 *    a resposta sinaliza dataCleanupFailed.
 *
 * Nada de "trancar com senha aleatória": isso foi o bug de
 * 2026-12-28 — o redefinir senha por código furava a tranca e a
 * conta apagada voltava.
 *
 * As chamadas ao Neon Auth são diretas (não via SDK server) porque
 * o SDK repassa o Origin da requisição recebida: vindo do IP da
 * LAN em dev, tomaria INVALID_ORIGIN. Aqui o Origin é o confiável.
 */
async function neonAuthPost(
  request: Request,
  path: string,
  body: Record<string, unknown>,
): Promise<{ status: number; ok: boolean; code: string | null }> {
  const base = process.env.NEON_AUTH_BASE_URL;
  if (!base) return { status: 0, ok: false, code: null };
  const url = new URL(path, base.endsWith("/") ? base : `${base}/`);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: trustedAuthOrigin(request),
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const data = (await response.json().catch(() => null)) as {
      code?: unknown;
    } | null;
    return {
      status: response.status,
      ok: response.ok,
      code: typeof data?.code === "string" ? data.code : null,
    };
  } catch {
    return { status: 0, ok: false, code: null };
  }
}

/** Apaga o usuário na Neon Auth. true só se ele realmente sumiu. */
async function deleteAuthUser(userId: string, email: string): Promise<boolean> {
  const apiKey = process.env.NEON_API_KEY;
  const projectId = process.env.NEON_PROJECT_ID;
  const branchId = process.env.NEON_BRANCH_ID;
  if (apiKey && projectId && branchId) {
    try {
      const response = await fetch(
        `https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}/branches/${encodeURIComponent(branchId)}/auth/users/${encodeURIComponent(userId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${apiKey}` },
          cache: "no-store",
        },
      );
      await response.text().catch(() => "");
      // 404 = já não existe; para exclusão, é sucesso.
      if (response.ok || response.status === 404) return true;
      console.error(
        `[account/delete] Neon API recusou apagar usuário: HTTP ${response.status}`,
      );
      return false;
    } catch (error) {
      console.error("[account/delete] Neon API inacessível", error);
      return false;
    }
  }

  // Sem chave da API: o schema neon_auth fica no nosso banco.
  try {
    await prisma.$executeRaw`
      DELETE FROM neon_auth.verification
      WHERE identifier LIKE ${"%" + email}
    `;
    const deleted = await prisma.$executeRaw`
      DELETE FROM neon_auth."user" WHERE id = ${userId}
    `;
    if (deleted > 0) return true;
    // Linha já ausente (órfão de exclusão antiga): confirma e aceita.
    const remaining = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM neon_auth."user" WHERE id = ${userId}
    `;
    return (remaining[0]?.n ?? 1) === 0;
  } catch (error) {
    console.error("[account/delete] falha ao apagar neon_auth.user", error);
    return false;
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

  const signIn = await neonAuthPost(request, "sign-in/email", {
    email,
    password,
  });
  if (!signIn.ok) {
    // Só chama de senha incorreta quando a Neon diz exatamente isso;
    // qualquer outra falha é erro de autenticação, não do usuário.
    if (signIn.code === "INVALID_EMAIL_OR_PASSWORD") {
      return NextResponse.json({ error: "INVALID_PASSWORD" }, { status: 403 });
    }
    console.error(
      `[account/delete] verificação de senha falhou: HTTP ${signIn.status} ${signIn.code ?? ""}`,
    );
    return NextResponse.json({ error: "AUTH_UNAVAILABLE" }, { status: 502 });
  }

  // Login primeiro: se não der para apagar o usuário da Neon Auth,
  // nada é apagado e a resposta diz isso com todas as letras.
  const authUserDeleted = await deleteAuthUser(user.id, email);
  if (!authUserDeleted) {
    return NextResponse.json(
      { error: "AUTH_DELETE_FAILED" },
      { status: 502 },
    );
  }

  let deletedProfiles = 0;
  let dataCleanupFailed = false;
  try {
    const result = await prisma.profile.deleteMany({
      where: { userId: user.id },
    });
    deletedProfiles = result.count;
  } catch (cleanupError) {
    // O login já sumiu (sem ressurreição); dado órfão fica para
    // limpeza, sinalizado na resposta e no log.
    dataCleanupFailed = true;
    console.error(
      "[account/delete] login apagado, limpeza de dados falhou",
      cleanupError,
    );
  }

  const response = NextResponse.json({
    deleted: true,
    deletedProfiles,
    authUserDeleted: true,
    ...(dataCleanupFailed ? { dataCleanupFailed: true } : {}),
  });
  response.cookies.set("anime_plays_active_profile", "", {
    path: "/",
    maxAge: 0,
  });
  // Limpa os cookies de sessão do Neon Auth: sem isso o cookie de
  // cache de sessão (session_data, TTL de minutos) continua
  // respondendo get-session mesmo com o usuário apagado.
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
