# Animoteca

Sua coleção pessoal de animes: acompanhe o que quer assistir, o que está assistindo e o que já assistiu, com status, nota em estrelas, reviews, favoritos e Top 10. Conta é uma biblioteca só, sem perfis e sem marcação por episódio. Sem compartilhamento.

## Funcionalidades

- Conta com e-mail e senha via Neon Auth; cadastro novo confirma o e-mail por código antes de entrar (contas anteriores à confirmação não são travadas).
- Home por status (Assistindo / Quero assistir / Em alta / Temporada) com hero da última adição e stats reais; sidebar no desktop, dock flutuante no celular.
- Descoberta e busca via **AniList** (fonte principal); **TMDB** complementa sinopse em português e imagens quando há correspondência confiável (tipo, ano e título exato normalizado). Sem correspondência, o título fica só com AniList.
- Registro enxuto: status, nota em 5 estrelas com meia estrela, review e favorito (máx. 3). Sem datas nem tags na interface.
- Biblioteca com filtros, listas editoriais, histórico de atividade, retrospectiva mensal, Top 10 e sino de temporada nova com limpar notificações.
- Português/inglês nas telas principais e sons sutis da interface (desligados por padrão).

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
| `NEON_API_KEY` + `NEON_PROJECT_ID` + `NEON_BRANCH_ID` | Opcionais: exclusão de conta apaga o usuário via API da Neon; sem elas, apaga direto no schema `neon_auth` do próprio banco |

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
5. Confirmação de e-mail no servidor (recomendado): no console do Neon, abra o projeto/branch → Auth → configurações de e-mail e senha e ligue **require email verification**, **send verification email on sign-up** e **send verification email on sign-in**, com método **código (OTP)** — código funciona com o provedor compartilhado do Neon; link exige provedor SMTP próprio. Atualize também o **Application Name** para `Animoteca`, que é o nome que aparece nos e-mails. Atenção: com a exigência ligada no servidor, contas antigas ainda não confirmadas precisam confirmar pelo código/link no próximo login (a tela de login oferece reenvio); nenhum dado é perdido.

As migrations já aplicadas no Neon não precisam rodar de novo no deploy; para um banco novo, rode `npx prisma migrate deploy` uma vez apontando para ele.

## Limitações conhecidas

- Avatar/banner guardados como data URL no banco (sem storage dedicado ainda).
- Correspondência AniList→TMDB é estrita; títulos sem match ficam só com dados da AniList.
- Histórico é derivado dos registros: mudanças para pausado/dropado e remoções não viram eventos próprios.
- Importação de dados (AniList/MyAnimeList) ainda não implementada.
