import { WorkspaceShell } from "@/components/workspace-shell";
import { AnimeCatalog } from "@/components/anime-catalog";
import { translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";
export async function generateMetadata() {
  return { title: translator(await getLocale())("nav.discover") };
}
export default function DiscoverPage() { return <WorkspaceShell><AnimeCatalog /></WorkspaceShell>; }
