import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { ownedProfile } from "@/lib/profile-api";

async function owner() { const { data, error } = await auth.getSession(); return error ? null : data?.user ?? null; }

export async function GET() {
  const user = await owner(); if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const profile = await ownedProfile(user.id);
  if (!profile) return NextResponse.json({ error: "PROFILE_NOT_FOUND" }, { status: 404 });
  const id = profile.id;
  const items = await prisma.animeTop10Item.findMany({ where: { profileId: id }, orderBy: { rank: "asc" }, include: { anime: true } });
  return NextResponse.json({ items });
}

export async function PUT(request: Request) {
  const user = await owner(); if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const body = await request.json().catch(() => null);
  const animeIds = body?.animeIds;
  if (!Array.isArray(animeIds) || animeIds.length > 10 || animeIds.some(value => typeof value !== "string") || new Set(animeIds).size !== animeIds.length) return NextResponse.json({ error: "INVALID_TOP10" }, { status: 400 });
  const profile = await ownedProfile(user.id);
  if (!profile) return NextResponse.json({ error: "PROFILE_NOT_FOUND" }, { status: 404 });
  const id = profile.id;
  const available = await prisma.anime.count({ where: { id: { in: animeIds }, OR: [{ listEntries: { some: { profileId: id } } }, { ratings: { some: { profileId: id } } }] } });
  if (available !== animeIds.length) return NextResponse.json({ error: "ANIME_NOT_IN_PROFILE" }, { status: 400 });
  await prisma.$transaction(async tx => {
    await tx.animeTop10Item.deleteMany({ where: { profileId: id } });
    if (animeIds.length) await tx.animeTop10Item.createMany({ data: animeIds.map((animeId: string, index: number) => ({ profileId: id, animeId, rank: index + 1 })) });
  });
  const items = await prisma.animeTop10Item.findMany({ where: { profileId: id }, orderBy: { rank: "asc" }, include: { anime: true } });
  return NextResponse.json({ items });
}
