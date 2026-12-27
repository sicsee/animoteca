import "server-only";

import {
  AnilistError,
  searchAnilistAnime,
  searchAnilistAnimeBatch,
  type AnilistAnimeSummary,
} from "@/lib/anilist";
import { prisma } from "@/lib/db";
import {
  EDITORIAL_LISTS,
  getEditorialListDefinition,
  type EditorialListCardData,
  type EditorialListDefinition,
  type EditorialListItemData,
  type EditorialListItemDefinition,
  type EditorialListProgress,
} from "@/lib/editorial-lists";
import type { AnimeListStatusValue } from "@/lib/anime-status";

/**
 * Resolução das listas editoriais no AniList + cruzamento com o
 * catálogo local e com a biblioteca do perfil ativo (Fase 4, frente B).
 *
 * Estratégia de rede (rate limit do AniList é por IP, 30/min medido
 * em 2026-12-27; cada alias do lote conta 1 unidade, então uma lista
 * de 12 itens custa 12 — a grade fria inteira custaria 120):
 * - Uma requisição em lote por lista (`searchAnilistAnimeBatch`, aliases
 *   GraphQL), em vez de uma busca por item.
 * - Cache em memória por slug: 12 h quando todos os itens resolvem,
 *   5 min quando algo degrada sem ser rate limit, e só o Retry-After
 *   (15–90 s) quando é 429, para a próxima visita já tentar de novo.
 * - A grade resolve no máximo 2 listas por vez e para de disparar
 *   lotes novos depois do primeiro 429 (as restantes degradam sem
 *   entrar no cache), então cada visita ~1 min depois aquece mais
 *   duas listas em vez de travar tudo por 5 min.
 * - Se o lote falhar por motivo que não seja 429 (ex.: complexidade da
 *   query recusada), cai para buscas individuais com concorrência 3.
 * - 429 ou falha de rede: item degradado (título da definição, sem capa,
 *   link para o Descobrir) — nunca inventamos um anime correspondente.
 *
 * Match: só aceita candidato com título normalizado igual ou contido
 * (romaji/inglês/nativo), ano a ±1 quando definido e formato igual
 * quando definido. Sem correspondência segura, o item degrada em vez
 * de apontar para o anime errado (remakes e temporadas têm títulos
 * quase iguais; ano+formato são a trava).
 */

const RESOLVED_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const DEGRADED_CACHE_TTL_MS = 5 * 60 * 1000;
const LIST_CONCURRENCY = 2;
const ITEM_FALLBACK_CONCURRENCY = 3;
const CANDIDATES_PER_ITEM = 8;

type ResolvedItem = {
  definition: EditorialListItemDefinition;
  anime: AnilistAnimeSummary | null;
};

type CacheEntry = { expiresAt: number; items: ResolvedItem[] };
const listCache = new Map<string, CacheEntry>();
type ResolveOutcome = {
  items: ResolvedItem[];
  /** Segundos de Retry-After quando a degradação foi por 429. */
  rateLimitedRetryAfterSeconds: number | null;
};
const inFlight = new Map<string, Promise<ResolveOutcome>>();

