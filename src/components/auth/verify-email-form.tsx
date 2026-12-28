"use client";

// Precisa vir antes do @neon/auth (crypto.randomUUID fora de secure context).
import "@/lib/crypto-random-uuid-polyfill";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createAuthClient } from "@neon/auth/next";
import { ArrowRight, Loader2, MailCheck, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const authClient = createAuthClient();
const RESEND_COOLDOWN_SECONDS = 30;

/**
 * Confirmação de e-mail de conta nova (2026-12-28). O Neon Auth
 * envia código numérico ou link conforme o método configurado no
 * console: aqui aceitamos o código e também o retorno pelo link
 * ("Já confirmei" confere a sessão). Reenvio com cooldown.
 */
export function VerifyEmailForm({ email }: { email: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"verify" | "resend" | "check" | null>(null);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    codeRef.current?.focus();
    const timer = setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, []);

  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const otp = code.replace(/\D/g, "");
    if (otp.length < 6) {
      setMessage({ type: "error", text: "Digite o código de 6 números que chegou no seu e-mail." });
      codeRef.current?.focus();
      return;
    }
    setBusy("verify");
    setMessage(null);
    try {
      const { data, error } = await authClient.emailOtp.verifyEmail({ email, otp });
      if (error) {
        setMessage({
          type: "error",
          text: "Código inválido ou expirado. Confira os números ou peça um novo código abaixo.",
        });
        return;
      }
      setMessage({ type: "success", text: "E-mail confirmado! Redirecionando…" });
      if (data?.token || data?.user) {
        router.push("/app");
      } else {
        router.push("/auth/sign-in?confirmado=1");
      }
      router.refresh();
    } catch {
      // O Neon responde 400 sem corpo para código errado e o cliente
      // lança em vez de devolver error: tratar como código inválido.
      setMessage({
        type: "error",
        text: "Código inválido ou expirado. Confira os números ou peça um novo código abaixo.",
      });
    } finally {
      setBusy(null);
    }
  }

  async function resend() {
    if (busy || cooldown > 0) return;
    setBusy("resend");
    setMessage(null);
    try {
      const { error } = await authClient.sendVerificationEmail({
        email,
        callbackURL: `${window.location.origin}/auth/verify?email=${encodeURIComponent(email)}`,
      });
      if (error) {
        setMessage({ type: "error", text: "Não foi possível reenviar agora. Espere um pouco e tente de novo." });
        return;
      }
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setMessage({ type: "success", text: "Enviamos de novo. Confira sua caixa de entrada e o spam." });
    } catch {
      setMessage({ type: "error", text: "Não foi possível reenviar agora. Espere um pouco e tente de novo." });
    } finally {
      setBusy(null);
    }
  }

  async function checkConfirmed() {
    if (busy) return;
    setBusy("check");
    setMessage(null);
    try {
      const { data } = await authClient.getSession();
      if (data?.user?.emailVerified) {
        setMessage({ type: "success", text: "E-mail confirmado! Redirecionando…" });
        router.push("/app");
        router.refresh();
        return;
      }
      setMessage({
        type: "error",
        text: "Ainda não vimos a confirmação. Abra o link ou digite o código do e-mail mais recente.",
      });
    } catch {
      setMessage({ type: "error", text: "Não foi possível conferir agora. Tente de novo em instantes." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="auth-card" aria-labelledby="verify-title">
      <div className="auth-card-content">
        <div className="auth-card-header">
          <p className="auth-badge">
            <MailCheck size={14} aria-hidden="true" />
            Confirme seu e-mail
          </p>
          <h1 className="auth-title" id="verify-title">Falta só confirmar</h1>
          <p className="auth-sub">
            Enviamos um código de confirmação para <strong>{email}</strong>. Digite o código abaixo
            para ativar sua conta na Animoteca. O código expira em poucos minutos.
          </p>
        </div>

        <form className="auth-form" onSubmit={verify} noValidate>
          <div className="field">
            <label className="field-label" htmlFor="verify-code">Código de confirmação</label>
            <Input
              ref={codeRef}
              id="verify-code"
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              disabled={busy !== null}
              className="input auth-code-input"
              placeholder="000000"
              aria-describedby="verify-help"
            />
            <p className="field-hint" id="verify-help">
              Se chegou um link em vez de código, abra o link e depois toque em “Já confirmei”.
            </p>
          </div>

          {message ? (
            <div
              className={`form-alert ${message.type === "error" ? "form-alert-error" : "form-alert-success"}`}
              role={message.type === "error" ? "alert" : "status"}
              aria-live={message.type === "error" ? "assertive" : "polite"}
            >
              {message.text}
            </div>
          ) : null}

          <Button type="submit" className="auth-submit" disabled={busy !== null || code.length < 6}>
            {busy === "verify" ? <Loader2 size={18} className="spin" aria-hidden="true" /> : null}
            <span>{busy === "verify" ? "Confirmando…" : "Confirmar e-mail"}</span>
            {busy !== "verify" ? <ArrowRight size={18} aria-hidden="true" /> : null}
          </Button>
        </form>

        <div className="auth-verify-actions">
          <button type="button" className="auth-ghost-btn" onClick={resend} disabled={busy !== null || cooldown > 0}>
            {busy === "resend" ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <RotateCcw size={16} aria-hidden="true" />}
            {cooldown > 0 ? `Reenviar código (${cooldown}s)` : "Reenviar código"}
          </button>
          <button type="button" className="auth-ghost-btn" onClick={checkConfirmed} disabled={busy !== null}>
            {busy === "check" ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <MailCheck size={16} aria-hidden="true" />}
            Já confirmei
          </button>
        </div>

        <p className="auth-switch">
          E-mail errado? <Link href="/auth/sign-up" className="text-link-btn">Criar conta com outro e-mail</Link>
        </p>
        <p className="auth-switch auth-switch-secondary">
          <Link href="/auth/sign-in" className="text-link-btn">Voltar para entrar</Link>
        </p>
      </div>
    </section>
  );
}
