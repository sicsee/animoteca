import { NextResponse } from "next/server";
import { syncTmdbSeasons } from "@/lib/anime-catalog-service";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";

export async function POST(_request: Request, { params }: { params: Promise<{ animeId: string }> }) {
  const { data, error } = await auth.getSession();
  if (error || !data?.user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { animeId } = await params;
  const anime = await prisma.anime.findFirst({ where: { id: animeId, listEntries: { some: { profile: { userId: data.user.id } } } } });
  if (!anime) return NextResponse.json({ error: "ANIME_NOT_FOUND" }, { status: 404 });
  if (!anime.tmdbId) {
    return NextResponse.json(
      {
        error: "NO_TMDB_MATCH",
        message:
          "Este anime não tem correspondência no TMDB, então não há temporadas/episódios para sincronizar. Ele continua disponível só com os dados do AniList.",
      },
      { status: 409 },
    );
  }
  if (anime.kind !== "SERIES") return NextResponse.json({ error: "NOT_A_SERIES" }, { status: 400 });
  try {
    const result = await syncTmdbSeasons(animeId, anime.tmdbId);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "TMDB_SYNC_FAILED" }, { status: 502 });
  }
}
