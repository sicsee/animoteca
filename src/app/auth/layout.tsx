import Image from "next/image";
import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-shell">
      <header className="auth-mobile-brand">
        <Link href="/auth/sign-in" className="auth-brand" aria-label="Anime Plays">
          <span className="auth-brand-mark">
            <Image src="/logo.png" alt="" width={44} height={44} priority />
          </span>
          <span>Anime <strong>Plays</strong></span>
        </Link>
      </header>

      <aside className="auth-side" aria-label="Anime Plays">
        <div className="auth-side-inner">
          <Link href="/auth/sign-in" className="auth-brand" aria-label="Anime Plays">
            <span className="auth-brand-mark auth-brand-mark-large">
              <Image src="/logo.png" alt="" width={78} height={78} priority />
            </span>
            <span>Anime <strong>Plays</strong></span>
          </Link>

          <div className="auth-side-copy">
            <p className="auth-side-kicker">Seu espaço entre episódios</p>
            <h2>Histórias que ficam com você.</h2>
            <p>Guarde o que assistiu, o que sentiu e o que quer ver a seguir.</p>
          </div>

          <p className="auth-side-note">Um diário pessoal para quem vive boas histórias.</p>
        </div>
      </aside>

      <main className="auth-main">
        {children}
        <p className="auth-copyright">Anime Plays <span aria-hidden="true">·</span> Seu diário de animes</p>
      </main>
    </div>
  );
}
