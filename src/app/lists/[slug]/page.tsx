import Link from "next/link";
import { upgradePosterUrl } from "@/lib/tmdb-image";
import { notFound } from "next/navigation";
import { ArrowLeft, Search, Star } from "lucide-react";
import { WorkspaceShell } from "@/components/workspace-shell";
import { SavedListButton } from "@/components/saved-list-button";
import { ProfileAccessState } from "@/components/profile-access-state";
import { getActiveProfile } from "@/lib/active-profile-server";
import { loadEditorialListDetail } from "@/lib/editorial-lists-server";
import { formatLabel, statusLabel, translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";
import { getEditorialListDefinition } from "@/lib/editorial-lists";

export const dynamic = "force-dynamic";


export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const definition = getEditorialListDefinition(slug);
  return { title: definition ? definition.title : translator(await getLocale())("listDetail.fallbackTitle") };
}

export default async function EditorialListPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const active = await getActiveProfile();
  if (active.state !== "ok") return <ProfileAccessState state={active.state} />;

  const locale = await getLocale();
  const t = translator(locale);
  const detail = await loadEditorialListDetail(slug, active.profile.id);
  if (!detail) notFound();
  const { definition, items, progress } = detail;
  const percent =
    progress.total > 0
      ? Math.round((progress.completed / progress.total) * 100)
      : 0;

  return (
    <WorkspaceShell>
      <section className="workspace-section" style={{ width: "min(100%, 1200px)" }}>
        <Link
          href="/lists"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            color: "var(--ink-muted)",
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          <ArrowLeft size={15} aria-hidden /> {t("listDetail.back")}
        </Link>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 18,
            marginTop: 18,
          }}
        >
          <div style={{ maxWidth: 680 }}>
            <p className="profile-kicker">{t("listDetail.kicker")}</p>
            <h1>{definition.title}</h1>
            <p className="workspace-lead">{definition.description}</p>
          </div>
          <SavedListButton profileId={active.profile.id} listSlug={definition.slug} />
        </div>

        <div style={{ display: "grid", gap: 8, marginTop: 26, maxWidth: 560 }}>
          <div
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t("listDetail.progress", {
              completed: progress.completed,
              total: progress.total,
              name: active.profile.name,
            })}
            style={{
              height: 8,
              overflow: "hidden",
              borderRadius: 999,
              background: "rgba(255,255,255,.09)",
            }}
          >
            <div
              style={{
                width: "100%",
                transform: `scaleX(${percent / 100})`,
                transformOrigin: "left",
                height: "100%",
                borderRadius: 999,
                background: "var(--brand)",
              }}
            />
          </div>
          <p style={{ color: "var(--ink-muted)", fontSize: 12 }}>
            {t("listDetail.progress", { completed: progress.completed, total: progress.total, name: active.profile.name })}{" "}
            · {t("lists.watching", { count: progress.watching })} ·{" "}
            {t("lists.inLibrary", { count: progress.inLibrary })}
          </p>
        </div>

        {progress.unresolved > 0 ? (
          <p
            className="catalog-state"
            role="note"
            style={{ marginTop: 20, textAlign: "left" }}
          >
            {t(progress.unresolved === 1 ? "listDetail.unresolvedOne" : "listDetail.unresolved", { count: progress.unresolved })}
          </p>
        ) : null}

        <ol
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))",
            gap: 16,
            listStyle: "none",
            margin: "28px 0 0",
            padding: 0,
          }}
        >
          {items.map((item, index) => {
            const meta = [
              item.year ? String(item.year) : null,
              item.format
                ? formatLabel(locale, item.format)
                : null,
              item.episodeCount ? t(item.episodeCount === 1 ? "listDetail.episodesOne" : "listDetail.episodes", { count: item.episodeCount }) : null,
            ]
              .filter(Boolean)
              .join(" · ");
            const badge = item.degraded
              ? t("listDetail.unresolvedBadge")
              : item.status
                ? statusLabel(locale, item.status)
                : t("listDetail.notInLibrary");
            const card = (
              <>
                <span
                  style={{
                    position: "relative",
                    display: "grid",
                    placeItems: "center",
                    aspectRatio: "2 / 3",
                    overflow: "hidden",
                    borderRadius: 9,
                    border: "1px solid var(--line)",
                    background: "var(--bg-soft)",
                    color: "var(--ink-dim)",
                    fontSize: 11,
                  }}
                >
                  {item.coverImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={upgradePosterUrl(item.coverImageUrl) ?? item.coverImageUrl}
                      alt=""
                      loading="lazy"
                      style={{
                        position: "absolute",
                        inset: 0,
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                      }}
                    />
                  ) : (
                    t("common.noCover")
                  )}
                  <span
                    aria-hidden
                    style={{
                      position: "absolute",
                      top: 7,
                      left: 7,
                      padding: "3px 7px",
                      borderRadius: 999,
                      background: "rgba(10,12,17,.85)",
                      color: "var(--ink)",
                      fontSize: 10,
                      fontWeight: 700,
                    }}
                  >
                    {index + 1}
                  </span>
                  {item.averageScore !== null ? (
                    <span
                      style={{
                        position: "absolute",
                        right: 7,
                        bottom: 7,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "3px 7px",
                        borderRadius: 999,
                        background: "rgba(10,12,17,.85)",
                        color: "var(--brand-ink)",
                        fontSize: 10,
                        fontWeight: 700,
                      }}
                    >
                      <Star size={11} aria-hidden /> {item.averageScore}%
                    </span>
                  ) : null}
                </span>
                <span style={{ display: "grid", gap: 5, paddingTop: 10 }}>
                  <strong style={{ fontSize: 13, lineHeight: 1.35 }}>
                    {item.displayTitle}
                  </strong>
                  {meta ? (
                    <small style={{ color: "var(--ink-dim)", fontSize: 11 }}>
                      {meta}
                    </small>
                  ) : null}
                  <span
                    style={{
                      justifySelf: "start",
                      padding: "3px 8px",
                      borderRadius: 999,
                      border: `1px solid ${
                        item.status === "COMPLETED"
                          ? "var(--line-strong)"
                          : "var(--line-strong)"
                      }`,
                      background:
                        item.status === "COMPLETED"
                          ? "var(--bg-soft)"
                          : "transparent",
                      color:
                        item.status === "COMPLETED"
                          ? "var(--ink)"
                          : "var(--ink-muted)",
                      fontSize: 10,
                      fontWeight: 600,
                    }}
                  >
                    {badge}
                  </span>
                </span>
              </>
            );
            return (
              <li key={`${item.searchTitle}-${index}`} style={{ minWidth: 0 }}>
                {item.href ? (
                  <Link href={item.href} style={{ display: "block" }}>
                    {card}
                  </Link>
                ) : (
                  <div>
                    {card}
                    <Link
                      href="/discover"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        marginTop: 9,
                        color: "var(--brand-ink)",
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    >
                      <Search size={13} aria-hidden /> {t("listDetail.searchDiscover")}
                    </Link>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </section>
    </WorkspaceShell>
  );
}
