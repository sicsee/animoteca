import type { Metadata } from "next";
import { ProfileManager } from "@/components/profile-manager";
import { translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(await getLocale());
  return { title: t("profiles.whoWatching"), description: t("profiles.lead") };
}

export default function ProfilesPage() {
  return <main className="profile-page"><ProfileManager /></main>;
}
