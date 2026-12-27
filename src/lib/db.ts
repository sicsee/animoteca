import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaAdapter?: PrismaPg;
};

const adapter = globalForPrisma.prismaAdapter ?? new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
  max: 5,
  connectionTimeoutMillis: 5_000,
});

// The dev server can retain a client instance generated before a new Prisma
// model was added. Recreate that cached instance when its delegate is missing.
const cachedClient = globalForPrisma.prisma;
const hasCurrentSchema = cachedClient && "animeListEntry" in cachedClient && "animeTop10Item" in cachedClient && "profileTag" in cachedClient && "savedAnimeList" in cachedClient;
export const prisma = hasCurrentSchema ? cachedClient : new PrismaClient({
  adapter,
  log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
});

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaAdapter = adapter;
}
