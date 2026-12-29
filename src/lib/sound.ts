const ENABLED_KEY = 'zuno_sound_enabled';
const VOLUME_KEY = 'zuno_sound_volume';
const DEFAULT_VOLUME = 0.35;
/** Evita dois feedbacks idênticos no mesmo ciclo (ex.: feedback inline + toast). */
const DEDUPE_WINDOW_MS = 140;

type SoundKind = 'success' | 'error';

let audioCtx: AudioContext | null = null;
let unlockBound = false;
let lastPlayKind: SoundKind | null = null;
let lastPlayedAt = 0;

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_VOLUME;
  return Math.min(1, Math.max(0, value));
}

export function getSoundEnabled(): boolean {
  try {
    const raw = localStorage.getItem(ENABLED_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ENABLED_KEY, String(enabled));
  } catch {
    // ignore persistence failure
  }
}

export function getSoundVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    if (raw === null) return DEFAULT_VOLUME;
    return clampVolume(Number(raw));
  } catch {
    return DEFAULT_VOLUME;
  }
}

export function setSoundVolume(volume: number): void {
  try {
    localStorage.setItem(VOLUME_KEY, String(clampVolume(volume)));
  } catch {
    // ignore persistence failure
  }
}

function detachUnlockListeners(): void {
  if (!unlockBound || typeof document === 'undefined') return;
  document.removeEventListener('pointerdown', handleUnlock);
  document.removeEventListener('keydown', handleUnlock);
  document.removeEventListener('touchstart', handleUnlock);
  unlockBound = false;
}

/** Cria o contexto apenas durante uma interação legítima (evita aviso de autoplay). */
function ensureAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (audioCtx?.state === 'closed') audioCtx = null;
  if (audioCtx) return audioCtx;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    audioCtx = new Ctx();
  } catch {
    return null;
  }
  return audioCtx;
}

function hasUserActivation(): boolean {
  if (typeof navigator === 'undefined') return false;
  const activation = (navigator as Navigator & { userActivation?: { isActive?: boolean } }).userActivation;
  return !!activation?.isActive;
}

function handleUnlock(): void {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  if (ctx.state === 'running') {
    detachUnlockListeners();
    return;
  }
  // resume() é chamado de forma síncrona dentro do gesto do usuário.
  void ctx.resume().then(() => {
    if (ctx.state === 'running') detachUnlockListeners();
  }).catch(() => {});
}

export function initSoundUnlock(): void {
  if (typeof document === 'undefined') return;
  if (audioCtx?.state === 'running') {
    detachUnlockListeners();
    return;
  }
  if (unlockBound) return;
  unlockBound = true;
  document.addEventListener('pointerdown', handleUnlock, { passive: true });
  document.addEventListener('keydown', handleUnlock);
  document.addEventListener('touchstart', handleUnlock, { passive: true });
}

async function ensureUnlocked(): Promise<AudioContext | null> {
  // Não cria AudioContext fora de um gesto: apenas reusa o contexto já desbloqueado.
  const ctx = audioCtx ?? (hasUserActivation() ? ensureAudioContext() : null);
  if (!ctx) {
    initSoundUnlock();
    return null;
  }
  if (ctx.state !== 'running') {
    try {
      await ctx.resume();
    } catch {
      initSoundUnlock();
      return null;
    }
  }
  if (ctx.state !== 'running') {
    initSoundUnlock();
    return null;
  }
  detachUnlockListeners();
  return ctx;
}

function tone(
  ctx: AudioContext,
  freq: number,
  start: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'sine',
  stopFreq?: number,
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (stopFreq && stopFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, stopFreq), start + duration);
  }
  const attack = Math.min(0.015, duration * 0.25);
  const release = Math.min(0.08, duration * 0.45);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + attack);
  gain.gain.setValueAtTime(Math.max(0.0002, volume), Math.max(start + attack, start + duration - release));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

async function play(kind: SoundKind, force = false): Promise<void> {
  if (!force && !getSoundEnabled()) return;
  const volume = clampVolume(getSoundVolume());
  if (volume <= 0) return;

  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!force && kind === lastPlayKind && nowMs - lastPlayedAt < DEDUPE_WINDOW_MS) return;

  const ctx = await ensureUnlocked();
  if (!ctx) return;
  if (!force) {
    lastPlayKind = kind;
    lastPlayedAt = nowMs;
  }
  const start = ctx.currentTime + 0.01;

  if (kind === 'success') {
    // Two short ascending notes (pleasant/modern).
    tone(ctx, 660, start, 0.11, volume * 0.22, 'sine');
    tone(ctx, 990, start + 0.11, 0.16, volume * 0.2, 'sine');
  } else {
    // Short discreet low error tone.
    tone(ctx, 220, start, 0.16, volume * 0.18, 'triangle', 140);
  }
}

export function playSuccessSound(): void {
  void play('success').catch(() => {});
}

export function playErrorSound(): void {
  void play('error').catch(() => {});
}

/** Prévia explícita das preferências: toca mesmo com os feedbacks desativados. */
export function previewSound(kind: SoundKind): void {
  void play(kind, true).catch(() => {});
}
