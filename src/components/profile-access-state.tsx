import Link from "next/link";
import { translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";

/**
 * Estado honesto quando não há sessão ou perfil ativo (frente B).
 * Renderizado sem o WorkspaceShell de propósito: o shell redireciona
 * para /profiles quando não há perfil no navegador, o que esconderia
 * esta explicação. Textos traduzidos via i18n (frente C).
 */

export async function ProfileAccessState({
  state,
}: {
  state: "unauthenticated" | "no-profile";
}) {
  const t = translator(await getLocale());
  const unauthenticated = state === "unauthenticated";
  return (
    <section className="workspace-section">
      <p className="profile-kicker">Anime Plays</p>
      <h1>
        {unauthenticated
          ? t("access.unauthenticatedTitle")
          : t("access.noProfileTitle")}
      </h1>
      <div className="workspace-empty">
        <p>
          {unauthenticated
            ? t("access.unauthenticatedBody")
            : t("access.noProfileBody")}
        </p>
        <Link href={unauthenticated ? "/auth/sign-in" : "/profiles"}>
          {unauthenticated ? t("common.signIn") : t("common.goProfiles")}
        </Link>
      </div>
    </section>
  );
}
