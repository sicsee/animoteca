-- Fase 4 (frente A) do Anime Plays: tags pessoais do perfil, listas
-- editoriais salvas e preferências do perfil (locale, sons, status
-- padrão ao adicionar e ordenação padrão da biblioteca).
--
-- Ordem: esta migration roda DEPOIS de
-- 20261223000000_anilist_paused_dropped_dates (Fase 2) e de
-- 20261224000000_profile_bio_banner (Fase 3). Não execute antes delas.
--
-- Nada destrutivo: nenhum DROP, DELETE ou UPDATE. Só colunas novas com
-- default em "profiles" (perfis existentes ganham pt/sem sons/
-- WATCHLIST/"recent") e três tabelas novas vazias.
--
-- Observação: defaultLibrarySort usa os valores reais de ordenação da
-- biblioteca (src/components/anime-library.tsx): "recent" (padrão),
-- "added", "title", "rating", "year" e "progress".

-- AlterTable: preferências do perfil.
ALTER TABLE "profiles" ADD COLUMN "locale" TEXT NOT NULL DEFAULT 'pt';
ALTER TABLE "profiles" ADD COLUMN "soundsEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "profiles" ADD COLUMN "defaultAddStatus" "AnimeListStatus" NOT NULL DEFAULT 'WATCHLIST';
ALTER TABLE "profiles" ADD COLUMN "defaultLibrarySort" TEXT NOT NULL DEFAULT 'recent';

-- CreateTable: tags pessoais do perfil (sem compartilhamento).
-- normalizedName (sem acentos/caixa/espaços duplicados) é único por
-- perfil: "Ação" e "acao" são a mesma tag.
CREATE TABLE "profile_tags" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "color" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "profile_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable: ligação entrada da lista <-> tag pessoal.
CREATE TABLE "anime_entry_tags" (
    "entryId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "anime_entry_tags_pkey" PRIMARY KEY ("entryId", "tagId")
);

-- CreateTable: listas editoriais salvas pelo perfil (só o slug).
CREATE TABLE "saved_anime_lists" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "listSlug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "saved_anime_lists_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "profile_tags_profileId_normalizedName_key" ON "profile_tags"("profileId", "normalizedName");
CREATE INDEX "profile_tags_profileId_name_idx" ON "profile_tags"("profileId", "name");
CREATE INDEX "anime_entry_tags_tagId_idx" ON "anime_entry_tags"("tagId");
CREATE UNIQUE INDEX "saved_anime_lists_profileId_listSlug_key" ON "saved_anime_lists"("profileId", "listSlug");
CREATE INDEX "saved_anime_lists_profileId_createdAt_idx" ON "saved_anime_lists"("profileId", "createdAt");

-- AddForeignKey: apagar perfil/entrada/tag remove as ligações em cascade.
ALTER TABLE "profile_tags" ADD CONSTRAINT "profile_tags_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "anime_entry_tags" ADD CONSTRAINT "anime_entry_tags_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "anime_list_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "anime_entry_tags" ADD CONSTRAINT "anime_entry_tags_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "profile_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "saved_anime_lists" ADD CONSTRAINT "saved_anime_lists_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
