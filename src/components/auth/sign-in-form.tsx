"use client";

// Precisa vir antes do @neon/auth: ele chama crypto.randomUUID() ao
// importar, o que quebra fora de secure context (IP da rede local).
import "@/lib/crypto-random-uuid-polyfill";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { createAuthClient } from "@neon/auth/next";
import { ArrowRight, Check, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const authClient = createAuthClient();

/**
 * Confirmação de e-mail vale para contas criadas a partir desta
 * rodada (2026-12-28). Contas anteriores — a do Nicolas inclusive —
 * não são travadas: entram como sempre entraram. Quando o console
 * do Neon estiver com "require email verification" ligado, o
 * servidor passa a exigir de todos, e esta tela já oferece o
 * reenvio para quem ainda não confirmou.
 */
const EMAIL_CONFIRMATION_CUTOFF = new Date("2026-12-28T17:00:00.000Z").getTime();

function needsEmailConfirmation(user: { emailVerified?: boolean; createdAt?: string | Date } | null | undefined) {
  if (!user || user.emailVerified) return false;
  const createdAt = user.createdAt ? new Date(user.createdAt).getTime() : 0;
  return createdAt >= EMAIL_CONFIRMATION_CUTOFF;
}

type FieldErrors = { name?: string; email?: string; password?: string; confirmPassword?: string };

const EMAIL_MESSAGE = "Use um e-mail completo, ex.: voce@gmail.com";

// O Neon Auth rejeita e-mail sem domínio completo (ex.: nome@teste,
// sem ".com") com 400 VALIDATION_ERROR. Validar aqui dá a mensagem
// certa ligada ao campo, sem ida ao servidor.
function isCompleteEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

type MappedAuthError = { field?: keyof FieldErrors; text: string; unverified?: boolean };

function mapAuthError(raw: unknown, isSignUp: boolean): MappedAuthError {
  const err = (raw ?? {}) as { code?: unknown; message?: unknown; status?: unknown };
  const code = String(err.code ?? "").toLowerCase();
  const message = String(err.message ?? (raw instanceof Error ? raw.message : "")).toLowerCase();
  const status = Number(err.status ?? 0);
  const haystack = `${code} ${message}`;

  if (
    haystack.includes("email_not_verified") ||
    haystack.includes("email not verified") ||
    haystack.includes("verify your email") ||
    haystack.includes("verification required")
  ) {
    return { text: "Confirme seu e-mail para entrar. Enviamos um novo código para você.", unverified: true };
  }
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
    return { text: "Este endereço não está autorizado para entrar. Abra a Animoteca pelo endereço oficial e tente de novo." };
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

export function SignInForm({
  initialMode = "sign-in",
  passwordReset = false,
}: {
  initialMode?: Mode;
  passwordReset?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(
    passwordReset
      ? { type: "success", text: "Senha redefinida! Entre com a senha nova." }
      : null,
  );
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [passwordValue, setPasswordValue] = useState("");

  const isSignUp = mode === "sign-up";

  const copy = useMemo(() => {
    if (isSignUp) {
      return {
        badge: "Nova conta",
        title: "Comece sua coleção",
        sub: "Crie sua conta, confirme o e-mail e monte sua prateleira de animes.",
        submit: "Criar minha conta",
        submitting: "Criando conta…",
        switchText: "Já tem uma conta?",
        switchAction: "Entrar",
        switchMode: "sign-in" as Mode,
        passwordAuto: "new-password" as const,
      };
    }
    return {
      badge: "Bem-vindo de volta",
      title: "Entre na Animoteca",
      sub: "Sua prateleira está te esperando: o que já assistiu e o que quer assistir.",
      submit: "Entrar",
      submitting: "Entrando…",
      switchText: "Ainda não tem conta?",
      switchAction: "Criar conta",
      switchMode: "sign-up" as Mode,
      passwordAuto: "current-password" as const,
    };
  }, [isSignUp]);

  const passwordChecks = [
    { label: "Pelo menos 8 caracteres", ok: passwordValue.length >= 8 },
    { label: "Uma letra", ok: /[a-zA-Z]/.test(passwordValue) },
    { label: "Um número", ok: /\d/.test(passwordValue) },
  ];

  async function goToVerify(email: string, options: { sendCode: boolean }) {
    // Um disparo só por cadastro: com "Verify at Sign-up" ligado no
    // console, a Neon já envia o código automaticamente no sign-up.
    // Reenviar aqui gerava um segundo e-mail com código diferente
    // (visto em produção em 2026-12-28). O envio explícito fica só
    // para o login de conta ainda não confirmada, em que nenhum
    // código novo foi disparado. A tela de confirmação tem reenvio
    // manual com cooldown se o e-mail não chegar.
    if (options.sendCode) {
      try {
        await authClient.sendVerificationEmail({
          email,
          callbackURL: `${window.location.origin}/auth/verify?email=${encodeURIComponent(email)}`,
        });
      } catch {
        // A tela de confirmação tem reenvio; não travar o fluxo aqui.
      }
    }
    try {
      await authClient.signOut();
    } catch {
      // Sessão local expira sozinha; o login volta a pedir confirmação.
    }
    router.push(`/auth/verify?email=${encodeURIComponent(email)}`);
    router.refresh();
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const form = event.currentTarget;
    const formData = new FormData(form);
    const name = String(formData.get("name") || "").trim();
    const email = String(formData.get("email") || "").trim();
    const password = String(formData.get("password") || "");
    const confirmPassword = String(formData.get("confirmPassword") || "");

    const errors: FieldErrors = {};
    if (isSignUp && name.length < 2) errors.name = "Digite seu nome.";
    if (!isCompleteEmail(email)) errors.email = EMAIL_MESSAGE;
    if (!password) errors.password = "Digite sua senha.";
    else if (isSignUp && password.length < 8) {
      errors.password = "A senha precisa ter pelo menos 8 caracteres.";
    }
    if (isSignUp && confirmPassword !== password) {
      errors.confirmPassword = "As senhas não são iguais. Confira e tente de novo.";
    }
    if (errors.name || errors.email || errors.password || errors.confirmPassword) {
      setFieldErrors(errors);
      setMessage(null);
      const firstInvalid = errors.name ? "name" : errors.email ? "email" : errors.password ? "password" : "confirmPassword";
      form.querySelector<HTMLInputElement>(`#${firstInvalid}`)?.focus();
      return;
    }

    setBusy(true);
    setMessage(null);
    setFieldErrors({});

    try {
      if (isSignUp) {
        const { data, error } = await authClient.signUp.email({
          email,
          password,
          name,
          callbackURL: `${window.location.origin}/auth/verify?email=${encodeURIComponent(email)}`,
        });
        if (error) {
          const mapped = mapAuthError(error, true);
          if (mapped.field) {
            setFieldErrors({ [mapped.field]: mapped.text });
            form.querySelector<HTMLInputElement>(`#${mapped.field}`)?.focus();
          } else {
            setMessage({ type: "error", text: mapped.text });
          }
          return;
        }
        if (data?.user?.emailVerified) {
          setMessage({ type: "success", text: "Conta criada! Redirecionando…" });
          router.push("/app");
          router.refresh();
          return;
        }
        await goToVerify(email, { sendCode: false });
        return;
      }

      const { data, error } = await authClient.signIn.email({ email, password });
      if (error) {
        const mapped = mapAuthError(error, false);
        if (mapped.unverified) {
          await goToVerify(email, { sendCode: true });
          return;
        }
        if (mapped.field) {
          setFieldErrors({ [mapped.field]: mapped.text });
          form.querySelector<HTMLInputElement>(`#${mapped.field}`)?.focus();
        } else {
          setMessage({ type: "error", text: mapped.text });
        }
        return;
      }
      if (needsEmailConfirmation(data?.user)) {
        await goToVerify(email, { sendCode: true });
        return;
      }
      setMessage({ type: "success", text: "Login feito! Redirecionando…" });
      router.push("/app");
      router.refresh();
    } catch (err) {
      const mapped = mapAuthError(err, isSignUp);
      if (mapped.unverified) {
        // No cadastro a Neon já disparou; só o login pede código novo.
        await goToVerify(email, { sendCode: !isSignUp });
        return;
      }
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
    setPasswordValue("");
    router.replace(next === "sign-in" ? "/auth/sign-in" : "/auth/sign-up");
  }

  return (
    <section className="auth-card" aria-labelledby="auth-title">
      <div className="auth-card-content">
        <div className="auth-card-header">
          <p className="auth-badge">
            <ShieldCheck size={14} aria-hidden="true" />
            {copy.badge}
          </p>
          <h1 className="auth-title" id="auth-title">{copy.title}</h1>
          <p className="auth-sub">{copy.sub}</p>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Entrar ou criar conta">
          <button
            type="button"
            role="tab"
            aria-selected={!isSignUp}
            className={!isSignUp ? "is-active" : undefined}
            onClick={() => switchMode("sign-in")}
            disabled={busy}
          >
            Entrar
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isSignUp}
            className={isSignUp ? "is-active" : undefined}
            onClick={() => switchMode("sign-up")}
            disabled={busy}
          >
            Criar conta
          </button>
        </div>

        <form className="auth-form" onSubmit={submit} noValidate>
          {isSignUp ? (
            <div className="field">
              <label className="field-label" htmlFor="name">Seu nome</label>
              <div className="input-wrap">
                <span className="input-icon" aria-hidden="true"><User size={18} /></span>
                <Input
                  id="name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  disabled={busy}
                  aria-invalid={fieldErrors.name ? true : undefined}
                  aria-describedby={fieldErrors.name ? "name-error" : undefined}
                  onChange={() => fieldErrors.name && setFieldErrors((e) => ({ ...e, name: undefined }))}
                  className="input has-icon"
                  placeholder="Como quer ser chamado"
                />
              </div>
              {fieldErrors.name ? (
                <p className="field-error" id="name-error" role="alert">{fieldErrors.name}</p>
              ) : null}
            </div>
          ) : null}

          <div className="field">
            <label className="field-label" htmlFor="email">E-mail</label>
            <div className="input-wrap">
              <span className="input-icon" aria-hidden="true"><Mail size={18} /></span>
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
            ) : isSignUp ? (
              <p className="field-hint">Vamos enviar um código de confirmação para este e-mail.</p>
            ) : null}
          </div>

          <div className="field">
            <label className="field-label" htmlFor="password">Senha</label>
            <div className="input-wrap">
              <span className="input-icon" aria-hidden="true"><Lock size={18} /></span>
              <Input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete={copy.passwordAuto}
                required
                minLength={isSignUp ? 8 : undefined}
                disabled={busy}
                value={passwordValue}
                aria-invalid={fieldErrors.password ? true : undefined}
                aria-describedby={fieldErrors.password ? "password-error" : isSignUp ? "password-checks" : undefined}
                onChange={(event) => {
                  setPasswordValue(event.target.value);
                  if (fieldErrors.password) setFieldErrors((e) => ({ ...e, password: undefined }));
                }}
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
            {isSignUp ? (
              <ul className="auth-password-checks" id="password-checks" aria-label="Requisitos da senha">
                {passwordChecks.map((check) => (
                  <li key={check.label} className={check.ok ? "is-ok" : undefined}>
                    <Check size={13} aria-hidden="true" />
                    {check.label}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          {isSignUp ? (
            <div className="field">
              <label className="field-label" htmlFor="confirmPassword">Confirmar senha</label>
              <div className="input-wrap">
                <span className="input-icon" aria-hidden="true"><Lock size={18} /></span>
                <Input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  disabled={busy}
                  aria-invalid={fieldErrors.confirmPassword ? true : undefined}
                  aria-describedby={fieldErrors.confirmPassword ? "confirm-password-error" : undefined}
                  onChange={() => fieldErrors.confirmPassword && setFieldErrors((e) => ({ ...e, confirmPassword: undefined }))}
                  className="input has-icon"
                  placeholder="Repita a senha"
                />
              </div>
              {fieldErrors.confirmPassword ? (
                <p className="field-error" id="confirm-password-error" role="alert">{fieldErrors.confirmPassword}</p>
              ) : null}
            </div>
          ) : null}

          {message ? (
            <div
              className={`form-alert ${message.type === "error" ? "form-alert-error" : "form-alert-success"}`}
              role={message.type === "error" ? "alert" : "status"}
              aria-live={message.type === "error" ? "assertive" : "polite"}
            >
              {message.text}
            </div>
          ) : null}

          <Button type="submit" className="auth-submit" disabled={busy}>
            {busy ? <Loader2 size={18} className="spin" aria-hidden="true" /> : null}
            <span>{busy ? copy.submitting : copy.submit}</span>
            {!busy ? <ArrowRight size={18} aria-hidden="true" /> : null}
          </Button>
        </form>

        {!isSignUp ? (
          <p className="auth-switch">
            <Link href="/auth/forgot-password" className="text-link-btn">
              Esqueci minha senha
            </Link>
          </p>
        ) : null}

        <p className={isSignUp ? "auth-switch" : "auth-switch auth-switch-secondary"}>
          {copy.switchText}{" "}
          <Link
            href={copy.switchMode === "sign-in" ? "/auth/sign-in" : "/auth/sign-up"}
            className="text-link-btn"
            onClick={(event) => {
              event.preventDefault();
              switchMode(copy.switchMode);
            }}
          >
            {copy.switchAction}
          </Link>
        </p>

        <p className="auth-legal">
          Ao continuar, você concorda em usar a Animoteca para organizar sua coleção pessoal de animes.
        </p>
      </div>
    </section>
  );
}
