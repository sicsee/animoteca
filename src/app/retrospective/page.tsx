import { WorkspaceShell } from "@/components/workspace-shell";
import { MonthlyRetrospectiveView } from "@/components/monthly-retrospective";
import { ProfileAccessState } from "@/components/profile-access-state";
import { getActiveProfile } from "@/lib/active-profile-server";
import { translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";
import {
  currentSaoPauloYearMonth,
  loadMonthlyRetrospective,
} from "@/lib/retrospective-server";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return { title: translator(await getLocale())("retro.title") };
}

function parseYearMonth(searchParams: {
  [key: string]: string | string[] | undefined;
}): { year: number; month: number } {
  const current = currentSaoPauloYearMonth();
  const rawYear = Array.isArray(searchParams.ano)
    ? searchParams.ano[0]
    : searchParams.ano;
  const rawMonth = Array.isArray(searchParams.mes)
    ? searchParams.mes[0]
    : searchParams.mes;
  const year = Number(rawYear);
  const month = Number(rawMonth);
  return {
    year:
      Number.isInteger(year) && year >= 1970 && year <= 2100
        ? year
        : current.year,
    month:
      Number.isInteger(month) && month >= 1 && month <= 12
        ? month
        : current.month,
  };
}

export default async function RetrospectivePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { year, month } = parseYearMonth(await searchParams);

  const active = await getActiveProfile();
  if (active.state !== "ok") return <ProfileAccessState state={active.state} />;

  const locale = await getLocale();
  const t = translator(locale);
  const data = await loadMonthlyRetrospective(active.profile.id, year, month);
  const current = currentSaoPauloYearMonth();
  const firstYear = Math.min(year, current.year - 6);
  const lastYear = Math.max(year, current.year);
  const yearOptions = Array.from(
    { length: lastYear - firstYear + 1 },
    (_, index) => lastYear - index,
  );

  return (
    <WorkspaceShell>
      <section className="workspace-section" style={{ width: "min(100%, 1200px)" }}>
        <p className="profile-kicker">{t("retro.kicker")}</p>
        <h1>{t("retro.title")}</h1>
        <p className="workspace-lead">
          {t("retro.lead", { name: active.profile.name })}
        </p>
        <MonthlyRetrospectiveView
          data={data}
          profileName={active.profile.name}
          yearOptions={yearOptions}
          locale={locale}
        />
      </section>
    </WorkspaceShell>
  );
}
