import "server-only";

/**
 * Cliente da API pública do AniList (GraphQL, sem chave de API).
 *
 * Server-only: importe apenas em Server Components, Route Handlers ou
 * Server Actions — nunca em componentes client.
 *
 * Cache: em memória, por processo (busca 5 min, detalhe 30 min). O guia
 * de `fetch` do Next instalado até permite cachear POST com
 * `next.revalidate`, mas o cache em memória é mais simples e previsível
 * aqui: evita depender da semântica de cache de POST do framework e
 * funciona igual em Route Handlers. Por isso o fetch usa `no-store` e
 * quem cacheia é este módulo. Em deploy com várias instâncias, cada uma
 * tem seu cache — aceitável para dados públicos de catálogo.
 *
 * Rate limit: o AniList limita requisições por IP e responde 429 com
 * `Retry-After`. Nesse caso lançamos `AnilistError` com
 * `retryAfterSeconds` para a API/UI decidir o que mostrar — não fazemos
 * retry automático para não piorar o bloqueio.
 */

const ANILIST_ENDPOINT = "https://graphql.anilist.co";
const REQUEST_TIMEOUT_MS = 10_000;
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const DETAIL_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_TAGS = 12;

// Unions espelhando os enums do Prisma (AnimeFormat, AnimeReleaseStatus,
// AnimeSeasonName em prisma/schema.prisma) — manter em sincronia.
type AnilistFormat =
  | "TV"
  | "TV_SHORT"
  | "MOVIE"
  | "SPECIAL"
  | "OVA"
  | "ONA"
  | "MUSIC";
type AnilistReleaseStatus =
  | "FINISHED"
  | "RELEASING"
  | "NOT_YET_RELEASED"
  | "CANCELLED"
  | "HIATUS";
type AnilistSeasonName = "WINTER" | "SPRING" | "SUMMER" | "FALL";

/** Anime normalizado a partir de um `Media` do AniList. */
export type AnilistAnime = {
  anilistId: number;
  malId: number | null;
  titleRomaji: string | null;
  titleEnglish: string | null;
  titleNative: string | null;
  /** english ?? romaji ?? native ("Sem título" se todos forem nulos). */
  displayTitle: string;
  format: AnilistFormat | null;
  releaseStatus: AnilistReleaseStatus | null;
  season: AnilistSeasonName | null;
  seasonYear: number | null;
  episodeCount: number | null;
  durationMinutes: number | null;
  genres: string[];
  /** Nomes das tags, sem spoiler, ordenadas por relevância (rank desc). */
  tags: string[];
  /** Estúdios principais (isMain). */
  studios: string[];
  /** Nota média do AniList, 0–100. */
  averageScore: number | null;
  popularity: number | null;
  coverImageUrl: string | null;
  bannerImageUrl: string | null;
  /** Descrição em texto puro (HTML básico removido). */
  description: string | null;
  startDate: {
    year: number | null;
    month: number | null;
    day: number | null;
  } | null;
  nextAiringEpisodeNumber: number | null;
  /** ISO string do próximo episódio, a partir do epoch `airingAt`. */
  nextAiringAt: string | null;
};

/** Erro de comunicação com o AniList, com mensagem em português. */
export class AnilistError extends Error {
  /** Status HTTP, quando houve resposta do AniList. */
  readonly status?: number;
  /** Segundos para aguardar antes de tentar de novo (resposta 429). */
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    options: { status?: number; retryAfterSeconds?: number } = {},
  ) {
    super(message);
    this.name = "AnilistError";
    this.status = options.status;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

// ---------------------------------------------------------------------------
// Cache em memória com TTL
// ---------------------------------------------------------------------------

type CacheEntry = { expiresAt: number; value: unknown };
const memoryCache = new Map<string, CacheEntry>();

function cacheGet<T>(key: string): T | undefined {
  const entry = memoryCache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    memoryCache.delete(key);
    return undefined;
  }
  return entry.value as T;
}

