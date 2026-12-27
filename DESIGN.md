# Anime Plays — Design

## Direção atual (2026-12-26, pedido do Nicolas)

A mistura Capas + Próximo episódio ficou colorida demais e fugia da
logo. Refinamento: **padronizar pela logo, dock flutuante no lugar da
sidebar, componentes consistentes e animação de feedback**. Adulto,
prático, sem gradiente de marca, glow ou glass. **As capas são a cor
da tela**; a interface é índigo-tinta com um único acento.

Logo (`public/logo.png`): máscara kitsune branca/lavanda, traço índigo
(~`#3040a0`–`#5060b0`), sol vermelho (~`#c8100a`). A paleta deriva
dela e de mais nada.

Anti-referências (não voltar): streaming genérico "AI SLOP" (gradiente
roxo/rosa, glow, glass, cards uniformes), "diário impresso" quadrado
de cores mortas, "Opening" multicolorida (cor por status/função),
fundo quente âmbar da mistura anterior.

## Paleta

Tokens em `src/app/globals.css` (`:root`); equivalentes oklch para os
tokens shadcn em `:root` e `.dark` (hue índigo ~265, primary =
vermelho do sol, ring = índigo claro).

| Token | Valor | Papel |
|---|---|---|
| `--bg` | `#0e1120` | fundo — índigo-tinta sólido |
| `--bg-elev` | `#161a2e` | superfície (cards, dock, painéis) |
| `--bg-soft` | `#1f2440` | superfície elevada/hover, fallback de capa |
| `--ink` | `#f2f3fa` | texto principal (lavanda-branco da máscara) |
| `--ink-muted` | `#b9bdd6` | texto secundário |
| `--ink-dim` | `#8b90ad` | metadados |
| `--line` / `--line-strong` | `#262b47` / `#39406a` | bordas |
| `--brand` | `#c8100a` | **acento único** (sol): fundo de botão primário, pílula ativa do dock, progresso |
| `--brand-ink` | `#e8452f` | acento como texto/ícone sobre escuro |
| `--brand-deep` / `--brand-soft` | `#a30d08` / vermelho 14% | borda/fundo tingido do acento |
| `--on-brand` | `#ffffff` | texto sobre `--brand` |
| `--indigo` / `--indigo-deep` | `#5060b0` / `#3040a0` | traço da logo |
| `--link` / `--link-soft` | `#93a5f5` / índigo claro 14% | **só** links, info e foco visível |

Regras:

- `--brand`, não `--accent`: `--accent` é a superfície de hover do
  shadcn e sobrescreveria o acento da marca.
- Vermelho é ação/estado atual, nunca decoração espalhada. Link é
  índigo claro, nunca vermelho (não confundir com ação primária).
- **Status sem arco-íris**: chip neutro (superfície `--bg-soft` +
  texto), no máximo o ponto muda — assistindo = `--brand-ink`,
  concluído = `--ink` cheio, demais = `--ink-dim`; pausado mantém
  borda tracejada. Chip sempre com texto (nunca só cor). Episódio
  assistido: check `--ink` cheio, sem verde.
- **Estrelas de nota preenchidas = `--brand-ink`** (vermelho do sol),
  vazias = `--ink-dim` apagado; número da nota em `--ink`. Escolha:
  vermelho liga a nota ao acento único sem criar um "amarelo de
  estrela" novo; ink cheio ficaria igual ao estado concluído.
- Cores **oferecidas** ao usuário seguem a família da logo: perfil
  (`profile-manager`: `#c8100a #8f0f0a #3040a0 #5060b0 #39406a
  #6b7396`) e tags (`TAG_COLOR_PALETTE`: vermelhos/índigos/dims).
  **Cores já salvas não são alteradas** — só a oferta muda.
- Aliases legados (`--gold`, `--cyan`, `--pink`, `--green`,
  `--gradient-brand`…) remapeados para os tokens novos; código novo
  usa `--brand*`, `--link`, `--ink*`, `--bg*`, `--line*`.
- Superfícies do navegador: `themeColor`/`theme_color` `#0e1120`
  (`layout.tsx`, `manifest.ts`), seleção vermelha, scrollbar índigo.
- Gradiente só como véu funcional sobre backdrop/banner para
  legibilidade, em índigo-tinta.

## Navegação: dock flutuante

`workspace-shell.tsx` — sem sidebar, sem header/menu mobile.

- Topo simples sticky com a marca (logo + "Anime **Plays**", tagline
  à direita some no celular).
- Dock fixo inferior centralizado (desktop e celular), superfície
  `--bg-elev`, borda `--line-strong`, pílula, sombra neutra.
- Desktop: os 8 destinos com ícone+rótulo + divisor + avatar
  (trocar perfil). ≤1100px: só ícones, tooltip no hover/foco
  (`data-label`), nome acessível via `aria-label`.
- Celular (≤760px): 4 principais (Início, Biblioteca, Quero ver,
  Descobrir) com rótulo curto sob o ícone + botão **Mais** + avatar
  = 6 alvos ≥52px, cabe em 360px. "Mais" abre painel acima do dock
  com Histórico, Listas, Retrospectiva e Configurações
  (`aria-expanded`/`aria-controls`, Esc fecha e devolve o foco,
  fecha ao navegar). Se a rota ativa está no "Mais", o botão ganha
  a pílula ativa.
