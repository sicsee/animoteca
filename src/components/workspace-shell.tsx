"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Home, ListVideo, Plus, Search } from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import type { MessageKey } from "@/lib/i18n";
import { playUiSound, primeUiSounds } from "@/lib/ui-sounds";

type Profile = { id: string; name: string; color: string; avatarUrl: string | null };
type NavItem = { href: string; labelKey: MessageKey; icon: typeof Home; match: (path: string) => boolean };


/**
 * Casca do app na base aprovada (2026-12-27): dock flutuante em pílula
 * com o item ativo expandido (ícone + texto) — Início, Buscar, +
 * vermelho (adicionar), Minha lista e Perfil. Destinos secundários
 * (Quero ver, listas, histórico, retrospectiva, configurações, trocar
 * perfil) moram na página do Perfil.
 */
export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useLocale();
  const [profile, setProfile] = useState<Profile | null>(null);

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


  const items: NavItem[] = [
    { href: "/app", labelKey: "nav.home", icon: Home, match: (path) => path === "/app" },
    { href: "/discover", labelKey: "nav.search", icon: Search, match: (path) => path.startsWith("/discover") },
    { href: "/library", labelKey: "nav.myList", icon: ListVideo, match: (path) => path.startsWith("/library") || path.startsWith("/watchlist") },
    {
      href: profile ? `/profiles/${profile.id}` : "/profiles",
      labelKey: "nav.profile",
      icon: Home,
      match: (path) => path.startsWith("/profiles") || path.startsWith("/settings"),
    },
  ];

  const dockLink = (item: NavItem) => {
    const active = item.match(pathname);
    const Icon = item.icon;
    const isProfile = item.labelKey === "nav.profile";
    return (
      <Link
        key={item.labelKey}
        href={item.href}
        onClick={() => playUiSound("nav")}
        aria-current={active ? "page" : undefined}
        aria-label={isProfile && profile ? `${t("nav.profile")}: ${profile.name}` : t(item.labelKey)}
        className={`dock-item${active ? " is-active" : ""}`}
      >
        {isProfile ? (
          <span
            className="workspace-avatar workspace-avatar--bar"
            aria-hidden="true"
            style={{ background: profile?.color ?? "#c8100a" }}
          >
            {profile?.avatarUrl ? <img src={profile.avatarUrl} alt="" /> : profile?.name.slice(0, 1) ?? "·"}
          </span>
        ) : (
          <Icon size={21} aria-hidden />
        )}
        <span className="dock-label">{t(item.labelKey)}</span>
      </Link>
    );
  };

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

      <nav className="dock" aria-label={t("nav.mainMenu")}>
        {dockLink(items[0])}
        {dockLink(items[1])}
        <Link
          href="/discover?novo=1"
          onClick={() => playUiSound("nav")}
          aria-label={t("nav.add")}
          className="dock-add"
        >
          <Plus size={24} aria-hidden />
        </Link>
        {dockLink(items[2])}
        {dockLink(items[3])}
      </nav>
    </div>
  );
}