function cacheSet(key: string, value: unknown, ttlMs: number): void {
  // Poda simples para o cache não crescer sem limite num processo longo.
  if (memoryCache.size >= 500) {
    const now = Date.now();
    for (const [k, entry] of memoryCache) {
      if (entry.expiresAt <= now) memoryCache.delete(k);
    }
    if (memoryCache.size >= 500) memoryCache.clear();
  }
  memoryCache.set(key, { expiresAt: Date.now() + ttlMs, value });
}

// ---------------------------------------------------------------------------
// Queries GraphQL
// ---------------------------------------------------------------------------

const MEDIA_FIELDS = /* GraphQL */ `
  id
  idMal
  title {
    romaji
    english
    native
  }
  format
  status
  season
  seasonYear
  episodes
  duration
  genres
  tags {
    name
    rank
    isMediaSpoiler
  }
  studios(isMain: true) {
    nodes {
      name
    }
  }
  averageScore
  popularity
  coverImage {
    extraLarge
    large
  }
  bannerImage
  description(asHtml: false)
  startDate {
    year
    month
    day
  }
  nextAiringEpisode {
    episode
    airingAt
  }
  isAdult
`;

const SEARCH_QUERY = /* GraphQL */ `
  query SearchAnime($search: String, $page: Int, $perPage: Int) {
    Page(page: $page, perPage: $perPage) {
      media(
        search: $search
        type: ANIME
        isAdult: false
        sort: SEARCH_MATCH
      ) {
        ${MEDIA_FIELDS}
      }
    }
  }
`;

const TRENDING_QUERY = /* GraphQL */ `
  query TrendingAnime($perPage: Int) {
    Page(page: 1, perPage: $perPage) {
      media(type: ANIME, isAdult: false, sort: TRENDING_DESC) {
        ${MEDIA_FIELDS}
      }
    }
  }
`;

const SEASON_QUERY = /* GraphQL */ `
  query SeasonAnime($season: MediaSeason, $seasonYear: Int, $perPage: Int) {
    Page(page: 1, perPage: $perPage) {
      media(
        type: ANIME
        isAdult: false
        season: $season
        seasonYear: $seasonYear
        sort: POPULARITY_DESC
      ) {
        ${MEDIA_FIELDS}
      }
    }
  }
`;

const DETAIL_QUERY = /* GraphQL */ `
  query AnimeById($id: Int) {
    Media(id: $id, type: ANIME) {
      ${MEDIA_FIELDS}
    }
  }
`;

// ---------------------------------------------------------------------------
// Transporte
// ---------------------------------------------------------------------------

type GraphQLResponse<T> = {
  data?: T | null;
  errors?: Array<{ message?: string; status?: number }>;
};

function parseRetryAfterSeconds(res: Response): number | undefined {
  const header = res.headers.get("retry-after");
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const dateMs = Date.parse(header);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
  }
  return undefined;
}

async function anilistGraphQL<T>(
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(ANILIST_ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
      // Quem cacheia é o cache em memória deste módulo (ver topo do arquivo).
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new AnilistError(
        "O AniList demorou demais para responder. Tente novamente em instantes.",
      );
    }
    throw new AnilistError(
      "Não foi possível conectar ao AniList. Verifique sua conexão e tente novamente.",
    );
  } finally {
    clearTimeout(timeout);
  }

  if (res.status === 429) {
    const retryAfterSeconds = parseRetryAfterSeconds(res);
    throw new AnilistError(
      retryAfterSeconds !== undefined
        ? `Muitas requisições ao AniList. Aguarde ${retryAfterSeconds} segundo(s) e tente novamente.`
        : "Muitas requisições ao AniList. Aguarde um pouco e tente novamente.",
      { status: 429, retryAfterSeconds },
    );
  }

  let payload: GraphQLResponse<T> | null = null;
  try {
    payload = (await res.json()) as GraphQLResponse<T>;
  } catch {
    payload = null;
  }

  const firstError = payload?.errors?.find((e) => e?.message);

  if (!res.ok) {
    throw new AnilistError(
      `O AniList respondeu com erro (HTTP ${res.status})${
        firstError?.message ? `: ${firstError.message}` : "."
      }`,
      { status: res.status },
    );
  }

  if (!payload || payload.data == null) {
    // Ex.: Media inexistente volta com data nulo e erro "Not Found." (404).
    throw new AnilistError(
      firstError?.message
        ? `Erro do AniList: ${firstError.message}`
        : "Resposta inesperada do AniList.",
      { status: firstError?.status },
    );
  }

  return payload.data;
}

