/**
 * Regra única de progresso de episódios (fluxo principal).
 *
 * O TMDB agrega num registro só o que o AniList separa em várias
 * entradas (ex.: Frieren T1 no AniList tem 28 episódios; o TMDB junta
 * T1+T2 numa "Temporada 1" de 38, mais 26 especiais na temporada 0).
 * Sem uma regra comum, o total exibido (28, do AniList), o próximo
 * episódio (S0E1, especial) e o auto-concluir (64 episódios
 * sincronizados) contavam histórias diferentes.
 *
 * Fluxo principal = episódios de temporadas >= 1 já exibidos
 * (airDate ausente ou passada), ordenados por temporada/episódio,
 * limitados aos primeiros `episodeCount` quando o AniList informa o
 * total da entrada. Especiais (temporada 0), episódios futuros e
 * episódios além do total do AniList (temporadas seguintes no TMDB)
 * continuam sincronizados e marcáveis na ficha, mas não entram no
 * total exibido, no próximo episódio nem no auto-concluir.
 *
 * Sem `episodeCount` (ex.: One Piece em exibição, ou anime só-TMDB),
 * o total é a quantidade de episódios principais já exibidos e
 * sincronizados; sem sync, o total é null.
 */

export type ProgressEpisode = {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  airDate?: Date | string | null;
  watched: boolean;
  /** Nome do episódio, quando quem chama precisa exibir (dashboard). */
  name?: string;
};

export type EpisodeProgressSummary = {
  /** Episódios assistidos dentro do fluxo principal. */
  watchedEpisodes: number;
  /** Total do fluxo principal (AniList > principais sincronizados). */
  totalEpisodes: number | null;
  /** Primeiro episódio do fluxo principal ainda não assistido. */
  nextEpisode: {
    id: string;
    seasonNumber: number;
    episodeNumber: number;
  } | null;
  /** Episódios do fluxo principal (janela), em ordem. */
  windowEpisodes: ProgressEpisode[];
  /** Principais já exibidos e sincronizados (antes do limite AniList). */
  mainEpisodes: number;
  /** Especiais sincronizados (temporada 0), fora do fluxo principal. */
  specialsEpisodes: number;
  /** Episódios principais ainda não exibidos, fora do fluxo principal. */
  futureEpisodes: number;
  /** Temporadas principais distintas sincronizadas (>= 1). */
  mainSeasonCount: number;
  /** Fluxo principal inteiro assistido (auto-concluir). */
  allWatched: boolean;
};

function airTime(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  const time = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

export function computeEpisodeProgress(input: {
  /** Total de episódios da entrada no AniList, quando conhecido. */
  episodeCount: number | null | undefined;
  episodes: ProgressEpisode[];
  now?: Date;
}): EpisodeProgressSummary {
  const now = (input.now ?? new Date()).getTime();
  const sorted = [...input.episodes].sort(
    (a, b) =>
      a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber,
  );

  let specialsEpisodes = 0;
  let futureEpisodes = 0;
  const main: ProgressEpisode[] = [];
  const mainSeasons = new Set<number>();
  for (const episode of sorted) {
    if (episode.seasonNumber < 1) {
      specialsEpisodes += 1;
      continue;
    }
    mainSeasons.add(episode.seasonNumber);
    const airedAt = airTime(episode.airDate);
    if (airedAt !== null && airedAt > now) {
      futureEpisodes += 1;
      continue;
    }
    main.push(episode);
  }

  const knownTotal =
    input.episodeCount != null && input.episodeCount > 0
      ? input.episodeCount
      : null;
  const windowEpisodes = knownTotal ? main.slice(0, knownTotal) : main;
  const totalEpisodes =
    knownTotal ?? (main.length > 0 ? main.length : null);
  const watchedEpisodes = windowEpisodes.filter(
    (episode) => episode.watched,
  ).length;
  const next = windowEpisodes.find((episode) => !episode.watched);

  return {
    watchedEpisodes,
    totalEpisodes,
    nextEpisode: next
      ? {
          id: next.id,
          seasonNumber: next.seasonNumber,
          episodeNumber: next.episodeNumber,
        }
      : null,
    windowEpisodes,
    mainEpisodes: main.length,
    specialsEpisodes,
    futureEpisodes,
    mainSeasonCount: mainSeasons.size,
    allWatched:
      totalEpisodes !== null &&
      totalEpisodes > 0 &&
      watchedEpisodes >= totalEpisodes,
  };
}
