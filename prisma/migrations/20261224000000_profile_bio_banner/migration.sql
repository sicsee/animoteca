-- Fase 3 (frente C) do Anime Plays: bio e banner do perfil.
--
-- Ordem: esta migration roda DEPOIS de
-- 20261223000000_anilist_paused_dropped_dates (Fase 2). Não execute
-- antes dela.
--
-- Nada destrutivo: nenhum DROP, DELETE ou UPDATE. Só duas colunas
-- nullable em "profiles"; perfis existentes ficam com bio/bannerUrl
-- NULL e a UI usa os fallbacks (inicial do nome / cor do perfil).
--
-- Observação: avatarUrl/bannerUrl guardam, por enquanto, data URL
-- (imagem recortada e comprimida no cliente, com teto de tamanho
-- validado na API) ou URL http(s) legada. É uma solução temporária
-- sem storage de arquivos; quando houver storage, migrar os valores
-- para URLs de objetos e limpar as data URLs do banco.

-- AlterTable: bio curta (máx. 280 caracteres, validado na API) e
-- banner panorâmico do perfil.
ALTER TABLE "profiles" ADD COLUMN "bio" TEXT;
ALTER TABLE "profiles" ADD COLUMN "bannerUrl" TEXT;