// ---------------------------------------------------------------------------
// Normalização
// ---------------------------------------------------------------------------

type RawMedia = {
  id?: number | null;
  idMal?: number | null;
  title?: {
    romaji?: string | null;
    english?: string | null;
    native?: string | null;
  } | null;
  format?: string | null;
  status?: string | null;
  season?: string | null;
  seasonYear?: number | null;
  episodes?: number | null;
  duration?: number | null;
  genres?: Array<string | null> | null;
  tags?: Array<{
    name?: string | null;
    rank?: number | null;
    isMediaSpoiler?: boolean | null;
  } | null> | null;
  studios?: { nodes?: Array<{ name?: string | null } | null> | null } | null;
  averageScore?: number | null;
  popularity?: number | null;
  coverImage?: {
    extraLarge?: string | null;
    large?: string | null;
  } | null;
  bannerImage?: string | null;
  description?: string | null;
  startDate?: {
    year?: number | null;
    month?: number | null;
    day?: number | null;
  } | null;
  nextAiringEpisode?: {
    episode?: number | null;
    airingAt?: number | null;
  } | null;
  isAdult?: boolean | null;
};

const FORMATS: readonly string[] = [
  "TV",
  "TV_SHORT",
  "MOVIE",
  "SPECIAL",
  "OVA",
  "ONA",
  "MUSIC",
];
const RELEASE_STATUSES: readonly string[] = [
  "FINISHED",
  "RELEASING",
  "NOT_YET_RELEASED",
  "CANCELLED",
  "HIATUS",
];
const SEASONS: readonly string[] = ["WINTER", "SPRING", "SUMMER", "FALL"];

/** URL de imagem do AniList; o placeholder "default.jpg" vira null. */
function cleanImageUrl(value: string | null | undefined): string | null {
  const cleaned = cleanString(value);
  if (!cleaned || cleaned.endsWith("/default.jpg")) return null;
  return cleaned;
}

function cleanString(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * A API devolve /cover/medium/ (~155px, borrado no pôster grande) no campo
 * large, e /cover/extraLarge/ responde 404 em muitos títulos.
 * /cover/large/ tem 460px e existe sempre: normaliza para ele.
 */
function normalizeCoverUrl(url: string | null): string | null {
  if (!url) return null;
  return url
    .replace("/cover/medium/", "/cover/large/")
    .replace("/cover/extraLarge/", "/cover/large/");
}

function cleanNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function cleanEnum<T extends string>(
  value: string | null | undefined,
  allowed: readonly string[],
): T | null {
  return value && allowed.includes(value) ? (value as T) : null;
}

function uniqueStrings(values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const cleaned = cleanString(value);
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      result.push(cleaned);
    }
  }
  return result;
}

/** Remove HTML básico (<br>, <i>, links etc.) da descrição do AniList. */
function cleanDescription(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text ? text : null;
}

