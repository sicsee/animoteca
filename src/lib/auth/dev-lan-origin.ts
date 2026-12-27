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
 */

const PRIVATE_IPV4 =
  /^(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;

export function isPrivateLanHostname(hostname: string): boolean {
  return PRIVATE_IPV4.test(hostname);
}

/**
 * Devolve a requisição com Origin/Referer reescritos para localhost
 * quando é um acesso de dev pela LAN; senão devolve a original.
 */
export async function rewriteDevLanOrigin(
  request: Request,
): Promise<Request> {
  if (process.env.NODE_ENV === "production") return request;

  const origin = request.headers.get("origin");
  if (!origin) return request;

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return request;
  }
  if (originUrl.protocol !== "http:") return request;
  if (!isPrivateLanHostname(originUrl.hostname)) return request;

  // Só reescreve quando o Host da requisição é o mesmo host:porta da
  // origem: é o navegador no celular falando com este dev server,
  // não um site de terceiros postando para cá.
  const host = request.headers.get("host");
  if (!host || host !== originUrl.host) return request;

  const port = originUrl.port || "3000";
  const headers = new Headers(request.headers);
  headers.set("origin", `http://localhost:${port}`);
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
  // Reconstrói pela URL: `new Request(request)` quebra com o
  // NextRequest do Next 16 ("Failed to parse URL from [object
  // Request]").
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const body = hasBody ? await request.clone().arrayBuffer() : undefined;
  return new Request(request.url, {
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
