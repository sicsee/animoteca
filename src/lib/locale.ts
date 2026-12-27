import "server-only";
import { cookies } from "next/headers";
import {
  DEFAULT_LOCALE,
  isLocale,
  LEGACY_LOCALE_COOKIE,
  LOCALE_COOKIE,
  type Locale,
} from "@/lib/i18n";

export type { Locale };

/**
 * Idioma ativo no servidor (Fase 4, frente C): cookie próprio
 * `anime_plays_lang`, com fallback para o cookie herdado do RaulFlix
 * (`raulflix_lang`) e, por fim, português. Quem grava o cookie é o
 * cliente ao salvar em /settings (ver LocaleProvider); a preferência
 * persistida do perfil fica em Profile.locale via /api/settings.
 * No cliente, o idioma vem do LocaleProvider semeado pelo layout.
 */
export async function getLocale(): Promise<Locale> {
  const store = await cookies();
  const raw =
    store.get(LOCALE_COOKIE)?.value ?? store.get(LEGACY_LOCALE_COOKIE)?.value;
  return isLocale(raw) ? raw : DEFAULT_LOCALE;
}