function normalizeMedia(raw: RawMedia): AnilistAnime | null {
  const anilistId = cleanNumber(raw.id);
  if (anilistId === null) return null;

  const titleRomaji = cleanString(raw.title?.romaji);
  const titleEnglish = cleanString(raw.title?.english);
  const titleNative = cleanString(raw.title?.native);

  const tags = uniqueStrings(
    (raw.tags ?? [])
      .filter((tag) => tag && !tag.isMediaSpoiler)
      .slice()
      .sort((a, b) => (b?.rank ?? -1) - (a?.rank ?? -1))
      .map((tag) => tag?.name),
  ).slice(0, MAX_TAGS);

  const startDate =
    raw.startDate &&
    (raw.startDate.year != null ||
      raw.startDate.month != null ||
      raw.startDate.day != null)
      ? {
          year: cleanNumber(raw.startDate.year),
          month: cleanNumber(raw.startDate.month),
          day: cleanNumber(raw.startDate.day),
        }
      : null;

  const airingAt = cleanNumber(raw.nextAiringEpisode?.airingAt);

  return {
    anilistId,
    malId: cleanNumber(raw.idMal),
    titleRomaji,
    titleEnglish,
    titleNative,
    displayTitle: titleEnglish ?? titleRomaji ?? titleNative ?? "Sem título",
    format: cleanEnum<AnilistFormat>(raw.format, FORMATS),
    releaseStatus: cleanEnum<AnilistReleaseStatus>(
      raw.status,
      RELEASE_STATUSES,
    ),
    season: cleanEnum<AnilistSeasonName>(raw.season, SEASONS),
    seasonYear: cleanNumber(raw.seasonYear),
    episodeCount: cleanNumber(raw.episodes),
    durationMinutes: cleanNumber(raw.duration),
    genres: uniqueStrings(raw.genres ?? []),
    tags,
    studios: uniqueStrings(
      (raw.studios?.nodes ?? []).map((node) => node?.name),
    ),
    averageScore: cleanNumber(raw.averageScore),
    popularity: cleanNumber(raw.popularity),
    coverImageUrl: normalizeCoverUrl(
      cleanString(raw.coverImage?.large) ??
        cleanString(raw.coverImage?.extraLarge),
    ),
    bannerImageUrl: cleanString(raw.bannerImage),
    description: cleanDescription(raw.description),
    startDate,
    nextAiringEpisodeNumber: cleanNumber(raw.nextAiringEpisode?.episode),
    nextAiringAt:
      airingAt !== null && airingAt > 0
        ? new Date(airingAt * 1000).toISOString()
        : null,
  };
}

// ---------------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------------

/**
 * Busca animes no AniList (sem conteúdo adulto), ordenados por relevância.
 * Query vazia retorna lista vazia sem chamar a API.
 */
export async function searchAnilistAnime(
  query: string,
  page = 1,
  perPage = 24,
): Promise<AnilistAnime[]> {
  const search = query.trim();
  if (!search) return [];

  const safePage = Math.max(1, Math.floor(page) || 1);
  const safePerPage = Math.min(50, Math.max(1, Math.floor(perPage) || 24));

  const cacheKey = `search:${search.toLowerCase()}:${safePage}:${safePerPage}`;
  const cached = cacheGet<AnilistAnime[]>(cacheKey);
  if (cached) return cached;

  const data = await anilistGraphQL<{
    Page?: { media?: Array<RawMedia | null> | null } | null;
  }>(SEARCH_QUERY, { search, page: safePage, perPage: safePerPage });

  const results = (data.Page?.media ?? [])
    .filter((media): media is RawMedia => Boolean(media) && !media?.isAdult)
    .map(normalizeMedia)
    .filter((anime): anime is AnilistAnime => anime !== null);

  cacheSet(cacheKey, results, SEARCH_CACHE_TTL_MS);
  return results;
}


/**
 * Capas em alta no AniList: mosaico da tela inicial pré-login e
 * seção "Em alta agora" da home (2026-12-27). Cache de 30 min;
 * quem chama degrada graciosamente se isto falhar.
 */
export async function getTrendingAnilistAnime(perPage = 9): Promise<AnilistAnime[]> {
  const safePerPage = Math.min(24, Math.max(1, Math.floor(perPage) || 9));
  const cacheKey = `trending:${safePerPage}`;
  const cached = cacheGet<AnilistAnime[]>(cacheKey);
  if (cached) return cached;
  const data = await anilistGraphQL<{
    Page?: { media?: Array<RawMedia | null> | null } | null;
  }>(TRENDING_QUERY, { perPage: safePerPage });
  const results = (data.Page?.media ?? [])
    .filter((media): media is RawMedia => Boolean(media) && !media?.isAdult)
    .map(normalizeMedia)
    .filter((anime): anime is AnilistAnime => anime !== null);
  cacheSet(cacheKey, results, DETAIL_CACHE_TTL_MS);
  return results;
}

