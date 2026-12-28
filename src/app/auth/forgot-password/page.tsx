import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Redefinir senha",
  description: "Redefina sua senha da Animoteca com um código enviado para o seu e-mail.",
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
