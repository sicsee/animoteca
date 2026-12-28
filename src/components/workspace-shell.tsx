"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Bell, Home, ListVideo, Plus, Search, X } from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import type { MessageKey } from "@/lib/i18n";
import { playUiSound, primeUiSounds } from "@/lib/ui-sounds";
import { resolveActiveProfile } from "@/lib/active-profile-client";

type Profile = { id: string; name: string; color: string; avatarUrl: string | null };
type ShellNotification = {
  id: string;
  kind: "sequel" | "airing" | "upcoming";
  title: string;
  detail: string | null;
  href: string;
  posterUrl: string | null;
};
type NavItem = { href: string; labelKey: MessageKey; icon: typeof Home; match: (path: string) => boolean };


/**
 * Casca do app na base aprovada (2026-12-27): dock flutuante em pílula
 * com o item ativo expandido (ícone + texto) — Início, Buscar, +
 * vermelho (adicionar), Minha lista e Perfil. Destinos secundários
 * (Quero assistir, listas, histórico, retrospectiva, configurações,
 * trocar de perfil e sair da conta) moram na página do Perfil.
 */
export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useLocale();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [notifications, setNotifications] = useState<ShellNotification[]>([]);
  const [bellOpen, setBellOpen] = useState(false);
  const [clearingBell, setClearingBell] = useState(false);
  const [bellClearError, setBellClearError] = useState(false);

  useEffect(() => {
    // Tracker: perfil ativo vem do cookie/servidor (ou do aparelho,
    // no legado) — nunca desvia para a seleção de perfis. Seleção
    // só ao trocar de perfil, pela página do Perfil.
    const load = async () => {
      const result = await resolveActiveProfile();
      if (result.status === "unauthenticated") {
        window.location.replace("/auth/sign-in");
        return;
      }
      if (result.status === "ok") {
        setProfile(result.profile);
        primeUiSounds(result.profile.id);
      }
      // Erro de rede: mantém a casca; a página mostra o próprio estado.
    };
    void load();
    // Sino do header: busca depois do primeiro paint, sem travar a tela.
    const timer = window.setTimeout(() => {
      void fetch("/api/notifications", { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          if (Array.isArray(data?.notifications)) {
            setNotifications(data.notifications);
          }
        })
        .catch(() => {});
    }, 600);
    return () => window.clearTimeout(timer);
  }, []);


  async function clearNotifications() {
    if (!notifications.length || clearingBell) return;
    setClearingBell(true);
    setBellClearError(false);
    try {
      const response = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: notifications.map((item) => item.id) }),
      });
      if (!response.ok) throw new Error("clear failed");
      setNotifications([]);
    } catch {
      setBellClearError(true);
    } finally {
      setClearingBell(false);
    }
  }

  const items: NavItem[] = [
    { href: "/app", labelKey: "nav.home", icon: Home, match: (path) => path === "/app" },
    { href: "/discover", labelKey: "nav.search", icon: Search, match: (path) => path.startsWith("/discover") },
    { href: "/library", labelKey: "nav.myList", icon: ListVideo, match: (path) => path.startsWith("/library") || path.startsWith("/watchlist") },
    {
      href: "/account",
      labelKey: "nav.profile",
      icon: Home,
      match: (path) => path.startsWith("/account") || path.startsWith("/settings"),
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
        {/* Desktop AC2 (≥1024px): nav textual + busca no topo.
            Oculta no mobile, onde o dock segue como aprovado. */}
        <nav className="desktop-nav" aria-label={t("nav.mainMenu")}>
          {[
            { href: "/app", labelKey: "nav.home" as MessageKey, active: pathname === "/app" },
            { href: "/discover", labelKey: "nav.search" as MessageKey, active: pathname.startsWith("/discover") },
            { href: "/library", labelKey: "nav.myList" as MessageKey, active: pathname.startsWith("/library") || pathname.startsWith("/watchlist") },
            { href: "/lists", labelKey: "nav.lists" as MessageKey, active: pathname.startsWith("/lists") },
            { href: "/history", labelKey: "nav.history" as MessageKey, active: pathname.startsWith("/history") },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => playUiSound("nav")}
              aria-current={item.active ? "page" : undefined}
              className={item.active ? "is-active" : undefined}
            >
              {t(item.labelKey)}
            </Link>
          ))}
        </nav>
        <form className="desktop-search" action="/discover" method="get" role="search">
          <Search size={16} aria-hidden />
          <input name="q" type="search" placeholder={t("catalog.searchPlaceholder")} aria-label={t("nav.search")} />
        </form>
        <Link href="/discover?novo=1" className="desktop-add" onClick={() => playUiSound("nav")}>
          <Plus size={17} aria-hidden /> Adicionar
        </Link>
        <div className="workspace-topbar-actions">
          <button
            type="button"
            className="workspace-bell"
            aria-label={t("bell.label")}
            aria-expanded={bellOpen}
            onClick={() => setBellOpen(true)}
          >
            <Bell size={20} aria-hidden />
            {notifications.length > 0 && (
              <span className="workspace-bell-dot" aria-hidden="true" />
            )}
          </button>
          {profile && (
            <Link
              href="/account"
              className="workspace-profile-chip"
              aria-label={`${t("nav.profile")}: ${profile.name}`}
            >
              <span
                className="workspace-avatar workspace-avatar--bar"
                aria-hidden="true"
                style={{ background: profile.color }}
              >
                {profile.avatarUrl ? (
                  <img src={profile.avatarUrl} alt="" />
                ) : (
                  profile.name.slice(0, 1)
                )}
              </span>
              <span>{profile.name}</span>
            </Link>
          )}
        </div>
      </header>
      {bellOpen && (
        <>
          <div className="sheet-scrim" onClick={() => setBellOpen(false)} aria-hidden="true" />
          <section className="status-sheet home-sheet" role="dialog" aria-label={t("bell.title")}>
            <div className="status-sheet-head">
              <div className="status-sheet-who">
                <h2>{t("bell.title")}</h2>
              </div>
              <button type="button" className="status-sheet-close" aria-label={t("common.close")} onClick={() => setBellOpen(false)}>
                <X size={20} aria-hidden />
              </button>
            </div>
            {notifications.length > 0 && (
              <button
                type="button"
                className="home-bell-clear"
                onClick={() => void clearNotifications()}
                disabled={clearingBell}
                aria-busy={clearingBell}
              >
                {clearingBell ? t("bell.clearing") : t("bell.clear")}
              </button>
            )}
            {bellClearError && (
              <p className="home-bell-clear-error" role="alert">{t("bell.clearError")}</p>
            )}
            {notifications.length ? (
              <div className="home-list">
                {notifications.map((item) => (
                  <Link key={item.id} href={item.href} className="home-list-row" onClick={() => setBellOpen(false)}>
                    <span className="home-list-cover">
                      {item.posterUrl ? (
                        <Image src={item.posterUrl} alt="" fill sizes="56px" />
                      ) : (
                        <Bell size={18} aria-hidden />
                      )}
                    </span>
                    <span className="home-list-info">
                      <b>
                        {item.kind === "sequel"
                          ? t("bell.sequel", { title: item.title })
                          : item.kind === "airing"
                            ? t("bell.airing", { title: item.title })
                            : t("bell.upcoming", { title: item.title })}
                      </b>
                      {item.detail && <small>{item.detail}</small>}
                    </span>
                    <span className="home-go" aria-hidden="true">
                      <ArrowRight size={17} />
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="home-bell-empty">{t("bell.empty")}</p>
            )}
          </section>
        </>
      )}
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
