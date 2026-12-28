import { redirect } from "next/navigation";
import { WorkspaceShell } from "@/components/workspace-shell";
import { AnimeCatalog } from "@/components/anime-catalog";
import { translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";
import { getActiveProfile } from "@/lib/active-profile-server";

export async function generateMetadata() {
  return { title: translator(await getLocale())("nav.discover") };
}

export default async function DiscoverPage() {
  const active = await getActiveProfile();
  if (active.state === "unauthenticated") redirect("/auth/sign-in");
  return (
    <WorkspaceShell>
      <AnimeCatalog
        initialProfileId={active.state === "ok" ? active.profile.id : ""}
        initialDefaultAddStatus={
          active.state === "ok" ? active.profile.defaultAddStatus : undefined
        }
      />
    </WorkspaceShell>
  );
}
