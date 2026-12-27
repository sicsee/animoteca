import { NextResponse } from "next/server";
import { isAnimeListStatus } from "@/lib/anime-status";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";

/**
 * Registros do perfil (biblioteca/prateleira). Versão A "só status"
 * (2026-12-27): sem progresso de episódios — cada entry traz status,
 * datas, tags pessoais e a nota do perfil.
 */
export async function GET(request: Request) {
  const { data, error } = await auth.getSession();
  if (error || !data?.user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const url = new URL(request.url);
  const profileId = url.searchParams.get("profileId") ?? "";
  const status = url.searchParams.get("status");
  const profile = await prisma.profile.findFirst({ where: { id: profileId, userId: data.user.id }, select: { id: true } });
  if (!profile) return NextResponse.json({ error: "PROFILE_NOT_FOUND" }, { status: 404 });
  const rows = await prisma.animeListEntry.findMany({
    where: { profileId, ...(isAnimeListStatus(status) ? { status } : {}) },
    orderBy: { updatedAt: "desc" },
    include: {
      entryTags: {
        orderBy: { tag: { name: "asc" } },
        select: { tag: { select: { id: true, name: true, color: true } } },
      },
      anime: {
        include: {
          ratings: {
            where: { profileId },
            select: { rating: true, review: true, isFavorite: true, updatedAt: true },
          },
        },
      },
    },
  });

  const entries = rows.map((entry) => {
    const { entryTags, ...entryFields } = entry;
    return {
      ...entryFields,
      tags: entryTags.map((link) => link.tag),
    };
  });

  return NextResponse.json({ entries });
}
