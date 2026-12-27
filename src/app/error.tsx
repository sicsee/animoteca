"use client";

import Image from "next/image";
import Link from "next/link";
import { useLocale } from "@/components/locale-provider";

/**
 * Erro global na identidade do app (paleta da logo). Sem dock de propósito:
 * se o shell for a causa, a tela de erro continua de pé.
 */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useLocale();
  return (
    <main className="app-state-page">
      <Image src="/logo.png" alt="" width={84} height={84} priority />
      <p className="profile-kicker">Anime Plays</p>
      <h1>{t("error.title")}</h1>
      <p>{t("error.body")}</p>
      <div className="app-state-actions">
        <button type="button" className="session-mark session-mark--big" onClick={() => reset()}>
          {t("common.retry")}
        </button>
        <Link href="/app" className="session-mark session-mark--ghost">
          {t("error.home")}
        </Link>
      </div>
    </main>
  );
}