- Ativo = pílula `--brand` com texto branco + `aria-current="page"`;
  ícone dá um pop ao ativar. Foco visível 3px `--link`.
- `main` com padding inferior (104px/96px + safe-area) para o dock
  nunca cobrir o fim do conteúdo; skip link mantido; toast sobe
  acima do dock no celular.

## Componentes

- Raios coerentes: cards/painéis 16–18px, inputs 12px, pílula
  (999px) em botões primários, chips, abas de filtro e dock.
  `--radius: 14px` base do shadcn.
- Botão primário: fundo `--brand`, texto branco, hover clareia,
  `:active` comprime (`scale(0.98)`). Botão shadcn padrão com
  44px de altura; inputs 44px+ com foco `--link`.
- Cards de capa: hover/foco eleva, arte escala 1.05 no recorte,
  borda de acento; chip de nota neutro com ★ em `--brand-ink`.
- Alvos ≥44px onde prático (dock, abas, ações de biblioteca,
  estrelas 40–44px, fechar toast, ações de perfil).
- Progresso: trilho `--bg-soft`, preenchimento `--brand`.

## Movimento

Tokens: `--dur-fast: 120ms`, `--dur: 200ms`, `--dur-slow: 320ms`,
`--ease-out: cubic-bezier(0.16, 1, 0.3, 1)` (entrada),
`--transition`/`--transition-fast`. Só `transform`/`opacity` animados
(cor/borda apenas em superfícies pequenas); nada de animar layout ou
paint contínuo (skeleton é pulso de opacidade, não shimmer de fundo).

- Entrada das seções: fade + subida curta, stagger leve (40–200ms).
- Hover/press em botões, cards, chips e itens do dock
  (`scale(0.96–0.98)` no press, elevação de 1–4px no hover).
- Dock entra subindo; painel "Mais" sobe com fade; indicador ativo
  é a pílula vermelha com pop do ícone.
- Marcar episódio em Continuar assistindo: card ganha borda
  `--brand` e o botão dá pop com o check (~1,1s), sem mudar a API.
- Troca de aba/filtro: transição de fundo/cor rápida na pílula.
- `prefers-reduced-motion: reduce` desliga animações/transições e
  transforms de hover, mantendo cor e estado legíveis.

## Mantido (não mexer sem pedido)

Sem landing; avatar/banner/bio só em `/settings`; Continuar
assistindo e demais comportamentos/dados intactos; i18n intacto
(chaves novas só `nav.more`, `nav.shortLibrary`, `nav.shortWatchlist`,
pt+en).

## Onde vive

- `src/app/globals.css` — tokens, base, dock, telas e o bloco de
  refinamento no fim. Nomes de classes preservados (exceto as da
  sidebar/menu mobile, removidas).
- `src/components/workspace-shell.tsx` — topo + dock.
- `src/components/continue-watching.tsx` — feedback ao marcar.
- `src/components/rating-stars.tsx` — estrelas `--brand-ink`.

## V1 Sessão de hoje + grade V2 (2026-12-27, escolha do Nicolas)

Auditoria com as skills de frontend gerou 3 versões; Nicolas escolheu
**"V1 + grade da V2 na biblioteca (recomendado)"** e mandou aplicar no
app inteiro.

- **Home = Sessão de hoje** (`continue-watching.tsx` + `anime-dashboard.tsx`):
  próximo episódio gigante (capa 300px; banner 16/8 no celular), fila
  "Depois dele" (até 3), marcar em 1 toque com toast **Desfazer**
  (toast ganhou ação), temporada no rótulo (`T2 · Ep. 5` quando há mais
  de uma). A parede de 7 blocos/~50 capas saiu: restam linha de
  estatísticas, atalhos (Biblioteca/Quero ver/Pausados/Melhores
  notas/Descobrir/Perfis) e sugestões **clicáveis** (ficha TMDB);
  sem sugestões, a seção some (sem jargão de `.env` na UI).
- **Biblioteca/Quero ver = grade densa de capas** (6/4/3 colunas):
  marcar direto na capa (botão `+` 48px, check quando concluído,
  progresso na base da capa em `scaleX`), card enxuto (título +
  status · EP x/y · nota), ações no botão `…` (painel com status,
  tags, datas) e **Remover separado por divisor + confirmação**
  (apaga nota/progresso/Top 10, sem desfazer). Busca + status
  visíveis; ordenação/gênero/ano/formato/nota/tag/favoritos atrás de
  **Filtros** (com contagem; abre se a URL já traz filtro). Busca com
  debounce de 250ms; erro de carga tem painel próprio com
  "Tentar de novo" (não vira "vazia"). API de entries passou a mandar
  `progress.nextEpisode`/`seasonCount`.
- **Ficha**: editor de nota/status no topo do corpo (antes era o
  último bloco); episódios com `aria-pressed`.
- **`error.tsx`/`not-found.tsx`** na identidade (logo + paleta, sem
  dock para a tela de erro ficar de pé mesmo se o shell quebrar).
- **Médios baratos**: alvos ≥44px (top10, cores de perfil, ações),
  inputs/selects/textarea ≥16px (sem zoom iOS), debounce também no
  Descobrir (400ms, resposta velha descartada), animações só
  transform/opacity (barras em `scaleX`, sem transition de
  width/filter), `prefers-reduced-motion` cobrindo o novo.
