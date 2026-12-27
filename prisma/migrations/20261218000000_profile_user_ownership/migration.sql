ALTER TABLE "profiles" ADD COLUMN "userId" TEXT;

CREATE INDEX "profiles_userId_createdAt_idx" ON "profiles"("userId", "createdAt");
