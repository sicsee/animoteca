-- Fase 2 do Anime Plays: AniList como fonte primária, status PAUSED/DROPPED
-- e datas de início/conclusão na lista.
--
-- Ordem: esta migration roda DEPOIS de 20261222020050 (e de
-- 20261222000000_anime_tmdb_kind_unique, que criou o índice único
-- "anime_tmdbId_kind_key" mantido aqui).
--
-- Nada destrutivo: nenhum DROP de tabela/coluna, nenhum DELETE/UPDATE.
-- Só adiciona valores de enum, tipos novos, colunas nullable (ou com
-- default vazio, no caso dos arrays) e índices. Registros existentes
-- continuam válidos sem backfill.

-- Novos status da lista do usuário.
-- ATENÇÃO (Postgres): valor recém-adicionado a um enum não pode ser USADO
-- na mesma transação/migration em que foi criado. Por isso aqui os valores
-- só são adicionados; nenhum INSERT/UPDATE/default abaixo usa PAUSED/DROPPED.
ALTER TYPE "AnimeListStatus" ADD VALUE IF NOT EXISTS 'PAUSED';
ALTER TYPE "AnimeListStatus" ADD VALUE IF NOT EXISTS 'DROPPED';

-- CreateEnum: formato do AniList (MediaFormat).
CREATE TYPE "AnimeFormat" AS ENUM ('TV', 'TV_SHORT', 'MOVIE', 'SPECIAL', 'OVA', 'ONA', 'MUSIC');

-- CreateEnum: status de lançamento do AniList (MediaStatus).
CREATE TYPE "AnimeReleaseStatus" AS ENUM ('FINISHED', 'RELEASING', 'NOT_YET_RELEASED', 'CANCELLED', 'HIATUS');

-- CreateEnum: estação de lançamento do AniList (MediaSeason).
CREATE TYPE "AnimeSeasonName" AS ENUM ('WINTER', 'SPRING', 'SUMMER', 'FALL');

-- AlterTable: campos do AniList em "anime".
-- tmdbId deixa de ser obrigatório para aceitar animes que só existem no
-- AniList. O índice único "anime_tmdbId_kind_key" (tmdbId, kind) permanece:
-- no Postgres, NULL é distinto de NULL, então várias linhas sem tmdbId
-- coexistem e linhas com tmdbId continuam únicas por (tmdbId, kind).
ALTER TABLE "anime" ALTER COLUMN "tmdbId" DROP NOT NULL;

ALTER TABLE "anime" ADD COLUMN "anilistId" INTEGER;
ALTER TABLE "anime" ADD COLUMN "malId" INTEGER;
ALTER TABLE "anime" ADD COLUMN "titleRomaji" TEXT;
ALTER TABLE "anime" ADD COLUMN "titleEnglish" TEXT;
ALTER TABLE "anime" ADD COLUMN "titleNative" TEXT;
ALTER TABLE "anime" ADD COLUMN "coverImageUrl" TEXT;
ALTER TABLE "anime" ADD COLUMN "bannerImageUrl" TEXT;
ALTER TABLE "anime" ADD COLUMN "format" "AnimeFormat";
ALTER TABLE "anime" ADD COLUMN "releaseStatus" "AnimeReleaseStatus";
ALTER TABLE "anime" ADD COLUMN "season" "AnimeSeasonName";
ALTER TABLE "anime" ADD COLUMN "seasonYear" INTEGER;
ALTER TABLE "anime" ADD COLUMN "episodeCount" INTEGER;
ALTER TABLE "anime" ADD COLUMN "durationMinutes" INTEGER;
ALTER TABLE "anime" ADD COLUMN "genres" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "anime" ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "anime" ADD COLUMN "studios" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "anime" ADD COLUMN "averageScore" INTEGER;
ALTER TABLE "anime" ADD COLUMN "popularity" INTEGER;
ALTER TABLE "anime" ADD COLUMN "nextAiringEpisodeNumber" INTEGER;
ALTER TABLE "anime" ADD COLUMN "nextAiringAt" TIMESTAMP(3);

-- AlterTable: datas de início/conclusão da entrada na lista.
ALTER TABLE "anime_list_entries" ADD COLUMN "startedAt" TIMESTAMP(3);
ALTER TABLE "anime_list_entries" ADD COLUMN "completedAt" TIMESTAMP(3);

-- CreateIndex: unicidade do AniList (NULLs coexistem, como no tmdbId).
CREATE UNIQUE INDEX "anime_anilistId_key" ON "anime"("anilistId");

-- CreateIndex: busca/cruzamento por MyAnimeList e filtros de catálogo.
CREATE INDEX "anime_malId_idx" ON "anime"("malId");
CREATE INDEX "anime_format_releaseStatus_idx" ON "anime"("format", "releaseStatus");
CREATE INDEX "anime_seasonYear_season_idx" ON "anime"("seasonYear", "season");
