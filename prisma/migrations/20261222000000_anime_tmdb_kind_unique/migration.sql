-- TMDB usa sequências de IDs separadas para séries e filmes.
-- A unicidade passa a ser por (tmdbId, kind), sem apagar nem alterar registros.
DROP INDEX "anime_tmdbId_key";

CREATE UNIQUE INDEX "anime_tmdbId_kind_key" ON "anime"("tmdbId", "kind");