/**
 * Temporada atual do AniList (seção da home, 2026-12-27): estação
 * pelo calendário do AniList — WINTER jan–mar, SPRING abr–jun,
 * SUMMER jul–set, FALL out–dez — no fuso do usuário
 * (America/Sao_Paulo), ordenada por popularidade. Mesmo cache de
 * 30 min do trending; quem chama degrada se isto falhar.
 */
export async function getCurrentSeasonAnilistAnime(
  perPage = 12,
): Promise<AnilistAnime[]> {
  const safePerPage = Math.min(24, Math.max(1, Math.floor(perPage) || 12));
  const parts = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "numeric",
    timeZone: "America/Sao_Paulo",
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const season: AnilistSeasonName =
    month <= 3 ? "WINTER" : month <= 6 ? "SPRING" : month <= 9 ? "SUMMER" : "FALL";
  const cacheKey = `season:${year}-${season}:${safePerPage}`;
  const cached = cacheGet<AnilistAnime[]>(cacheKey);
  if (cached) return cached;
  const data = await anilistGraphQL<{
    Page?: { media?: Array<RawMedia | null> | null } | null;
  }>(SEASON_QUERY, { season, seasonYear: year, perPage: safePerPage });
  const results = (data.Page?.media ?? [])
    .filter((media): media is RawMedia => Boolean(media) && !media?.isAdult)
    .map(normalizeMedia)
    .filter((anime): anime is AnilistAnime => anime !== null);
  cacheSet(cacheKey, results, DETAIL_CACHE_TTL_MS);
  return results;
}

/**
 * Detalhe de um anime pelo ID do AniList.
 * Retorna `null` se não existir (ou for conteúdo adulto, fora do catálogo).
 */
export async function getAnilistAnime(
  anilistId: number,
): Promise<AnilistAnime | null> {
  if (!Number.isInteger(anilistId) || anilistId <= 0) return null;

  const cacheKey = `detail:${anilistId}`;
  const cached = cacheGet<AnilistAnime | null>(cacheKey);
  if (cached !== undefined) return cached;

  let data: { Media?: RawMedia | null };
  try {
    data = await anilistGraphQL<{ Media?: RawMedia | null }>(DETAIL_QUERY, {
      id: anilistId,
    });
  } catch (error) {
    if (error instanceof AnilistError && error.status === 404) {
      cacheSet(cacheKey, null, DETAIL_CACHE_TTL_MS);
      return null;
    }
    throw error;
  }

  const anime =
    data.Media && !data.Media.isAdult ? normalizeMedia(data.Media) : null;
  cacheSet(cacheKey, anime, DETAIL_CACHE_TTL_MS);
  return anime;
}


// ---------------------------------------------------------------------------
// Detalhe estendido: relações, personagens e equipe (Fase 3, frente C)
// ---------------------------------------------------------------------------
//
// Função separada de `getAnilistAnime` de propósito: o tipo
// `AnilistAnime` alimenta busca e o serviço de catálogo, e relações/
// personagens/equipe são só exibição na ficha — não vão para o banco.
// Mesmo cache em memória (30 min) e mesmos erros (`AnilistError`);
// quem chama deve degradar graciosamente se isto falhar.

/** Relação com outro anime (sequência, prequela, spin-off etc.). */
export type AnilistRelation = {
  anilistId: number;
  /** Tipo bruto do AniList, ex.: "SEQUEL", "PREQUEL", "SIDE_STORY". */
  relationType: string;
  displayTitle: string;
  format: AnilistFormat | null;
  coverImageUrl: string | null;
};

/** Personagem principal/coadjuvante, com dublador japonês se houver. */
export type AnilistCharacter = {
  id: number;
  name: string;
  /** "MAIN" | "SUPPORTING" | "BACKGROUND" (bruto do AniList). */
  role: string;
  imageUrl: string | null;
  voiceActorName: string | null;
};

/** Pessoa da equipe principal (direção, criação original, música…). */
export type AnilistStaffMember = {
  id: number;
  name: string;
  /** Papel bruto do AniList, ex.: "Director", "Original Creator". */
  role: string;
  imageUrl: string | null;
};

