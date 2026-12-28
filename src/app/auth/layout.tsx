import Image from "next/image";
import Link from "next/link";
import { getTrendingAnilistAnime } from "@/lib/anilist";
import { upgradePosterUrl } from "@/lib/tmdb-image";

/**
 * Layout novo de autenticação (2026-12-28, pedido do Nicolas):
 * parede de prateleiras com capas reais em alta (AniList) de um
 * lado, formulário editorial em papel creme do outro. No celular,
 * a prateleira vira faixa no topo e o formulário empilha abaixo.
 * Sem capas (AniList fora), as prateleiras ficam com lombadas
 * vazias — nenhum anime inventado.
 */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  let covers: Array<{ title: string; coverImageUrl: string | null }> = [];
  try {
    covers = (await getTrendingAnilistAnime(12)).map((anime) => ({
      title: anime.displayTitle,
      coverImageUrl: anime.coverImageUrl,
    }));
  } catch {
    covers = [];
  }
  const shelves = [covers.slice(0, 4), covers.slice(4, 8), covers.slice(8, 12)];

  return (
    <div className="auth-shell">
      <aside className="auth-wall" aria-label="Animoteca">
        <Link href="/" className="auth-brand" aria-label="Animoteca — voltar ao início">
          <span className="auth-brand-mark">
            <Image src="/logo.png" alt="" width={52} height={52} priority />
          </span>
          <span className="auth-wordmark">
            Animo<strong>teca</strong>
          </span>
        </Link>

        <div className="auth-shelves" aria-hidden="true">
          {shelves.map((shelf, shelfIndex) => (
            <div key={shelfIndex} className="auth-shelf">
              <div className="auth-shelf-books">
                {(shelf.length ? shelf : [null, null, null, null]).map((cover, index) =>
                  cover?.coverImageUrl ? (
                    <span key={index} className="auth-book">
                      <Image
                        src={upgradePosterUrl(cover.coverImageUrl) ?? cover.coverImageUrl}
                        alt=""
                        fill
                        quality={85}
                        sizes="(max-width: 860px) 22vw, 150px"
                        priority={shelfIndex === 0 && index < 2}
                      />
                    </span>
                  ) : (
                    <span key={index} className="auth-book auth-book-empty" />
                  ),
                )}
              </div>
              <span className="auth-shelf-board" />
            </div>
          ))}
        </div>

        <div className="auth-wall-copy">
          <h2>Sua coleção de animes, do seu jeito.</h2>
          <p>Já assistiu, está assistindo, quer assistir — tudo guardado na sua prateleira, com nota e review.</p>
        </div>
      </aside>

      <main className="auth-main">
        {children}
        <p className="auth-copyright">
          Animoteca <span aria-hidden="true">·</span> Sua coleção de animes
        </p>
      </main>
    </div>
  );
}
