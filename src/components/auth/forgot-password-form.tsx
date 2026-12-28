"use client";

// Precisa vir antes do @neon/auth (crypto.randomUUID fora de secure context).
import "@/lib/crypto-random-uuid-polyfill";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createAuthClient } from "@neon/auth/next";
import { ArrowRight, Check, Eye, EyeOff, KeyRound, Loader2, Lock, Mail, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const authClient = createAuthClient();
const RESEND_COOLDOWN_SECONDS = 30;

function isCompleteEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

/**
 * Redefinir senha por código (2026-12-28, pedido do Nicolas).
 * Mesmo método da confirmação de e-mail: a Neon Auth gerenciada
 * envia código de 6 números (forgetPassword.emailOtp) e a troca é
 * emailOtp.resetPassword — sem SMTP próprio e sem link.
 * A resposta do pedido é sempre a mesma, exista a conta ou não.
 */
export function ForgotPasswordForm() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<"send" | "resend" | "reset" | null>(null);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const passwordChecks = [
    { label: "Pelo menos 8 caracteres", ok: password.length >= 8 },
    { label: "Uma letra", ok: /[a-zA-Z]/.test(password) },
    { label: "Um número", ok: /\d/.test(password) },
  ];

  async function sendCode(kind: "send" | "resend") {
    if (busy) return;
    const cleanEmail = email.trim();
    if (!isCompleteEmail(cleanEmail)) {
      setMessage({ type: "error", text: "Use um e-mail completo, ex.: voce@gmail.com" });
      return;
    }
    setBusy(kind);
    setMessage(null);
    try {
      const { error } = await authClient.forgetPassword.emailOtp({ email: cleanEmail });
      if (error && Number((error as { status?: unknown }).status ?? 0) === 429) {
        setMessage({ type: "error", text: "Muitas tentativas seguidas. Espere um pouco e tente de novo." });
        return;
      }
      // Sucesso ou erro genérico: a resposta é a mesma para não
      // revelar se o e-mail tem conta. Se houver conta, o código
      // chega; o reenvio abaixo cobre uma falha passageira.
      setEmail(cleanEmail);
      setStep("code");
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setMessage({
        type: "success",
        text: "Se houver uma conta com esse e-mail, enviamos um código de 6 números. Confira a caixa de entrada e o spam.",
      });
      setTimeout(() => codeRef.current?.focus(), 50);
    } catch {
      setMessage({ type: "error", text: "Não foi possível enviar agora. Verifique sua conexão e tente de novo." });
    } finally {
      setBusy(null);
    }
  }

  async function reset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const otp = code.replace(/\D/g, "");
    if (otp.length < 6) {
      setMessage({ type: "error", text: "Digite o código de 6 números que chegou no seu e-mail." });
      codeRef.current?.focus();
      return;
    }
    if (password.length < 8) {
      setMessage({ type: "error", text: "A nova senha precisa ter pelo menos 8 caracteres." });
      return;
    }
    if (confirmPassword !== password) {
      setMessage({ type: "error", text: "As senhas não são iguais. Confira e tente de novo." });
      return;
    }
    setBusy("reset");
    setMessage(null);
    try {
      const { error } = await authClient.emailOtp.resetPassword({ email, otp, password });
      if (error) {
        const status = Number((error as { status?: unknown }).status ?? 0);
        setMessage({
          type: "error",
          text:
            status === 429
              ? "Muitas tentativas seguidas. Espere um pouco e peça um código novo."
              : "Código inválido ou expirado. Confira os números ou peça um novo código abaixo.",
        });
        return;
      }
      setMessage({ type: "success", text: "Senha redefinida! Redirecionando para entrar…" });
      router.push("/auth/sign-in?senha-redefinida=1");
      router.refresh();
    } catch {
      // Código errado pode vir como exceção do cliente, igual à
      // confirmação de e-mail.
      setMessage({
        type: "error",
        text: "Código inválido ou expirado. Confira os números ou peça um novo código abaixo.",
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="auth-card" aria-labelledby="forgot-title">
      <div className="auth-card-content">
        <div className="auth-card-header">
          <p className="auth-badge">
            <KeyRound size={14} aria-hidden="true" />
            Redefinir senha
          </p>
          <h1 className="auth-title" id="forgot-title">
            {step === "email" ? "Esqueceu a senha?" : "Digite o código"}
          </h1>
          <p className="auth-sub">
            {step === "email"
              ? "Digite o e-mail da sua conta e enviamos um código para criar uma senha nova."
              : `Enviamos um código para ${email}, se houver uma conta com esse e-mail. Ele expira em poucos minutos.`}
          </p>
        </div>

        {step === "email" ? (
          <form
            className="auth-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void sendCode("send");
            }}
          >
            <div className="field">
              <label className="field-label" htmlFor="forgot-email">E-mail</label>
              <div className="input-wrap">
                <span className="input-icon" aria-hidden="true"><Mail size={18} /></span>
                <Input
                  id="forgot-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  autoFocus
                  disabled={busy !== null}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="input has-icon"
                  placeholder="voce@exemplo.com"
                />
              </div>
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

            <Button type="submit" className="auth-submit" disabled={busy !== null}>
              {busy === "send" ? <Loader2 size={18} className="spin" aria-hidden="true" /> : null}
              <span>{busy === "send" ? "Enviando código…" : "Enviar código"}</span>
              {busy !== "send" ? <ArrowRight size={18} aria-hidden="true" /> : null}
            </Button>
          </form>
        ) : (
          <form className="auth-form" onSubmit={reset} noValidate>
            <div className="field">
              <label className="field-label" htmlFor="forgot-code">Código de redefinição</label>
              <Input
                ref={codeRef}
                id="forgot-code"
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
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="forgot-password">Nova senha</label>
              <div className="input-wrap">
                <span className="input-icon" aria-hidden="true"><Lock size={18} /></span>
                <Input
                  id="forgot-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  disabled={busy !== null}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="input has-icon has-toggle"
                  placeholder="Crie uma senha segura"
                  aria-describedby="forgot-password-checks"
                />
                <button
                  type="button"
                  className="input-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  disabled={busy !== null}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <ul className="auth-password-checks" id="forgot-password-checks" aria-label="Requisitos da senha">
                {passwordChecks.map((check) => (
                  <li key={check.label} className={check.ok ? "is-ok" : undefined}>
                    <Check size={13} aria-hidden="true" />
                    {check.label}
                  </li>
                ))}
              </ul>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="forgot-confirm">Confirmar nova senha</label>
              <div className="input-wrap">
                <span className="input-icon" aria-hidden="true"><Lock size={18} /></span>
                <Input
                  id="forgot-confirm"
                  name="confirmPassword"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  disabled={busy !== null}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="input has-icon"
                  placeholder="Repita a senha"
                />
              </div>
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
              {busy === "reset" ? <Loader2 size={18} className="spin" aria-hidden="true" /> : null}
              <span>{busy === "reset" ? "Redefinindo…" : "Redefinir senha"}</span>
              {busy !== "reset" ? <ArrowRight size={18} aria-hidden="true" /> : null}
            </Button>
          </form>
        )}

        {step === "code" ? (
          <div className="auth-verify-actions">
            <button
              type="button"
              className="auth-ghost-btn"
              onClick={() => void sendCode("resend")}
              disabled={busy !== null || cooldown > 0}
            >
              {busy === "resend" ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <RotateCcw size={16} aria-hidden="true" />}
              {cooldown > 0 ? `Reenviar código (${cooldown}s)` : "Reenviar código"}
            </button>
            <button
              type="button"
              className="auth-ghost-btn"
              onClick={() => {
                setStep("email");
                setCode("");
                setMessage(null);
              }}
              disabled={busy !== null}
            >
              Usar outro e-mail
            </button>
          </div>
        ) : null}

        <p className="auth-switch">
          Lembrou a senha? <Link href="/auth/sign-in" className="text-link-btn">Voltar para entrar</Link>
        </p>
      </div>
    </section>
  );
}
