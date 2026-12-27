import { WorkspaceShell } from "@/components/workspace-shell";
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
  return (
    <WorkspaceShell>
      <AnimeLibrary initialStatus="WATCHLIST" searchParams={await searchParams} />
    </WorkspaceShell>
  );
}