export type AnilistAnimeExtras = {
  relations: AnilistRelation[];
  characters: AnilistCharacter[];
  staff: AnilistStaffMember[];
};

const MAX_RELATIONS = 12;
const MAX_CHARACTERS = 12;
const MAX_STAFF = 12;

/** Ordem de exibição das relações: história principal primeiro. */
const RELATION_PRIORITY: Record<string, number> = {
  PREQUEL: 0,
  SEQUEL: 1,
  PARENT: 2,
  SIDE_STORY: 3,
  SPIN_OFF: 4,
  ALTERNATIVE: 5,
  SUMMARY: 6,
  COMPILATION: 7,
  CONTAINS: 8,
  ADAPTATION: 9,
  CHARACTER: 10,
  OTHER: 11,
};

const EXTRAS_QUERY = /* GraphQL */ `
  query AnimeExtrasById($id: Int) {
    Media(id: $id, type: ANIME) {
      isAdult
      relations {
        edges {
          relationType
          node {
            id
            type
            format
            isAdult
            title {
              romaji
              english
              native
            }
            coverImage {
              extraLarge
              large
            }
          }
        }
      }
      characters(sort: [ROLE, RELEVANCE], perPage: ${MAX_CHARACTERS}) {
        edges {
          role
          node {
            id
            name {
              full
              native
            }
            image {
              large
              medium
            }
          }
          voiceActors(language: JAPANESE, sort: [RELEVANCE]) {
            name {
              full
            }
          }
        }
      }
      staff(sort: [RELEVANCE], perPage: ${MAX_STAFF}) {
        edges {
          role
          node {
            id
            name {
              full
              native
            }
            image {
              large
              medium
            }
          }
        }
      }
    }
  }
`;

type RawExtrasMedia = {
  isAdult?: boolean | null;
  relations?: {
    edges?: Array<{
      relationType?: string | null;
      node?: {
        id?: number | null;
        type?: string | null;
        format?: string | null;
        isAdult?: boolean | null;
        title?: {
          romaji?: string | null;
          english?: string | null;
          native?: string | null;
        } | null;
        coverImage?: {
          extraLarge?: string | null;
          large?: string | null;
        } | null;
      } | null;
    } | null> | null;
  } | null;
  characters?: {
    edges?: Array<{
      role?: string | null;
      node?: {
        id?: number | null;
        name?: { full?: string | null; native?: string | null } | null;
        image?: { large?: string | null; medium?: string | null } | null;
      } | null;
      voiceActors?: Array<{
        name?: { full?: string | null } | null;
      } | null> | null;
    } | null> | null;
  } | null;
  staff?: {
    edges?: Array<{
      role?: string | null;
      node?: {
        id?: number | null;
        name?: { full?: string | null; native?: string | null } | null;
        image?: { large?: string | null; medium?: string | null } | null;
      } | null;
    } | null> | null;
  } | null;
};

