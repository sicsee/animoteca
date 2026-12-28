import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import {
  isDevLanRequest,
  rewriteDevLanOrigin,
  rewriteDevLanResponseCookies,
} from "@/lib/auth/dev-lan-origin";

const middleware = auth.middleware({
  loginUrl: "/auth/sign-in",
  // Confirmar e-mail acontece sem sessão (a conta nova sai após o
  // cadastro), então a tela de verificação precisa ser pública.
  publicRoutes: ["/", "/auth/sign-in", "/auth/sign-up", "/auth/verify", "/auth/forgot-password"],
});

/**
 * Em dev pelo IP da LAN (celular), traduz Origin e cookies de
 * sessão do Neon Auth (ver src/lib/auth/dev-lan-origin.ts): sem
 * isso o login toma INVALID_ORIGIN e o cookie __Secure- é
 * descartado pelo navegador em HTTP, voltando sempre ao login.
 * Em produção é só o middleware do Neon Auth.
 */
export default async function proxy(request: NextRequest) {
  if (!isDevLanRequest(request)) return middleware(request);

  const rewritten = (await rewriteDevLanOrigin(request)) as NextRequest;
  const response = rewriteDevLanResponseCookies(
    await middleware(rewritten),
    request,
  );

  // Quando o middleware libera a rota, repassa os headers
  // traduzidos (cookie __Secure-*) para as páginas/APIs, senão o
  // getSession do servidor não enxerga a sessão vinda do celular.
  if (
    rewritten !== request &&
    response.headers.get("x-middleware-next") === "1"
  ) {
    const next = NextResponse.next({
      request: { headers: rewritten.headers },
    });
    response.headers.forEach((value, key) => {
      if (key !== "x-middleware-next" && key !== "set-cookie") {
        next.headers.set(key, value);
      }
    });
    for (const cookie of response.headers.getSetCookie()) {
      next.headers.append("set-cookie", cookie);
    }
    return next;
  }
  return response;
}

export const config = {
  // Assets públicos (logo.png, ícones, fontes, manifest) ficam fora do
  // middleware de auth: sem isso o otimizador do next/image busca
  // /logo.png sem cookie de sessão, recebe a tela de login em HTML e
  // responde 400 — a logo do header quebrava (2026-12-27).
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|woff|woff2|ttf|otf|txt|xml|webmanifest)$).*)",
  ],
};
