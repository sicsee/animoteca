/**
 * Sons sutis da interface (Fase 4, frente C) — WebAudio gerado, sem
 * arquivos de áudio.
 *
 * Regra:
 * - Desligado por padrão: só toca se `soundsEnabled` do perfil ativo
 *   for true (preferência buscada de forma leve em /api/settings e
 *   cacheada em memória por perfil; ver `primeUiSounds`).
 * - Só depois de interação do usuário: o AudioContext é criado/retomado
 *   dentro do handler do clique que dispara o som, nunca no carregamento
 *   da página nem no SSR (tudo aqui é no-op fora do navegador).
 * - Volume baixo (ganho máximo ~0.05) e sons curtos (< 0,35 s).
 * - Um som por ação: quem chama escolhe o tipo; chamadas repetidas em
 *   menos de 120 ms são ignoradas para não duplicar (ex.: clique +
 *   sucesso do mesmo fluxo).
 *
 * Tipos: "add" (adicionar à biblioteca), "complete" (concluir),
 * "favorite" (favoritar) e "nav" (clique de navegação principal).
 */

export type UiSoundKind = "add" | "complete" | "favorite" | "nav";

type Tone = { frequency: number; start: number; duration: number };

const SOUNDS: Record<UiSoundKind, Tone[]> = {
  // Dois tons ascendentes curtos.
  add: [
    { frequency: 659.25, start: 0, duration: 0.09 },
    { frequency: 987.77, start: 0.07, duration: 0.12 },
  ],
  // Arpejo de conclusão (três tons).
  complete: [
    { frequency: 523.25, start: 0, duration: 0.1 },
    { frequency: 783.99, start: 0.08, duration: 0.1 },
    { frequency: 1046.5, start: 0.16, duration: 0.16 },
  ],
  // Brilho agudo único.
  favorite: [
    { frequency: 1318.5, start: 0, duration: 0.08 },
    { frequency: 1567.98, start: 0.05, duration: 0.14 },
  ],
  // Clique discreto de navegação.
  nav: [{ frequency: 440, start: 0, duration: 0.05 }],
};

const MAX_GAIN = 0.05;
const MIN_INTERVAL_MS = 120;

let audioContext: AudioContext | null = null;
let lastPlayedAt = 0;

/** Cache da preferência por perfil (só memória; padrão desligado). */
const preferenceCache = new Map<string, boolean>();
let activeProfileId: string | null = null;
let preferenceRequest: Promise<void> | null = null;

function storedProfileId(): string | null {
  try {
    return localStorage.getItem("anime-plays-profile");
  } catch {
    return null;
  }
}

/**
 * Busca (uma vez por perfil) se os sons estão ligados e cacheia.
 * Chamado pelo shell ao montar e após salvar nas configurações via
 * `setUiSoundsEnabled`. Falha de rede = continua desligado.
 */
export function primeUiSounds(profileId?: string | null): void {
  if (typeof window === "undefined") return;
  const id = profileId ?? storedProfileId();
  activeProfileId = id;
  if (!id || preferenceCache.has(id) || preferenceRequest) return;
  preferenceRequest = (async () => {
    try {
      const response = await fetch(
        `/api/settings?profileId=${encodeURIComponent(id)}`,
        { cache: "no-store" },
      );
      if (!response.ok) return;
      const data = (await response.json().catch(() => null)) as {
        soundsEnabled?: unknown;
      } | null;
      if (data && typeof data.soundsEnabled === "boolean") {
        preferenceCache.set(id, data.soundsEnabled);
      }
    } catch {
      // Sem preferência conhecida, os sons ficam desligados.
    } finally {
      preferenceRequest = null;
    }
  })();
}

/** Atualiza o cache na hora (ex.: ao salvar em /settings). */
export function setUiSoundsEnabled(
  enabled: boolean,
  profileId?: string | null,
): void {
  const id = profileId ?? activeProfileId ?? storedProfileId();
  if (id) {
    activeProfileId = id;
    preferenceCache.set(id, enabled);
  }
}

export function uiSoundsEnabled(): boolean {
  const id = activeProfileId ?? storedProfileId();
  if (!id) return false;
  return preferenceCache.get(id) ?? false;
}

/**
 * Toca o som do tipo pedido se a preferência estiver ligada.
 * Deve ser chamado a partir de um handler de interação (clique/envio);
 * fora disso o navegador pode manter o contexto suspenso e nada toca.
 */
export function playUiSound(kind: UiSoundKind): void {
  if (typeof window === "undefined") return;
  if (!uiSoundsEnabled()) return;
  const now = performance.now();
  if (now - lastPlayedAt < MIN_INTERVAL_MS) return;
  lastPlayedAt = now;
  try {
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtor) return;
    audioContext ??= new AudioCtor();
    if (audioContext.state === "suspended") {
      void audioContext.resume();
    }
    const startAt = audioContext.currentTime;
    for (const tone of SOUNDS[kind]) {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = tone.frequency;
      const toneStart = startAt + tone.start;
      const toneEnd = toneStart + tone.duration;
      gain.gain.setValueAtTime(0, toneStart);
      gain.gain.linearRampToValueAtTime(MAX_GAIN, toneStart + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, toneEnd);
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start(toneStart);
      oscillator.stop(toneEnd + 0.02);
    }
  } catch {
    // Áudio indisponível nunca quebra o fluxo.
  }
}