/** Normaliza título para comparação: sem acentos/caixa/pontuação. */
export function normalizeEditorialTitle(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function candidateYear(anime: AnilistAnimeSummary): number | null {
  return anime.seasonYear ?? anime.startDate?.year ?? null;
}

/**
 * Pontua um candidato contra a definição; -1 = incompatível.
 * Título: igual 30, busca contida no título 20, título contido na
 * busca 10. Ano exato +4, ±1 +2, desconhecido 0. Formato igual +2,
 * desconhecido 0. Popularidade desempata (fração pequena).
 */
function scoreCandidate(
  definition: EditorialListItemDefinition,
  anime: AnilistAnimeSummary,
): number {
  if (definition.format && anime.format && anime.format !== definition.format) {
    return -1;
  }
  const year = candidateYear(anime);
  if (definition.year !== undefined && year !== null) {
    if (Math.abs(year - definition.year) > 1) return -1;
  }

  const search = normalizeEditorialTitle(definition.searchTitle);
  const titles = [anime.titleRomaji, anime.titleEnglish, anime.titleNative]
    .filter((title): title is string => Boolean(title))
    .map(normalizeEditorialTitle)
    .filter(Boolean);

  let titleScore = 0;
  for (const title of titles) {
    if (title === search) titleScore = Math.max(titleScore, 30);
    // "Contido" só com o trecho curto tendo pelo menos 3 caracteres,
    // para títulos como "86" não casarem com qualquer coisa.
    else if (search.length >= 3 && title.includes(search)) {
      titleScore = Math.max(titleScore, 20);
    } else if (title.length >= 3 && search.includes(title)) {
      titleScore = Math.max(titleScore, 10);
    }
  }
  if (titleScore === 0) return -1;

  let score = titleScore;
  if (definition.year !== undefined && year !== null) {
    score += year === definition.year ? 4 : 2;
  }
  if (definition.format && anime.format === definition.format) score += 2;
  score += Math.min(1, (anime.popularity ?? 0) / 1_000_000);
  return score;
}

/** Escolhe o melhor candidato compatível, ou null se nenhum for seguro. */
export function pickEditorialMatch(
  definition: EditorialListItemDefinition,
  candidates: AnilistAnimeSummary[],
): AnilistAnimeSummary | null {
  let best: AnilistAnimeSummary | null = null;
  let bestScore = -1;
  for (const candidate of candidates) {
    const score = scoreCandidate(definition, candidate);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

async function mapWithConcurrency<T, R>(
  values: T[],
  limit: number,
  worker: (value: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(values.length);
  let next = 0;
  async function run() {
    while (next < values.length) {
      const index = next;
      next += 1;
      results[index] = await worker(values[index], index);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, values.length) }, () => run()),
  );
  return results;
}

async function resolveListItems(
  definition: EditorialListDefinition,
): Promise<ResolveOutcome> {
  const degraded = (): ResolvedItem[] =>
    definition.items.map((item) => ({ definition: item, anime: null }));

  let candidateLists: AnilistAnimeSummary[][];
  try {
    candidateLists = await searchAnilistAnimeBatch(
      definition.items.map((item) => item.searchTitle),
      CANDIDATES_PER_ITEM,
    );
  } catch (error) {
    // 429: não insistir — degrada a lista inteira; o cache dura só o
    // Retry-After para a próxima visita tentar de novo.
    if (error instanceof AnilistError && error.status === 429) {
      return {
        items: degraded(),
        rateLimitedRetryAfterSeconds: error.retryAfterSeconds ?? 60,
      };
    }
    // Outro erro (ex.: query em lote recusada): busca item a item,
    // com concorrência limitada; cada falha degrada só aquele item.
    candidateLists = await mapWithConcurrency(
      definition.items,
      ITEM_FALLBACK_CONCURRENCY,
      async (item) => {
        try {
          return await searchAnilistAnime(item.searchTitle, 1, CANDIDATES_PER_ITEM);
        } catch {
          return [];
        }
      },
    );
  }

  return {
    items: definition.items.map((item, index) => ({
      definition: item,
      anime: pickEditorialMatch(item, candidateLists[index] ?? []),
    })),
    rateLimitedRetryAfterSeconds: null,
  };
}

/** Resolve uma lista (com cache por slug e deduplicação em voo). */
export async function resolveEditorialList(slug: string): Promise<{
  definition: EditorialListDefinition;
  items: ResolvedItem[];
  rateLimited: boolean;
} | null> {
  const definition = getEditorialListDefinition(slug);
  if (!definition) return null;

  const cached = listCache.get(slug);
  if (cached && cached.expiresAt > Date.now()) {
    return { definition, items: cached.items, rateLimited: false };
  }
  const pending = inFlight.get(slug);
  if (pending) {
    const outcome = await pending;
    return {
      definition,
      items: outcome.items,
      rateLimited: outcome.rateLimitedRetryAfterSeconds !== null,
    };
  }

  const promise = resolveListItems(definition)
    .then((outcome) => {
      const allResolved = outcome.items.every((item) => item.anime !== null);
      const ttlMs = allResolved
        ? RESOLVED_CACHE_TTL_MS
        : outcome.rateLimitedRetryAfterSeconds !== null
          ? Math.min(
              90,
              Math.max(15, outcome.rateLimitedRetryAfterSeconds),
            ) * 1000
          : DEGRADED_CACHE_TTL_MS;
      listCache.set(slug, {
        items: outcome.items,
        expiresAt: Date.now() + ttlMs,
      });
      return outcome;
    })
    .finally(() => {
      inFlight.delete(slug);
    });
  inFlight.set(slug, promise);
  const outcome = await promise;
  return {
    definition,
    items: outcome.items,
    rateLimited: outcome.rateLimitedRetryAfterSeconds !== null,
  };
}

type LocalCross = {
  localIdByAnilistId: Map<number, string>;
  statusByAnilistId: Map<number, AnimeListStatusValue>;
};

/** Cruza anilistIds resolvidos com o catálogo local e o perfil ativo. */
async function crossWithLibrary(
  anilistIds: number[],
  profileId: string,
): Promise<LocalCross> {
  const localIdByAnilistId = new Map<number, string>();
  const statusByAnilistId = new Map<number, AnimeListStatusValue>();
  if (!anilistIds.length) return { localIdByAnilistId, statusByAnilistId };

  const localAnimes = await prisma.anime.findMany({
    where: { anilistId: { in: anilistIds } },
    select: { id: true, anilistId: true },
  });
  for (const anime of localAnimes) {
    if (anime.anilistId !== null) localIdByAnilistId.set(anime.anilistId, anime.id);
  }
  if (!localAnimes.length) return { localIdByAnilistId, statusByAnilistId };

  const entries = await prisma.animeListEntry.findMany({
    where: {
      profileId,
      animeId: { in: localAnimes.map((anime) => anime.id) },
    },
    select: { status: true, anime: { select: { anilistId: true } } },
  });
  for (const entry of entries) {
    if (entry.anime.anilistId !== null) {
      statusByAnilistId.set(entry.anime.anilistId, entry.status);
    }
  }
  return { localIdByAnilistId, statusByAnilistId };
}

function progressFrom(
  items: ResolvedItem[],
  cross: LocalCross,
): EditorialListProgress {
  let completed = 0;
  let watching = 0;
  let inLibrary = 0;
  let unresolved = 0;
  for (const item of items) {
    if (!item.anime) {
      unresolved += 1;
      continue;
    }
    const status = cross.statusByAnilistId.get(item.anime.anilistId);
    if (status) {
      inLibrary += 1;
      if (status === "COMPLETED") completed += 1;
      if (status === "WATCHING") watching += 1;
    }
  }
  return { total: items.length, completed, watching, inLibrary, unresolved };
}

/** Grade de /lists: todas as listas com progresso do perfil ativo. */
export async function loadEditorialListCards(
  profileId: string,
): Promise<EditorialListCardData[]> {
  // Para de disparar lotes depois do primeiro 429: com 30/min e
  // 12 unidades por lista, insistir só degrada o resto e ainda
  // consome a janela. As listas não tentadas degradam nesta visita
  // sem entrar no cache; a próxima visita aquece as seguintes.
  let rateLimited = false;
  const resolvedLists = await mapWithConcurrency(
    EDITORIAL_LISTS,
    LIST_CONCURRENCY,
    async (definition) => {
      if (rateLimited) {
        return {
          definition,
          items: definition.items.map((item) => ({
            definition: item,
            anime: null,
          })),
        };
      }
      const resolved = await resolveEditorialList(definition.slug);
      if (resolved?.rateLimited) rateLimited = true;
      return { definition, items: resolved?.items ?? [] };
    },
  );

  const allAnilistIds = [
    ...new Set(
      resolvedLists.flatMap(({ items }) =>
        items.flatMap((item) => (item.anime ? [item.anime.anilistId] : [])),
      ),
    ),
  ];
  const cross = await crossWithLibrary(allAnilistIds, profileId);

  return resolvedLists.map(({ definition, items }) => ({
    slug: definition.slug,
    title: definition.title,
    description: definition.description,
    coverUrls: items
      .flatMap((item) => (item.anime?.coverImageUrl ? [item.anime.coverImageUrl] : []))
      .slice(0, 4),
    progress: progressFrom(items, cross),
  }));
}

/** Detalhe de /lists/[slug]: itens clicáveis com selo de status. */
export async function loadEditorialListDetail(
  slug: string,
  profileId: string,
): Promise<{
  definition: EditorialListDefinition;
  items: EditorialListItemData[];
  progress: EditorialListProgress;
} | null> {
  const resolved = await resolveEditorialList(slug);
  if (!resolved) return null;
  const { definition, items } = resolved;

  const cross = await crossWithLibrary(
    items.flatMap((item) => (item.anime ? [item.anime.anilistId] : [])),
    profileId,
  );

  const itemData: EditorialListItemData[] = items.map(({ definition: item, anime }) => {
    if (!anime) {
      return {
        searchTitle: item.searchTitle,
        displayTitle: item.searchTitle,
        year: item.year ?? null,
        format: item.format ?? null,
        coverImageUrl: null,
        averageScore: null,
        episodeCount: null,
        href: null,
        status: null,
        degraded: true,
      };
    }
    const localId = cross.localIdByAnilistId.get(anime.anilistId);
    return {
      searchTitle: item.searchTitle,
      displayTitle: anime.displayTitle,
      year: candidateYear(anime),
      format: anime.format,
      coverImageUrl: anime.coverImageUrl,
      averageScore: anime.averageScore,
      episodeCount: anime.episodeCount,
      href: localId ? `/anime/${localId}` : `/anime/anilist/${anime.anilistId}`,
      status: cross.statusByAnilistId.get(anime.anilistId) ?? null,
      degraded: false,
    };
  });

  return { definition, items: itemData, progress: progressFrom(items, cross) };
}
