import { NextResponse } from "next/server";
import { resolveEntryDates } from "@/lib/anime-status";
import { auth } from "@/lib/auth/server";
import { prisma } from "@/lib/db";

export async function PUT(request: Request, { params }: { params: Promise<{ episodeId: string }> }) {
  const { data, error } = await auth.getSession();
  if (error || !data?.user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { episodeId } = await params;
  const body = await request.json().catch(() => null);
  const profileId = typeof body?.profileId === "string" ? body.profileId : "";
  if (typeof body?.watched !== "boolean") return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  const watched = body.watched;
  const profile = await prisma.profile.findFirst({ where: { id: profileId, userId: data.user.id }, select: { id: true } });
  if (!profile) return NextResponse.json({ error: "PROFILE_NOT_FOUND" }, { status: 404 });
  const episode = await prisma.animeEpisode.findUnique({
    where: { id: episodeId },
    select: { id: true, season: { select: { animeId: true } } },
  });
  if (!episode) return NextResponse.json({ error: "EPISODE_NOT_FOUND" }, { status: 404 });
  const animeId = episode.season.animeId;

  const result = await prisma.$transaction(async tx => {
    if (watched) {
      await tx.episodeProgress.upsert({
        where: { episodeId_profileId: { episodeId, profileId } },
        create: { episodeId, profileId },
        update: { watchedAt: new Date() },
      });
    } else {
      await tx.episodeProgress.deleteMany({ where: { episodeId, profileId } });
    }

    const [totalEpisodes, watchedEpisodes, entry] = await Promise.all([
      tx.animeEpisode.count({ where: { season: { animeId } } }),
      tx.episodeProgress.count({ where: { profileId, episode: { season: { animeId } } } }),
      tx.animeListEntry.findUnique({ where: { animeId_profileId: { animeId, profileId } } }),
    ]);
    const allWatched = totalEpisodes > 0 && watchedEpisodes >= totalEpisodes;
    // Progresso nunca sobrescreve PAUSED/DROPPED: marcar episódios enquanto
    // pausado/dropado só registra o progresso, sem mudar o status.
    const isPausedOrDropped = entry?.status === "PAUSED" || entry?.status === "DROPPED";

    let nextStatus = entry?.status ?? null;
    if (watched && !isPausedOrDropped) {
      if (allWatched) nextStatus = "COMPLETED";
      else if (!entry || entry.status === "WATCHLIST") nextStatus = "WATCHING";
    } else if (!watched && entry?.status === "COMPLETED" && !allWatched) {
      nextStatus = "WATCHING";
    }

    let savedEntry = entry;
    if (nextStatus && (!entry || nextStatus !== entry.status)) {
      // Datas pela regra de transição: completar preenche startedAt/
      // completedAt; sair de COMPLETED limpa completedAt.
      const dates = resolveEntryDates({
        currentStatus: entry?.status ?? null,
        nextStatus,
        startedAt: entry?.startedAt ?? null,
        completedAt: entry?.completedAt ?? null,
        now: new Date(),
      });
      savedEntry = entry
        ? await tx.animeListEntry.update({
            where: { id: entry.id },
            data: { status: nextStatus, startedAt: dates.startedAt, completedAt: dates.completedAt },
          })
        : await tx.animeListEntry.create({
            data: {
              animeId,
              profileId,
              status: nextStatus,
              startedAt: dates.startedAt,
              completedAt: dates.completedAt,
            },
          });
    }
    return { status: nextStatus, entry: savedEntry };
  });

  return NextResponse.json({ watched, status: result.status, entry: result.entry });
}
