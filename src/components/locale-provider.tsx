"use client";

/**
 * Idioma da interface no cliente (Fase 4, frente C).
 *
 * O layout (servidor) lê o cookie com getLocale() e semeia este
 * provider, então a primeira renderização do cliente já usa o idioma
 * certo (sem flash nem mismatch de hidratação). Trocar o idioma em
 * /settings chama `setLocale`, que atualiza o estado, grava o cookie
 * `anime_plays_lang` (para o servidor) e o chamador faz
 * router.refresh() para os Server Components acompanharem.
 */

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  setClientLocaleCookie,
  translator,
  type Locale,
  type Translator,
} from "@/lib/i18n";

type LocaleContextValue = {
  locale: Locale;
  t: Translator;
  setLocale: (locale: Locale) => void;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const setLocale = useCallback((next: Locale) => {
    setClientLocaleCookie(next);
    setLocaleState(next);
    document.documentElement.lang = next;
  }, []);

  const value = useMemo<LocaleContextValue>(
    () => ({ locale, t: translator(locale), setLocale }),
    [locale, setLocale],
  );

  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  const value = useContext(LocaleContext);
  if (!value) {
    throw new Error("useLocale must be used inside LocaleProvider");
  }
  return value;
}
