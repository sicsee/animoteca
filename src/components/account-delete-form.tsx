"use client";

/**
 * Zona de perigo das configurações: excluir a própria conta.
 * Exige digitar o e-mail da conta e a senha atual; a exclusão em si
 * é POST /api/account/delete (perfis e dados somem em cascata).
 */

import { useState, type CSSProperties, type FormEvent } from "react";
import { LoaderCircle, Trash2 } from "lucide-react";
import "@/lib/crypto-random-uuid-polyfill";
import { createAuthClient } from "@neon/auth/next";
import { useLocale } from "@/components/locale-provider";

const authClient = createAuthClient();

const panelStyle: CSSProperties = {
  display: "grid",
  gap: 14,
  width: "min(640px, 100%)",
  marginTop: 24,
  padding: 20,
  border: "1px solid rgba(255, 90, 90, 0.45)",
  borderRadius: 12,
  background: "rgba(40, 10, 12, 0.55)",
};

const labelStyle: CSSProperties = {
  display: "grid",
  gap: 6,
  color: "var(--ink)",
  fontSize: 13,
  fontWeight: 600,
};

const inputStyle: CSSProperties = {
  width: "100%",
  minHeight: 42,
  padding: "9px 11px",
  border: "1px solid var(--line-strong)",
  borderRadius: 7,
  background: "var(--bg-elev)",
  color: "var(--ink)",
  font: "inherit",
  fontSize: 13,
  fontWeight: 400,
  colorScheme: "dark",
};

export function AccountDeleteForm() {
  const { t } = useLocale();
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      const response = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation, password }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(
          data?.error === "INVALID_PASSWORD"
            ? t("settings.deleteAccountWrongPassword")
            : data?.error === "CONFIRMATION_MISMATCH"
              ? t("settings.deleteAccountMismatch")
              : data?.error === "AUTH_DELETE_FAILED"
                ? t("settings.deleteAccountAuthFailed")
                : t("settings.deleteAccountError"),
        );
        setDeleting(false);
        return;
      }
      // Sessão já revogada/apagada no servidor; sign-out é só para
      // limpar cookies locais antes de voltar ao login.
      await authClient.signOut().catch(() => null);
      window.location.assign("/auth/sign-in");
    } catch {
      setError(t("settings.deleteAccountError"));
      setDeleting(false);
    }
  }

  return (
    <form style={panelStyle} onSubmit={onSubmit}>
      <div>
        <h2 style={{ margin: 0, fontSize: 16 }}>
          {t("settings.deleteAccountTitle")}
        </h2>
        <p
          style={{
            margin: "6px 0 0",
            color: "var(--ink-dim)",
            fontSize: 12,
            lineHeight: 1.6,
          }}
        >
          {t("settings.deleteAccountBody")}
        </p>
      </div>
      <label style={labelStyle}>
        {t("settings.deleteAccountConfirmLabel")}
        <input
          style={inputStyle}
          type="email"
          autoComplete="email"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          required
        />
      </label>
      <label style={labelStyle}>
        {t("settings.deleteAccountPasswordLabel")}
        <input
          style={inputStyle}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </label>
      {error && (
        <p role="alert" style={{ margin: 0, color: "#ff9a9a", fontSize: 13 }}>
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={deleting || !confirmation || !password}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          justifySelf: "start",
          minHeight: 42,
          padding: "9px 16px",
          border: "1px solid rgba(255, 90, 90, 0.6)",
          borderRadius: 7,
          background: "rgba(160, 30, 35, 0.85)",
          color: "#fff",
          font: "inherit",
          fontSize: 13,
          fontWeight: 700,
          cursor: deleting ? "wait" : "pointer",
        }}
      >
        {deleting ? (
          <LoaderCircle className="spin" size={16} />
        ) : (
          <Trash2 size={16} />
        )}
        {deleting
          ? t("settings.deleteAccountDeleting")
          : t("settings.deleteAccountButton")}
      </button>
    </form>
  );
}
