import Image from "next/image";
import Link from "next/link";
import { translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";

/** 404 na identidade do app (paleta da logo, máscara de raposa). */
export default async function NotFoundPage() {
  const t = translator(await getLocale());
  return (
    <main className="app-state-page">
      <Image src="/logo.png" alt="" width={84} height={84} priority />
      <p className="profile-kicker">Anime Plays</p>
      <h1>{t("notFound.title")}</h1>
      <p>{t("notFound.body")}</p>
      <div className="app-state-actions">
        <Link href="/app" className="session-mark session-mark--big">
          {t("error.home")}
        </Link>
        <Link href="/library" className="session-mark session-mark--ghost">
          {t("notFound.library")}
        </Link>
      </div>
    </main>
  );
}
