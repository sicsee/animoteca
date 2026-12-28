import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { getTrendingAnilistAnime } from "@/lib/anilist";
import { translator } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";
import { upgradePosterUrl } from "@/lib/tmdb-image";

export const dynamic = "force-dynamic";

/** Capas de reserva se o AniList não responder (sem inventar anime). */
const FALLBACK_TILES = 9;

/**
 * Tela inicial pré-login (base aprovada 2026-12-27): mosaico de capas
 * em alta (AniList) + sheet com Começar/Entrar. Só deslogado —
 * logado vai direto para a home.
 */
export default async function HomePage() {
  const { data } = await auth.getSession();
  if (data?.user) redirect("/app");

  const t = translator(await getLocale());
  let covers: Array<{ title: string; coverImageUrl: string | null }> = [];
  try {
    covers = (await getTrendingAnilistAnime(9)).map((anime) => ({
      title: anime.displayTitle,
      coverImageUrl: anime.coverImageUrl,
    }));
  } catch {
    covers = [];
  }
  const tiles =
    covers.length >= 6
      ? covers.slice(0, 9)
      : Array.from({ length: FALLBACK_TILES }, () => ({
          title: "",
          coverImageUrl: null,
        }));

  return (
    <main className="welcome-page">
      <div className="welcome-mosaic" aria-hidden="true">
        {tiles.map((tile, index) => (
          <span key={index} className="welcome-tile">
            {tile.coverImageUrl ? (
              <Image
                src={upgradePosterUrl(tile.coverImageUrl) ?? tile.coverImageUrl}
                alt=""
                fill
                quality={85} sizes="(max-width: 640px) 50vw, 440px"
               
                priority={index < 3}
              />
            ) : (
              <span className="welcome-tile-empty" />
            )}
            {tile.title && <span className="welcome-tile-title">{tile.title}</span>}
          </span>
        ))}
      </div>
      <section className="welcome-sheet">
        <p className="welcome-logo">
          <Image src="/logo.png" alt="" width={34} height={34} />
          <span>
            Anime <b>Plays</b>
          </span>
        </p>
        <h1>{t("welcome.title")}</h1>
        <p>{t("welcome.lead")}</p>
        <Link href="/auth/sign-up" className="welcome-btn welcome-btn--primary">
          {t("welcome.start")}
        </Link>
        <Link href="/auth/sign-in" className="welcome-btn welcome-btn--ghost">
          {t("welcome.signIn")}
        </Link>
      </section>
    </main>
  );
}
