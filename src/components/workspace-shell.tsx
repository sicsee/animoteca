"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BookOpen, Bookmark, Compass, Ellipsis, History, Home, ListChecks, Settings, Sparkles } from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import type { MessageKey } from "@/lib/i18n";
import { playUiSound, primeUiSounds } from "@/lib/ui-sounds";

type Profile = { id: string; name: string; color: string; avatarUrl: string | null };
type NavItem = { href: string; labelKey: MessageKey; shortLabelKey?: MessageKey; icon: typeof Home };
const items: NavItem[] = [
  { href: "/app", labelKey: "nav.home", icon: Home },
  { href: "/library", labelKey: "nav.library", shortLabelKey: "nav.shortLibrary", icon: BookOpen },
  { href: "/watchlist", labelKey: "nav.watchlist", shortLabelKey: "nav.shortWatchlist", icon: Bookmark },
  { href: "/discover", labelKey: "nav.discover", icon: Compass },
  { href: "/history", labelKey: "nav.history", icon: History },
  { href: "/lists", labelKey: "nav.lists", icon: ListChecks },
  { href: "/retrospective", labelKey: "nav.retrospective", icon: Sparkles },
  { href: "/settings", labelKey: "nav.settings", icon: Settings },
];
/** Celular: 4 principais no dock + "Mais" com os outros 4 (cabe em 360px). */
const primaryItems = items.slice(0, 4);
const moreItems = items.slice(4);

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useLocale();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const load = async () => {
      const id = localStorage.getItem("anime-plays-profile");
      if (!id) { window.location.replace("/profiles"); return; }
      try {
        const response = await fetch("/api/profiles", { cache: "no-store" });
        if (!response.ok) throw new Error();
        const { profiles } = await response.json();
        const found = profiles.find((item: Profile) => item.id === id);
        if (!found) { localStorage.removeItem("anime-plays-profile"); window.location.replace("/profiles"); return; }
        setProfile(found);
        primeUiSounds(found.id);
      } catch { window.location.replace("/profiles"); }
    };
    void load();
  }, []);
  useEffect(() => setMoreOpen(false), [pathname]);
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMoreOpen(false);
        moreButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [moreOpen]);
  const isActive = (href: string) => pathname === href || (href === "/lists" && pathname.startsWith("/lists/"));
  const moreActive = moreItems.some((item) => isActive(item.href));
  const switchProfile = () => {
    void fetch("/api/profiles/active", { method: "DELETE" });
    localStorage.removeItem("anime-plays-profile");
    window.location.assign("/profiles");
  };
  const dockLink = ({ href, labelKey, shortLabelKey, icon: Icon }: NavItem, short: boolean) => (
    <li key={href}>
      <Link
        href={href}
        onClick={() => playUiSound("nav")}
        aria-current={isActive(href) ? "page" : undefined}
        aria-label={short ? undefined : t(labelKey)}
        data-label={t(labelKey)}
        className={`dock-item${isActive(href) ? " is-active" : ""}`}
      >
        <Icon size={20} aria-hidden />
        <span className="dock-label">{t(short && shortLabelKey ? shortLabelKey : labelKey)}</span>
      </Link>
    </li>
  );
  return (
    <div className="workspace-layout">
      <a href="#conteudo" className="skip-link">{t("nav.skipToContent")}</a>
      <header className="workspace-topbar">
        <Link href="/app" className="workspace-brand">
          <Image src="/logo.png" alt="" width={40} height={40} />
          <span>Anime <b>Plays</b></span>
        </Link>
        <span className="workspace-topbar-tagline" aria-hidden="true">{t("nav.tagline")}</span>
      </header>
      <main id="conteudo" tabIndex={-1} className="workspace-main">{children}</main>
      {moreOpen && (
        <nav className="dock-more-panel" id="dock-more-panel" aria-label={t("nav.more")}>
          {moreItems.map(({ href, labelKey, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={() => playUiSound("nav")}
              aria-current={isActive(href) ? "page" : undefined}
              className={isActive(href) ? "is-active" : ""}
            >
              <Icon size={20} aria-hidden />
              <span>{t(labelKey)}</span>
            </Link>
          ))}
        </nav>
      )}
      <nav className="workspace-dock" aria-label={t("nav.mainMenu")}>
        <ul className="dock-list dock-list--desktop">
          {items.map((item) => dockLink(item, false))}
        </ul>
        <ul className="dock-list dock-list--mobile">
          {primaryItems.map((item) => dockLink(item, true))}
          <li>
            <button
              ref={moreButtonRef}
              type="button"
              className={`dock-item${moreActive ? " is-active" : ""}`}
              aria-expanded={moreOpen}
              aria-controls="dock-more-panel"
              aria-haspopup="true"
              onClick={() => setMoreOpen((value) => !value)}
            >
              <Ellipsis size={20} aria-hidden />
              <span className="dock-label">{t("nav.more")}</span>
            </button>
          </li>
        </ul>
        <span className="dock-divider" aria-hidden="true" />
        <button
          type="button"
          className="dock-item dock-profile"
          data-label={t("nav.switchProfile")}
          aria-label={`${profile?.name ?? t("nav.profile")}: ${t("nav.switchProfile")}`}
          onClick={switchProfile}
        >
          <span className="workspace-avatar" aria-hidden="true" style={{ background: profile?.color ?? "#c8100a" }}>
            {profile?.avatarUrl ? <img src={profile.avatarUrl} alt="" /> : profile?.name.slice(0, 1) ?? "·"}
          </span>
        </button>
      </nav>
    </div>
  );
}
