"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bookmark,
  BookOpen,
  Ellipsis,
  History,
  Home,
  ListChecks,
  Plus,
  Settings,
  Sparkles,
  Users,
} from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import type { MessageKey } from "@/lib/i18n";
import { playUiSound, primeUiSounds } from "@/lib/ui-sounds";

type Profile = { id: string; name: string; color: string; avatarUrl: string | null };
type NavItem = { href: string; labelKey: MessageKey; icon: typeof Home };

/** Destinos secundários, atrás do "Mais" da barra inferior. */
const moreItems: NavItem[] = [
  { href: "/watchlist", labelKey: "nav.watchlist", icon: Bookmark },
  { href: "/lists", labelKey: "nav.lists", icon: ListChecks },
  { href: "/history", labelKey: "nav.history", icon: History },
  { href: "/retrospective", labelKey: "nav.retrospective", icon: Sparkles },
  { href: "/settings", labelKey: "nav.settings", icon: Settings },
];

/**
 * Casca do app na versão A "Prateleira por status" (2026-12-27):
 * barra inferior fixa de largura total substituindo o dock flutuante —
 * Início, Biblioteca, + vermelho central (adicionar/buscar), Perfil
 * e Mais (Quero ver, listas, histórico, retrospectiva, configurações
 * e trocar perfil, fora do caminho do dia a dia).
 */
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

  const isActive = (href: string) =>
    pathname === href || (href === "/lists" && pathname.startsWith("/lists/"));
  const moreActive = moreItems.some((item) => isActive(item.href));
  const profileActive = pathname.startsWith("/profiles");
  const profileHref = profile ? `/profiles/${profile.id}` : "/profiles";

  const switchProfile = () => {
    void fetch("/api/profiles/active", { method: "DELETE" });
    localStorage.removeItem("anime-plays-profile");
    window.location.assign("/profiles");
  };

  const barLink = (href: string, labelKey: MessageKey, Icon: typeof Home, active: boolean) => (
    <Link
      href={href}
      onClick={() => playUiSound("nav")}
      aria-current={active ? "page" : undefined}
      className={`bottom-bar-item${active ? " is-active" : ""}`}
    >
      <Icon size={21} aria-hidden />
      <span>{t(labelKey)}</span>
    </Link>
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
        <>
          <div className="sheet-scrim sheet-scrim--light" onClick={() => setMoreOpen(false)} aria-hidden="true" />
          <nav className="bottom-bar-more" id="bottom-bar-more" aria-label={t("nav.more")}>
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
            <button type="button" onClick={switchProfile}>
              <Users size={20} aria-hidden />
              <span>{t("nav.switchProfile")}</span>
            </button>
          </nav>
        </>
      )}

      <nav className="bottom-bar" aria-label={t("nav.mainMenu")}>
        {barLink("/app", "nav.home", Home, isActive("/app"))}
        {barLink("/library", "nav.shortLibrary", BookOpen, isActive("/library"))}
        <Link
          href="/discover"
          onClick={() => playUiSound("nav")}
          aria-current={isActive("/discover") ? "page" : undefined}
          aria-label={t("nav.add")}
          className={`bottom-bar-add${isActive("/discover") ? " is-active" : ""}`}
        >
          <Plus size={28} aria-hidden />
        </Link>
        <Link
          href={profileHref}
          onClick={() => playUiSound("nav")}
          aria-current={profileActive ? "page" : undefined}
          aria-label={profile ? `${t("nav.profile")}: ${profile.name}` : t("nav.profile")}
          className={`bottom-bar-item${profileActive ? " is-active" : ""}`}
        >
          <span
            className="workspace-avatar workspace-avatar--bar"
            aria-hidden="true"
            style={{ background: profile?.color ?? "#c8100a" }}
          >
            {profile?.avatarUrl ? <img src={profile.avatarUrl} alt="" /> : profile?.name.slice(0, 1) ?? "·"}
          </span>
          <span>{t("nav.profile")}</span>
        </Link>
        <button
          ref={moreButtonRef}
          type="button"
          className={`bottom-bar-item${moreActive ? " is-active" : ""}`}
          aria-expanded={moreOpen}
          aria-controls="bottom-bar-more"
          aria-haspopup="true"
          onClick={() => setMoreOpen((value) => !value)}
        >
          <Ellipsis size={21} aria-hidden />
          <span>{t("nav.more")}</span>
        </button>
      </nav>
    </div>
  );
}
