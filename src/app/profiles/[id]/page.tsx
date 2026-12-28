import { redirect } from "next/navigation";

/** Sem perfis: a página da conta é /account. */
export default function ProfilePage() { redirect("/account"); }
