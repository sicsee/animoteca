import type { ReactNode } from "react";
import Image from "next/image";
import { Clapperboard } from "lucide-react";
import { translator, type Locale } from "@/lib/i18n";

/**
 * Layout único do detalhe (2026-12-27): banner + sheet sobreposta,
 * o mesmo para anime já adicionado (/anime/[id]) e para prévia
 * AniList/TMDB ainda fora da lista. O que muda é só o conteúdo do
 * registro (editar x marcar/adicionar) — a estrutura é uma só.
 */
export function AnimeDetailLayout({
  locale,
  bannerUrl,
  posterUrl,
  title,
  kicker,
  alternativeTitles,
  meta,
  floating,
  register,
  synopsis,
  metadata,
  children,
}: {
  locale: Locale;
  bannerUrl: string | null;
  posterUrl: string | null;
  title: string;
  kicker: ReactNode;
  alternativeTitles?: string[];
  meta: ReactNode;
  floating: ReactNode;
  /** Editor do registro (sheet): status + estrelas + review. */
  register: ReactNode;
  synopsis: string;
  metadata: Array<[string, string]>;
  /** Seções extras dentro da sheet (registros, relações etc.). */
  children?: ReactNode;
}) {
  const t = translator(locale);
  return (
    <div className="anime-detail-page">
      <section className="anime-detail-hero">
        {bannerUrl && (
          <Image src={bannerUrl} alt="" fill priority quality={85} sizes="100vw" />
        )}
        <div className="anime-detail-shade" />
        {floating}
        <div className="anime-detail-summary">
          <div className="anime-detail-poster">
            {posterUrl ? (
              <Image
                src={posterUrl}
                alt={title}
                fill
                priority
               
                quality={90} sizes="360px"
              />
            ) : (
              <Clapperboard />
            )}
          </div>
          <div className="anime-detail-heading">
            <p className="profile-kicker">{kicker}</p>
            <h1>{title}</h1>
            {alternativeTitles && alternativeTitles.length > 0 && (
              <p className="anime-original-title">
                {alternativeTitles.join(" · ")}
              </p>
            )}
            <div className="anime-detail-meta">{meta}</div>
          </div>
        </div>
      </section>
      <div className="anime-detail-body anime-detail-sheet">
        <div id="seu-registro">{register}</div>
        <section className="anime-overview">
          <p className="profile-kicker">{t("detail.synopsis")}</p>
          <p>{synopsis}</p>
          {metadata.length > 0 && (
            <div className="anime-detail-meta">
              {metadata.map(([label, value]) => (
                <span key={label}>
                  <strong>{label}:</strong> {value}
                </span>
              ))}
            </div>
          )}
        </section>
        {children}
      </div>
    </div>
  );
}
