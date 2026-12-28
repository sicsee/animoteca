import { WorkspaceShell } from "@/components/workspace-shell";
import { SettingsForm } from "@/components/settings-form";
import { AccountDeleteForm } from "@/components/account-delete-form";
import { ProfileSettingsForm } from "@/components/profile-settings-form";
import { ProfileAccessState } from "@/components/profile-access-state";
import { getActiveProfile } from "@/lib/active-profile-server";
import { translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = translator(await getLocale());
  return { title: t("settings.title") };
}

export default async function SettingsPage() {
  const active = await getActiveProfile();
  if (active.state !== "ok") return <ProfileAccessState state={active.state} />;

  const t = translator(await getLocale());

  return (
    <WorkspaceShell>
      <section className="workspace-section settings-page">
        <p className="profile-kicker">{t("settings.kicker")}</p>
        <h1>{t("settings.title")}</h1>
        <p className="workspace-lead">
          {t("settings.lead", { name: active.profile.name })}
        </p>
        <div className="settings-grid">
          <ProfileSettingsForm profile={active.profile} />
          <SettingsForm profileId={active.profile.id} />
          <AccountDeleteForm />
        </div>
      </section>
    </WorkspaceShell>
  );
}
