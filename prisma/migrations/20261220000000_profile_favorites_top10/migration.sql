ALTER TABLE "anime_ratings" ADD COLUMN "isFavorite" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "anime_top10_items" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "animeId" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "anime_top10_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "anime_top10_items_profileId_animeId_key" ON "anime_top10_items"("profileId", "animeId");
CREATE UNIQUE INDEX "anime_top10_items_profileId_rank_key" ON "anime_top10_items"("profileId", "rank");
CREATE INDEX "anime_top10_items_profileId_rank_idx" ON "anime_top10_items"("profileId", "rank");
ALTER TABLE "anime_top10_items" ADD CONSTRAINT "anime_top10_items_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "anime_top10_items" ADD CONSTRAINT "anime_top10_items_animeId_fkey" FOREIGN KEY ("animeId") REFERENCES "anime"("id") ON DELETE CASCADE ON UPDATE CASCADE;
