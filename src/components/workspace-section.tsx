import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { WorkspaceShell } from "@/components/workspace-shell";
import { translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";

export async function WorkspaceSection({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  const t = translator(await getLocale());
  return <WorkspaceShell><section className="workspace-section"><p className="profile-kicker">Anime Plays</p><h1>{title}</h1><p className="workspace-lead">{description}</p>{children ?? <div className="workspace-empty"><p>{t("workspace.empty")}</p><Link href="/discover">{t("common.exploreAnime")} <ArrowUpRight size={15} /></Link></div>}</section></WorkspaceShell>;
}