function normalizeExtras(raw: RawExtrasMedia): AnilistAnimeExtras {
  const seenRelations = new Set<number>();
  const relations: AnilistRelation[] = [];
  for (const edge of raw.relations?.edges ?? []) {
    const node = edge?.node;
    const anilistId = cleanNumber(node?.id);
    // Só animes: mangá/novel não têm ficha em /anime/anilist/[id].
    if (
      anilistId === null ||
      node?.type !== "ANIME" ||
      node?.isAdult ||
      seenRelations.has(anilistId)
    ) {
      continue;
    }
    seenRelations.add(anilistId);
    relations.push({
      anilistId,
      relationType: cleanString(edge?.relationType) ?? "OTHER",
      displayTitle:
        cleanString(node.title?.english) ??
        cleanString(node.title?.romaji) ??
        cleanString(node.title?.native) ??
        "Sem título",
      format: cleanEnum<AnilistFormat>(node.format, FORMATS),
      coverImageUrl: normalizeCoverUrl(
        cleanString(node.coverImage?.large) ??
          cleanString(node.coverImage?.extraLarge),
      ),
    });
  }
  relations.sort(
    (a, b) =>
      (RELATION_PRIORITY[a.relationType] ?? 99) -
      (RELATION_PRIORITY[b.relationType] ?? 99),
  );

  const seenCharacters = new Set<number>();
  const characters: AnilistCharacter[] = [];
  for (const edge of raw.characters?.edges ?? []) {
    const node = edge?.node;
    const id = cleanNumber(node?.id);
    const name =
      cleanString(node?.name?.full) ?? cleanString(node?.name?.native);
    if (id === null || !name || seenCharacters.has(id)) continue;
    seenCharacters.add(id);
    characters.push({
      id,
      name,
      role: cleanString(edge?.role) ?? "SUPPORTING",
      imageUrl:
        cleanImageUrl(node?.image?.large) ?? cleanImageUrl(node?.image?.medium),
      voiceActorName: cleanString(edge?.voiceActors?.[0]?.name?.full),
    });
  }

  const seenStaff = new Set<string>();
  const staff: AnilistStaffMember[] = [];
  for (const edge of raw.staff?.edges ?? []) {
    const node = edge?.node;
    const id = cleanNumber(node?.id);
    const name =
      cleanString(node?.name?.full) ?? cleanString(node?.name?.native);
    const role = cleanString(edge?.role);
    if (id === null || !name || !role) continue;
    // A mesma pessoa pode aparecer em vários papéis; mantém cada papel.
    const key = `${id}:${role}`;
    if (seenStaff.has(key)) continue;
    seenStaff.add(key);
    staff.push({
      id,
      name,
      role,
      imageUrl:
        cleanImageUrl(node?.image?.large) ?? cleanImageUrl(node?.image?.medium),
    });
  }

  return {
    relations: relations.slice(0, MAX_RELATIONS),
    characters: characters.slice(0, MAX_CHARACTERS),
    staff: staff.slice(0, MAX_STAFF),
  };
}

/**
 * Relações, personagens e equipe de um anime pelo ID do AniList.
 * Retorna `null` se não existir (ou for conteúdo adulto). Lança
 * `AnilistError` em falha de rede/rate limit — a ficha deve tratar
 * e renderizar sem essas seções.
 */
export async function getAnilistAnimeExtras(
  anilistId: number,
): Promise<AnilistAnimeExtras | null> {
  if (!Number.isInteger(anilistId) || anilistId <= 0) return null;

  const cacheKey = `detail-extras:${anilistId}`;
  const cached = cacheGet<AnilistAnimeExtras | null>(cacheKey);
  if (cached !== undefined) return cached;

  let data: { Media?: RawExtrasMedia | null };
  try {
    data = await anilistGraphQL<{ Media?: RawExtrasMedia | null }>(
      EXTRAS_QUERY,
      { id: anilistId },
    );
  } catch (error) {
    if (error instanceof AnilistError && error.status === 404) {
      cacheSet(cacheKey, null, DETAIL_CACHE_TTL_MS);
      return null;
    }
    throw error;
  }

  const extras =
    data.Media && !data.Media.isAdult ? normalizeExtras(data.Media) : null;
  cacheSet(cacheKey, extras, DETAIL_CACHE_TTL_MS);
  return extras;
}

// ---------------------------------------------------------------------------
// Busca em lote (Fase 4, frente B: listas editoriais)
// ---------------------------------------------------------------------------
//
// Resolver uma lista editorial item a item custaria 10–20 buscas; a
// grade de /lists resolveria as 10 listas de uma vez (~120 requisições)
// e tomaria 429 do AniList. Esta função manda várias buscas numa única
// requisição GraphQL com aliases (`q0: Page(...)`, `q1: Page(...)`…),
// com campos leves (sem descrição/tags/estúdios). O resultado é um
// resumo — quem precisa do detalhe completo usa `getAnilistAnime`.
//
// Cache: mesmo cache em memória, chave própria (`search-summary:`) para
// não poluir o cache de `searchAnilistAnime` com objetos sem os campos
// pesados. TTL de 30 min; a camada editorial cacheia por cima disso.
// Erros sobem como `AnilistError` (inclusive 429 com retryAfterSeconds);
// quem chama decide degradar ou cair para buscas individuais.

