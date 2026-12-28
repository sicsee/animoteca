# Anime Plays

Diário pessoal de animes: acompanhe o que quer assistir, o que está assistindo e o que já concluiu, com status, notas, reviews, favoritos e Top 10 por perfil.

Uma conta pode ter **vários perfis**; cada perfil mantém seus próprios registros sobre o catálogo compartilhado. Não há funcionalidades de compartilhamento.

## Funcionalidades

- Conta com e-mail e senha via Neon Auth, com vários perfis por conta.
- Tela principal **Minha prateleira** por status (Assistindo / Quero ver / Concluído; Pausado/Dropado recolhidos), barra inferior fixa com botão **+** central para adicionar em 3 toques (busca, resultado, status/nota). Paleta derivada da logo (máscara de raposa), animações com prefers-reduced-motion. **Sem marcação por episódio**: só status + nota/review/favorito/datas.
- Descoberta e busca via **AniList** (fonte principal); **TMDB** complementa sinopse em português, imagens quando há correspondência confiável (tipo, ano e título exato normalizado). Sem correspondência, o título fica só com AniList.
- Cadastro completo pela prévia: um ou vários perfis (registro conjunto), status, nota, review, favorito e datas. Readicionar nunca rebaixa status nem apaga dados existentes.
- Biblioteca/watchlist por perfil: quero assistir, assistindo, pausado, dropado e concluído; datas editáveis; filtros (texto, gênero, ano, formato, nota mínima, favoritos, tag), ordenação e paginação.
- Nota de 0 a 10 (opcional), review, favorito, tags pessoais por perfil e Top 10 unificado.
- Histórico em `/history`, listas editoriais em `/lists`, retrospectiva mensal em `/retrospective` (America/Sao_Paulo).
- Perfil com bio/avatar/banner — edição apenas em `/settings` (imagens como data URL por enquanto, sem storage).
- Configurações por perfil: português/inglês nas telas principais, sons da interface (desligados por padrão), status e ordenação padrão.

## Stack

- Next.js 16 (App Router) + React 19 + TypeScript
- Tailwind CSS v4
- Prisma 7 + PostgreSQL no Neon
- Neon Auth (e-mail e senha)
- AniList (GraphQL, sem chave) + TMDB (complemento)

## Variáveis de ambiente

Copie `.env.example` para `.env.local` e preencha os valores reais (nunca versione valores reais):

| Variável | Uso |
| --- | --- |
| `DATABASE_URL` | Conexão pooled usada pelo app |
| `DATABASE_URL_UNPOOLED` | Conexão direta usada pelas migrations do Prisma |
| `NEON_AUTH_BASE_URL` | URL base do Neon Auth |
| `NEON_AUTH_COOKIE_SECRET` | Segredo dos cookies de autenticação |
| `TMDB_API_KEY` | Chave da API do TMDB |

## Rodar localmente

```powershell
npm install
npx prisma generate
npx prisma migrate deploy
npm run dev
```

Abre em http://localhost:3000. Para testar no celular na mesma rede, use o IP da máquina (ex.: `http://192.168.x.x:3000`).

Verificação:

```powershell
npm run typecheck
npm run build
```

## Deploy (Vercel)

1. Importe o repositório `sicsee/Anime-Plays` na Vercel (framework Next.js, sem ajustes).
2. Cadastre as 5 variáveis acima em Settings → Environment Variables (Production e Preview), com os mesmos valores do `.env.local`.
3. Deploy. O build já roda `prisma generate` antes do `next build`.
4. Confira que o domínio de produção está liberado nas configurações do Neon Auth, se ele restringir origens.

As migrations já aplicadas no Neon não precisam rodar de novo no deploy; para um banco novo, rode `npx prisma migrate deploy` uma vez apontando para ele.

## Limitações conhecidas

- Avatar/banner guardados como data URL no banco (sem storage dedicado ainda).
- Correspondência AniList→TMDB é estrita; títulos sem match ficam só com dados da AniList.
- Histórico é derivado dos registros: mudanças para pausado/dropado e remoções não viram eventos próprios.
- Importação de dados (AniList/MyAnimeList) ainda não implementada.
