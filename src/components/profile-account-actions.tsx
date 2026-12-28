"use client";

/**
 * Ações de conta/perfil na página do Perfil (2026-12-27): botões
 * visível "Sair da conta" (logout do Neon Auth). No dia a dia o login cai
 * direto na home; é aqui que se troca de perfil ou se sai.
 */

import "@/lib/crypto-random-uuid-polyfill";
import { useState } from "react";
import { createAuthClient } from "@neon/auth/next";
import { ArrowLeftRight, LoaderCircle, LogOut } from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import { useToast } from "@/components/toast-provider";

const authClient = createAuthClient();

export function ProfileAccountActions() {
  const { t } = useLocale();
  const toast = useToast();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      // O cookie do perfil ativo fica: no próximo login desta conta
      // ele é lembrado. Outra conta não herda nada — o servidor só
      // aceita perfil que pertence à conta logada.
      const { error } = await authClient.signOut();
      if (error) throw new Error();
      window.location.assign("/auth/sign-in");
    } catch {
      setSigningOut(false);
      toast.error(t("profile.signOutError"));
    }
  }

  return (
    <section className="profile-account" aria-label={t("profile.account")}>
      <button
        type="button"
        className="profile-account-btn is-signout"
        onClick={() => void signOut()}
        disabled={signingOut}
        aria-busy={signingOut}
      >
        {signingOut ? (
          <LoaderCircle size={20} aria-hidden className="spin" />
        ) : (
          <LogOut size={20} aria-hidden />
        )}
        <span>
          <b>{signingOut ? t("nav.signingOut") : t("nav.signOut")}</b>
          <small>{t("profile.signOutHint")}</small>
        </span>
      </button>
    </section>
  );
}
