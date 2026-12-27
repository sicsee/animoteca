/**
 * Skeleton de página (Fase 5): placeholder enquanto a rota carrega.
 * Usa a classe .skeleton do globals.css (shimmer que respeita
 * prefers-reduced-motion). Puramente decorativo: aria-hidden, com
 * role="status" no contêiner para leitores de tela.
 */
export function PageSkeleton({ label = "Carregando…" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} style={{ padding: "28px clamp(16px, 4vw, 48px)", maxWidth: 1240, margin: "0 auto", width: "100%" }}>
      <div aria-hidden="true" style={{ display: "grid", gap: 22 }}>
        <div className="skeleton" style={{ height: 34, width: "min(320px, 70%)", borderRadius: 10 }} />
        <div className="skeleton" style={{ height: 16, width: "min(520px, 90%)", borderRadius: 8 }} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 16 }}>
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} style={{ display: "grid", gap: 8 }}>
              <div className="skeleton" style={{ aspectRatio: "2 / 3", borderRadius: 14 }} />
              <div className="skeleton" style={{ height: 13, width: "85%", borderRadius: 6 }} />
              <div className="skeleton" style={{ height: 11, width: "55%", borderRadius: 6 }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
