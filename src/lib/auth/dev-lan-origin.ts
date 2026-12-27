/**
 * Login pelo celular na rede local durante o desenvolvimento.
 *
 * O Neon Auth (Better Auth hospedado) valida o header Origin contra
 * as origens confiáveis do projeto e responde 403 INVALID_ORIGIN
 * para `http://192.168.x.x:3000`, então o login pelo IP da LAN não
 * funcionava. O SDK não expõe trustedOrigins para configurar isso.
 *
 * Em desenvolvimento (nunca em produção), quando a requisição chega
 * de uma origem HTTP de IP privado da LAN e o Host é o mesmo da
 * origem (ou seja, é o próprio dev server acessado pelo celular),
 * reescrevemos Origin/Referer para `http://localhost:<porta>`, que
 * já é origem confiável. Fora dessas condições a requisição passa
 * intacta — em produção este módulo é um no-op.
 *
 * O mesmo acesso esbarra nos cookies de sessão: o Neon Auth emite
 * `__Secure-neon-auth.*` com atributo Secure, e o navegador recusa
 * guardar cookie Secure vindo de HTTP num IP da LAN (só localhost e
 * HTTPS são contextos seguros). Resultado: a conta era criada, mas
 * a sessão não grudava e o app voltava para o login. Em dev/LAN
 * traduzimos o nome para `neon-auth.*` sem Secure na resposta e de
 * volta para `__Secure-neon-auth.*` na requisição, para o servidor
 * continuar vendo os nomes que o SDK espera. Produção (HTTPS) não
 * passa por nada disso.
 */

import { NextRequest } from "next/server";

const PRIVATE_IPV4 =
  /^(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;

export function isPrivateLanHostname(hostname: string): boolean {
  return PRIVATE_IPV4.test(hostname);
}

/**
 * Devolve a requisição com Origin/Referer reescritos para localhost
 * quando é um acesso de dev pela LAN; senão devolve a original.
 */
export function isDevLanRequest(request: Request): boolean {
  if (process.env.NODE_ENV === "production") return false;
  const host = request.headers.get("host");
  if (!host) return false;
  try {
    if (new URL(request.url).protocol !== "http:") return false;
  } catch {
    return false;
  }
  return isPrivateLanHostname(host.split(":")[0]);
}

function renameRequestCookies(cookieHeader: string): string {
  return cookieHeader
    .split(";")
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) =>
      pair.startsWith("neon-auth.") ? `__Secure-${pair}` : pair,
    )
    .join("; ");
}

/**
 * Na resposta para o celular (dev/LAN), tira o prefixo __Secure- e
 * o atributo Secure dos cookies do Neon Auth, senão o navegador
 * descarta a sessão. Fora de dev/LAN devolve a resposta intacta.
 */
export function rewriteDevLanResponseCookies<T extends Response>(
  response: T,
  request: Request,
): T {
  if (!isDevLanRequest(request)) return response;
  const setCookies = response.headers.getSetCookie?.() ?? [];
  if (!setCookies.some((c) => c.startsWith("__Secure-neon-auth."))) {
    return response;
  }
  response.headers.delete("set-cookie");
  for (const cookie of setCookies) {
    response.headers.append(
      "set-cookie",
      cookie
        .replace(/^__Secure-(neon-auth\.)/, "$1")
        .replace(/;\s*Secure(?=;|$)/i, ""),
    );
  }
  return response;
}

export async function rewriteDevLanOrigin(
  request: Request,
): Promise<Request> {
  if (!isDevLanRequest(request)) return request;

  const headers = new Headers(request.headers);
  let changed = false;

  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const originUrl = new URL(origin);
      const host = request.headers.get("host");
      // Só reescreve quando o Host é o mesmo host:porta da origem:
      // é o navegador no celular falando com este dev server, não
      // um site de terceiros postando para cá.
      if (
        originUrl.protocol === "http:" &&
        isPrivateLanHostname(originUrl.hostname) &&
        host === originUrl.host
      ) {
        const port = originUrl.port || "3000";
        headers.set("origin", `http://localhost:${port}`);
        changed = true;
        const referer = headers.get("referer");
        if (referer) {
          try {
            const refererUrl = new URL(referer);
            if (refererUrl.host === originUrl.host) {
              refererUrl.protocol = "http:";
              refererUrl.hostname = "localhost";
              refererUrl.port = port;
              headers.set("referer", refererUrl.toString());
            }
          } catch {
            headers.delete("referer");
          }
        }
      }
    } catch {
      // origem ilegível: segue sem reescrever
    }
  }

  const cookie = headers.get("cookie");
  if (cookie && /(?:^|;\s*)neon-auth\./.test(cookie)) {
    headers.set("cookie", renameRequestCookies(cookie));
    changed = true;
  }

  if (!changed) return request;

  // Reconstrói pela URL: `new Request(request)` quebra com o
  // NextRequest do Next 16 ("Failed to parse URL from [object
  // Request]").
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const body = hasBody ? await request.clone().arrayBuffer() : undefined;
  return new NextRequest(request.url, {
    method: request.method,
    headers,
    body: body && body.byteLength > 0 ? body : undefined,
  });
}

/**
 * Origin para chamadas server-side diretas ao Neon Auth. O SDK
 * repassa o Origin da requisição recebida (e descarta fetchOptions),
 * então uma chamada feita a partir de uma requisição vinda do IP da
 * LAN tomaria INVALID_ORIGIN mesmo no servidor. Em dev/LAN usamos
 * localhost; nos demais casos, a própria origem da requisição (em
 * produção, o domínio do app, que já é confiável no Neon).
 */
export function trustedAuthOrigin(request: Request): string {
  const origin = request.headers.get("origin");
  if (process.env.NODE_ENV !== "production" && origin) {
    try {
      const url = new URL(origin);
      if (url.protocol === "http:" && isPrivateLanHostname(url.hostname)) {
        return `http://localhost:${url.port || "3000"}`;
      }
    } catch {
      // cai para a origem crua abaixo
    }
  }
  if (origin) return origin;
  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).origin;
    } catch {
      // sem origem utilizável
    }
  }
  return "http://localhost:3000";
}
