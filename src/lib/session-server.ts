import "server-only";

import { cache } from "react";
import { auth } from "@/lib/auth/server";

/**
 * Sessão do Neon Auth com dedupe por requisição (React cache):
 * layout, página e helpers da mesma tela compartilham uma única
 * ida remota em vez de repetir getSession em cada componente.
 */
export const getSessionUser = cache(async () => {
  const { data, error } = await auth.getSession();
  return error ? null : (data?.user ?? null);
});
