/**
 * Status da lista do usuário e regra das datas de início/conclusão.
 *
 * Módulo puro (sem imports): pode ser usado tanto no servidor (API)
 * quanto no cliente (UI). Os valores espelham o enum `AnimeListStatus`
 * do Prisma (prisma/schema.prisma) — manter os dois em sincronia.
 */

export type AnimeListStatusValue =
  | "WATCHLIST"
  | "WATCHING"
  | "PAUSED"
  | "DROPPED"
  | "COMPLETED";

/** Ordem de exibição dos status (prateleira, chips e abas) — versão A, 2026-12-27. */
export const ANIME_STATUS_ORDER: readonly AnimeListStatusValue[] = [
  "COMPLETED",
  "WATCHING",
  "WATCHLIST",
  "PAUSED",
  "DROPPED",
];

/**
 * Rótulos em português para a UI — linguagem de tracker (2026-12-27):
 * já assisti / assistindo / quero assistir são os três principais;
 * pausado e dropado ficam secundários, no fim da ordem.
 */
export const ANIME_STATUS_LABELS: Record<AnimeListStatusValue, string> = {
  WATCHLIST: "Quero assistir",
  WATCHING: "Assistindo",
  PAUSED: "Pausado",
  DROPPED: "Dropado",
  COMPLETED: "Já assisti",
};

/** Type guard para valores vindos de fora (body da API, query string etc.). */
export function isAnimeListStatus(
  value: unknown,
): value is AnimeListStatusValue {
  return (
    typeof value === "string" &&
    (ANIME_STATUS_ORDER as readonly string[]).includes(value)
  );
}

export type ResolveEntryDatesInput = {
  /** Status atual da entrada; `null` quando a entrada está sendo criada. */
  currentStatus: AnimeListStatusValue | null;
  /** Status para o qual a entrada vai (pode ser igual ao atual). */
  nextStatus: AnimeListStatusValue;
  startedAt: Date | null;
  completedAt: Date | null;
  /** Instante "agora"; injetável para testes. Default: `new Date()`. */
  now?: Date;
};

export type ResolveEntryDatesResult = {
  startedAt: Date | null;
  completedAt: Date | null;
};

/**
 * Calcula `startedAt`/`completedAt` resultantes de uma transição de status.
 *
 * Regras:
 * - Entrar em WATCHING, PAUSED, DROPPED ou COMPLETED sem `startedAt`
 *   preenche `startedAt` com `now` (a pessoa já começou, mesmo que tenha
 *   pulado direto para pausado/dropado/concluído).
 * - Entrar em COMPLETED sem `completedAt` preenche `completedAt` com `now`.
 * - Sair de COMPLETED para qualquer outro status limpa `completedAt`
 *   (não está mais concluído).
 * - Voltar para WATCHLIST não apaga um `startedAt` existente (histórico
 *   de que já começou um dia é preservado).
 * - Datas já existentes nunca são sobrescritas por esta função.
 *
 * IMPORTANTE: datas explícitas informadas pelo usuário (ex.: "comecei em
 * 10/01", "terminei em 02/02", ou limpar uma data) têm prioridade sobre
 * este cálculo automático. A API deve aplicar os valores explícitos
 * DEPOIS de chamar esta função, sobrescrevendo o resultado.
 */
export function resolveEntryDates({
  currentStatus,
  nextStatus,
  startedAt,
  completedAt,
  now = new Date(),
}: ResolveEntryDatesInput): ResolveEntryDatesResult {
  let nextStartedAt = startedAt;
  let nextCompletedAt = completedAt;

  if (nextStatus !== "WATCHLIST" && nextStartedAt === null) {
    nextStartedAt = now;
  }

  if (nextStatus === "COMPLETED") {
    if (nextCompletedAt === null) {
      nextCompletedAt = now;
    }
  } else if (currentStatus === "COMPLETED") {
    nextCompletedAt = null;
  }

  return { startedAt: nextStartedAt, completedAt: nextCompletedAt };
}

/** Classe de cor do status (CSS em globals.css) — sempre com rótulo junto. */
export function statusColorClass(status: AnimeListStatusValue): string {
  return `status-text--${status.toLowerCase()}`;
}