/** Resumo leve de um anime, suficiente para cards e listas. */
export type AnilistAnimeSummary = Pick<
  AnilistAnime,
  | "anilistId"
  | "titleRomaji"
  | "titleEnglish"
  | "titleNative"
  | "displayTitle"
  | "format"
  | "seasonYear"
  | "episodeCount"
  | "durationMinutes"
  | "genres"
  | "averageScore"
  | "popularity"
  | "coverImageUrl"
  | "startDate"
>;

const SUMMARY_FIELDS = /* GraphQL */ `
  id
  title {
    romaji
    english
    native
  }
  format
  seasonYear
  episodes
  duration
  genres
  averageScore
  popularity
  coverImage {
    extraLarge
    large
  }
  startDate {
    year
    month
    day
  }
  isAdult
`;

/** Máximo de buscas por requisição em lote (complexidade do AniList). */
const MAX_BATCH_SEARCHES = 12;

function toSummary(anime: AnilistAnime): AnilistAnimeSummary {
  return {
    anilistId: anime.anilistId,
    titleRomaji: anime.titleRomaji,
    titleEnglish: anime.titleEnglish,
    titleNative: anime.titleNative,
    displayTitle: anime.displayTitle,
    format: anime.format,
    seasonYear: anime.seasonYear,
    episodeCount: anime.episodeCount,
    durationMinutes: anime.durationMinutes,
    genres: anime.genres,
    averageScore: anime.averageScore,
    popularity: anime.popularity,
    coverImageUrl: anime.coverImageUrl,
    startDate: anime.startDate,
  };
}

/**
 * Busca vários títulos de uma vez, na mesma ordem de `queries`.
 * Cada posição devolve os candidatos daquela busca (pode ser vazia).
 * Queries vazias devolvem lista vazia sem ir à API.
 */
export async function searchAnilistAnimeBatch(
  queries: string[],
  perPage = 8,
): Promise<AnilistAnimeSummary[][]> {
  const safePerPage = Math.min(25, Math.max(1, Math.floor(perPage) || 8));
  const results: AnilistAnimeSummary[][] = queries.map(() => []);
  const missing: Array<{ index: number; search: string; cacheKey: string }> =
    [];

  queries.forEach((query, index) => {
    const search = query.trim();
    if (!search) return;
    const cacheKey = `search-summary:${search.toLowerCase()}:${safePerPage}`;
    const cached = cacheGet<AnilistAnimeSummary[]>(cacheKey);
    if (cached) {
      results[index] = cached;
    } else {
      missing.push({ index, search, cacheKey });
    }
  });

  // Lotes sequenciais de até MAX_BATCH_SEARCHES buscas por requisição.
  for (let start = 0; start < missing.length; start += MAX_BATCH_SEARCHES) {
    const chunk = missing.slice(start, start + MAX_BATCH_SEARCHES);
    const variableDefs = chunk.map((_, i) => `$s${i}: String`).join(", ");
    const aliases = chunk
      .map(
        (_, i) => /* GraphQL */ `
          q${i}: Page(page: 1, perPage: ${safePerPage}) {
            media(
              search: $s${i}
              type: ANIME
              isAdult: false
              sort: SEARCH_MATCH
            ) {
              ${SUMMARY_FIELDS}
            }
          }`,
      )
      .join("\n");
    const variables: Record<string, unknown> = {};
    chunk.forEach((item, i) => {
      variables[`s${i}`] = item.search;
    });

    const data = await anilistGraphQL<
      Record<string, { media?: Array<RawMedia | null> | null } | null>
    >(`query SearchAnimeBatch(${variableDefs}) { ${aliases} }`, variables);

    chunk.forEach((item, i) => {
      const summaries = (data[`q${i}`]?.media ?? [])
        .filter((media): media is RawMedia => Boolean(media) && !media?.isAdult)
        .map(normalizeMedia)
        .filter((anime): anime is AnilistAnime => anime !== null)
        .map(toSummary);
      cacheSet(item.cacheKey, summaries, DETAIL_CACHE_TTL_MS);
      results[item.index] = summaries;
    });
  }

  return results;
}
