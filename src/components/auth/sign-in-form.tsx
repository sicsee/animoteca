"use client";

// Precisa vir antes do @neon/auth: ele chama crypto.randomUUID() ao
// importar, o que quebra fora de secure context (IP da rede local).
import "@/lib/crypto-random-uuid-polyfill";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { createAuthClient } from "@neon/auth/next";
import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
import { useToast } from "@/components/toast-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const authClient = createAuthClient();

type Mode = "sign-in" | "sign-up";

export function SignInForm({ initialMode = "sign-in" }: { initialMode?: Mode }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const toast = useToast();

  const isSignUp = mode === "sign-up";

  const copy = useMemo(() => {
    if (isSignUp) {
      return {
        badge: "Cadastro",
        title: "Crie sua conta",
        sub: "Use seu e-mail e uma senha com pelo menos oito caracteres.",
        submit: "Criar minha conta",
        submitting: "Criando conta…",
        switchText: "Já tem uma conta?",
        switchAction: "Entrar",
        switchMode: "sign-in" as Mode,
        passwordAuto: "new-password" as const,
        success: "Conta criada! Redirecionando…",
      };
    }
    return {
      badge: "Bem-vindo de volta",
      title: "Entre no Anime Plays",
        sub: "Entre para acessar seu diário e suas listas.",
      submit: "Entrar",
      submitting: "Entrando…",
      switchText: "Ainda não tem conta?",
      switchAction: "Criar conta",
      switchMode: "sign-up" as Mode,
      passwordAuto: "current-password" as const,
      success: "Login feito! Redirecionando…",
    };
  }, [isSignUp]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const form = event.currentTarget;
    const formData = new FormData(form);
    const email = String(formData.get("email") || "").trim();
    const password = String(formData.get("password") || "");

    if (!email || !password) {
      setMessage({ type: "error", text: "Preencha seu e-mail e senha para continuar." });
      return;
    }
    if (isSignUp && password.length < 8) {
      setMessage({ type: "error", text: "A senha precisa ter pelo menos 8 caracteres." });
      return;
    }

    setBusy(true);
    setMessage(null);
    toast.info(isSignUp ? "Criando sua conta…" : "Entrando…");

    try {
      if (isSignUp) {
        const { error } = await authClient.signUp.email({ email, password, name: email.split("@")[0] || "Fã de anime" });
        if (error) {
          const text = error.message || "Não foi possível criar sua conta. Tente novamente.";
          setMessage({ type: "error", text });
          toast.error(text);
          return;
        }
        setMessage({ type: "success", text: copy.success });
        toast.success("Conta criada com sucesso!");
        router.push("/");
        router.refresh();
        return;
      }

      const { error } = await authClient.signIn.email({ email, password });
      if (error) {
        const text = error.message || "E-mail ou senha incorretos.";
        setMessage({ type: "error", text });
        toast.error(text);
        return;
      }

      setMessage({ type: "success", text: copy.success });
      toast.success("Bem-vindo de volta!");
      router.push("/");
      router.refresh();
    } catch (err) {
      const raw = err instanceof Error ? err.message : "";
      const text = raw && raw.toLowerCase().includes("fetch")
        ? "Não foi possível conectar. Verifique sua conexão e tente novamente."
        : "Algo deu errado. Tente novamente em instantes.";
      setMessage({ type: "error", text });
      toast.error(text);
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next: Mode) {
    if (busy) return;
    setMode(next);
    setMessage(null);
    setShowPassword(false);
    const target = next === "sign-in" ? "/auth/sign-in" : "/auth/sign-up";
    router.replace(target);
  }

  return (
    <Card className="auth-card">
      <CardContent className="auth-card-content">
      <div className="auth-card-header">
        <p className="auth-badge">
          <ShieldCheck size={14} aria-hidden="true" />
          {copy.badge}
        </p>
        <h1 className="auth-title">{copy.title}</h1>
        <p className="auth-sub">{copy.sub}</p>
      </div>

      <form className="auth-form" onSubmit={submit}>
        <div className="field">
          <label className="field-label" htmlFor="email">E-mail</label>
          <div className="input-wrap">
            <span className="input-icon" aria-hidden="true">
              <Mail size={18} />
            </span>
            <Input
              id="email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              disabled={busy}
              className="input has-icon"
              placeholder="voce@exemplo.com"
            />
          </div>
        </div>

        <div className="field">
          <div className="field-label-row">
            <label className="field-label" htmlFor="password">Senha</label>
            {isSignUp ? (
              <span className="field-hint">Mínimo de 8 caracteres</span>
            ) : (
              <span className="field-hint">Use a senha da sua conta</span>
            )}
          </div>
          <div className="input-wrap">
            <span className="input-icon" aria-hidden="true">
              <Lock size={18} />
            </span>
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={copy.passwordAuto}
              required
              minLength={isSignUp ? 8 : undefined}
              disabled={busy}
              className="input has-icon has-toggle"
              placeholder={isSignUp ? "Crie uma senha segura" : "Sua senha"}
            />
            <button
              type="button"
              className="input-toggle"
              onClick={() => setShowPassword((v) => !v)}
              disabled={busy}
              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        {message ? (
          <div className={`form-alert ${message.type === "error" ? "form-alert-error" : "form-alert-success"}`} role={message.type === "error" ? "alert" : "status"} aria-live={message.type === "error" ? "assertive" : "polite"}>
            {message.text}
          </div>
        ) : null}

        <Button type="submit" className="auth-submit" disabled={busy}>
          {busy ? <Loader2 size={18} className="spin" aria-hidden="true" /> : null}
          <span>{busy ? copy.submitting : copy.submit}</span>
          {!busy ? <ArrowRight size={18} aria-hidden="true" /> : null}
        </Button>
      </form>

      <p className="auth-switch">
        {copy.switchText}{" "}
        {copy.switchMode === "sign-in" ? (
          <Link href="/auth/sign-in" className="text-link-btn" onClick={(e) => { e.preventDefault(); switchMode("sign-in"); }}>
            {copy.switchAction}
          </Link>
        ) : (
          <Link href="/auth/sign-up" className="text-link-btn" onClick={(e) => { e.preventDefault(); switchMode("sign-up"); }}>
            {copy.switchAction}
          </Link>
        )}
      </p>

      <div className="auth-meta">
        <ShieldCheck size={14} aria-hidden="true" />
        <span>Seus dados ficam protegidos na sua conta.</span>
      </div>

      <p className="auth-legal">
        Ao continuar, você concorda em usar o Anime Plays para organizar seu diário pessoal de animes.
      </p>
      </CardContent>
    </Card>
  );
}
