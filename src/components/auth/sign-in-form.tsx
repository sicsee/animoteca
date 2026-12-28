"use client";

// Precisa vir antes do @neon/auth: ele chama crypto.randomUUID() ao
// importar, o que quebra fora de secure context (IP da rede local).
import "@/lib/crypto-random-uuid-polyfill";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { createAuthClient } from "@neon/auth/next";
import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const authClient = createAuthClient();

type FieldErrors = { email?: string; password?: string };

const EMAIL_MESSAGE = "Use um e-mail completo, ex.: voce@gmail.com";

// O Neon Auth rejeita e-mail sem domínio completo (ex.: nome@teste,
// sem ".com") com 400 VALIDATION_ERROR. Validar aqui dá a mensagem
// certa ligada ao campo, sem ida ao servidor.
function isCompleteEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

type MappedAuthError = { field?: keyof FieldErrors; text: string };

function mapAuthError(raw: unknown, isSignUp: boolean): MappedAuthError {
  const err = (raw ?? {}) as { code?: unknown; message?: unknown; status?: unknown };
  const code = String(err.code ?? "").toLowerCase();
  const message = String(err.message ?? (raw instanceof Error ? raw.message : "")).toLowerCase();
  const status = Number(err.status ?? 0);
  const haystack = `${code} ${message}`;

  if (haystack.includes("invalid email address") || (code === "validation_error" && message.includes("email"))) {
    return { field: "email", text: EMAIL_MESSAGE };
  }
  if (
    haystack.includes("already exists") ||
    haystack.includes("already registered") ||
    haystack.includes("user_already_exists") ||
    haystack.includes("email_already")
  ) {
    return { field: "email", text: "Este e-mail já tem conta. Entre com ele ou use outro e-mail." };
  }
  if (
    haystack.includes("password") &&
    (haystack.includes("short") || haystack.includes("weak") || haystack.includes("at least") || haystack.includes("minimum"))
  ) {
    return { field: "password", text: "A senha precisa ter pelo menos 8 caracteres." };
  }
  if (haystack.includes("invalid_origin") || haystack.includes("invalid origin")) {
    return { text: "Este endereço não está autorizado para entrar. Abra o Anime Plays pelo endereço oficial e tente de novo." };
  }
  if (status === 429 || haystack.includes("rate limit") || haystack.includes("too many")) {
    return { text: "Muitas tentativas seguidas. Espere um pouco e tente de novo." };
  }
  if (
    haystack.includes("invalid email or password") ||
    haystack.includes("invalid credentials") ||
    haystack.includes("invalid_email_or_password") ||
    status === 401
  ) {
    return { text: "E-mail ou senha incorretos." };
  }
  if (haystack.includes("fetch") || haystack.includes("network")) {
    return { text: "Não foi possível conectar. Verifique sua conexão e tente novamente." };
  }
  return {
    text: isSignUp
      ? "Não foi possível criar sua conta agora. Tente novamente em instantes."
      : "Não foi possível entrar agora. Tente novamente em instantes.",
  };
}

type Mode = "sign-in" | "sign-up";

export function SignInForm({ initialMode = "sign-in" }: { initialMode?: Mode }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const isSignUp = mode === "sign-up";

  const copy = useMemo(() => {
    if (isSignUp) {
      return {
        badge: "Cadastro",
        title: "Crie sua conta",
        sub: "Use seu e-mail e uma senha com pelo menos oito caracteres. Você cai direto na sua lista.",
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
        sub: "Entre para ver o que já assistiu e o que quer assistir.",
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

    const errors: FieldErrors = {};
    if (!isCompleteEmail(email)) errors.email = EMAIL_MESSAGE;
    if (!password) errors.password = "Digite sua senha.";
    else if (isSignUp && password.length < 8) {
      errors.password = "A senha precisa ter pelo menos 8 caracteres.";
    }
    if (errors.email || errors.password) {
      setFieldErrors(errors);
      setMessage(null);
      const firstInvalid = errors.email ? "email" : "password";
      form.querySelector<HTMLInputElement>(`#${firstInvalid}`)?.focus();
      return;
    }

    setBusy(true);
    setMessage(null);
    setFieldErrors({});

    try {
      const { error } = isSignUp
        ? await authClient.signUp.email({ email, password, name: email.split("@")[0] || "Fã de anime" })
        : await authClient.signIn.email({ email, password });
      if (error) {
        const mapped = mapAuthError(error, isSignUp);
        if (mapped.field) {
          setFieldErrors({ [mapped.field]: mapped.text });
          form.querySelector<HTMLInputElement>(`#${mapped.field}`)?.focus();
        } else {
          setMessage({ type: "error", text: mapped.text });
        }
        return;
      }
      setMessage({ type: "success", text: copy.success });
      // Tracker: direto para a home, sem seleção de perfil no caminho
      // (perfil ativo vem do cookie; conta nova ganha o perfil padrão).
      router.push("/app");
      router.refresh();
    } catch (err) {
      const mapped = mapAuthError(err, isSignUp);
      if (mapped.field) {
        setFieldErrors({ [mapped.field]: mapped.text });
        form.querySelector<HTMLInputElement>(`#${mapped.field}`)?.focus();
      } else {
        setMessage({ type: "error", text: mapped.text });
      }
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next: Mode) {
    if (busy) return;
    setMode(next);
    setMessage(null);
    setFieldErrors({});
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

      <form className="auth-form" onSubmit={submit} noValidate>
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
              aria-invalid={fieldErrors.email ? true : undefined}
              aria-describedby={fieldErrors.email ? "email-error" : undefined}
              onChange={() => fieldErrors.email && setFieldErrors((e) => ({ ...e, email: undefined }))}
              className="input has-icon"
              placeholder="voce@exemplo.com"
            />
          </div>
          {fieldErrors.email ? (
            <p className="field-error" id="email-error" role="alert">{fieldErrors.email}</p>
          ) : null}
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
              aria-invalid={fieldErrors.password ? true : undefined}
              aria-describedby={fieldErrors.password ? "password-error" : undefined}
              onChange={() => fieldErrors.password && setFieldErrors((e) => ({ ...e, password: undefined }))}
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
          {fieldErrors.password ? (
            <p className="field-error" id="password-error" role="alert">{fieldErrors.password}</p>
          ) : null}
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
