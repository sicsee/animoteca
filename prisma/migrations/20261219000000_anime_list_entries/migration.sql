CREATE TYPE "AnimeListStatus" AS ENUM ('WATCHLIST', 'WATCHING', 'COMPLETED');

CREATE TABLE "anime_list_entries" (
    "id" TEXT NOT NULL,
    "animeId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "status" "AnimeListStatus" NOT NULL DEFAULT 'WATCHLIST',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "anime_list_entries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "anime_list_entries_animeId_profileId_key" ON "anime_list_entries"("animeId", "profileId");
CREATE INDEX "anime_list_entries_profileId_status_updatedAt_idx" ON "anime_list_entries"("profileId", "status", "updatedAt");
ALTER TABLE "anime_list_entries" ADD CONSTRAINT "anime_list_entries_animeId_fkey" FOREIGN KEY ("animeId") REFERENCES "anime"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "anime_list_entries" ADD CONSTRAINT "anime_list_entries_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
