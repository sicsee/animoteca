import type { Metadata } from "next";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata: Metadata = {
  title: "Entrar",
  description: "Entre na sua conta do Animoteca para acessar sua coleção de animes.",
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ "senha-redefinida"?: string }>;
}) {
  const params = await searchParams;
  return <SignInForm initialMode="sign-in" passwordReset={params["senha-redefinida"] === "1"} />;
}
