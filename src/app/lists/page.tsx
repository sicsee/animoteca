import { WorkspaceShell } from "@/components/workspace-shell";
import { EditorialListsGrid } from "@/components/editorial-lists-grid";
import { ProfileAccessState } from "@/components/profile-access-state";
import { getActiveProfile } from "@/lib/active-profile-server";
import { loadEditorialListCards } from "@/lib/editorial-lists-server";
import { translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return { title: translator(await getLocale())("lists.title") };
}

export default async function ListsPage() {
  const active = await getActiveProfile();
  if (active.state !== "ok") return <ProfileAccessState state={active.state} />;

  const t = translator(await getLocale());
  const cards = await loadEditorialListCards(active.profile.id);

  return (
    <WorkspaceShell>
      <section className="workspace-section" style={{ width: "min(100%, 1200px)" }}>
        <p className="profile-kicker">{t("lists.kicker")}</p>
        <h1>{t("lists.title")}</h1>
        <p className="workspace-lead">
          {t("lists.lead", { name: active.profile.name })}
        </p>
        <EditorialListsGrid cards={cards} profileId={active.profile.id} />
        <p
          style={{
            marginTop: 26,
            color: "var(--ink-dim)",
            fontSize: 11,
            lineHeight: 1.6,
          }}
        >
          {t("lists.attribution")}
        </p>
      </section>
    </WorkspaceShell>
  );
}
