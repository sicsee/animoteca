import { WorkspaceShell } from "@/components/workspace-shell";
import { redirect } from "next/navigation";
import { getActiveProfile } from "@/lib/active-profile-server";
import { AnimeLibrary } from "@/components/anime-library";

import { translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";
export async function generateMetadata() {
  return { title: translator(await getLocale())("nav.watchlist") };
}

export default async function WatchlistPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const active = await getActiveProfile();
  if (active.state === "unauthenticated") redirect("/auth/sign-in");
  return (
    <WorkspaceShell>
      <AnimeLibrary
        initialStatus="WATCHLIST"
        searchParams={await searchParams}
        initialProfileId={active.state === "ok" ? active.profile.id : ""}
        initialDefaultSort={
          active.state === "ok" ? active.profile.defaultLibrarySort : undefined
        }
      />
    </WorkspaceShell>
  );
}
