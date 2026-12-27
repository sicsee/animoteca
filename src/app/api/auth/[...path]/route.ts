import { auth } from "@/lib/auth/server";
import { rewriteDevLanOrigin, rewriteDevLanResponseCookies } from "@/lib/auth/dev-lan-origin";

const handler = auth.handler();

type AuthHandler = typeof handler.GET;

/**
 * Proxy do Neon Auth. Em desenvolvimento, acessos pelo IP da LAN
 * (celular) têm o Origin reescrito para localhost antes do proxy,
 * senão o Neon Auth responde 403 INVALID_ORIGIN e o login pelo
 * celular não funciona. Em produção é passthrough (ver
 * src/lib/auth/dev-lan-origin.ts).
 */
function withDevLanOrigin(fn: AuthHandler): AuthHandler {
  return async (request, context) =>
    rewriteDevLanResponseCookies(
      await fn(await rewriteDevLanOrigin(request), context),
      request,
    );
}

export const GET = withDevLanOrigin(handler.GET);
export const POST = withDevLanOrigin(handler.POST);
export const PUT = withDevLanOrigin(handler.PUT);
export const PATCH = withDevLanOrigin(handler.PATCH);
export const DELETE = withDevLanOrigin(handler.DELETE);
