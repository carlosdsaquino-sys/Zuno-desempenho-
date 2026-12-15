const ENABLED_KEY = 'zuno_sound_enabled';
const VOLUME_KEY = 'zuno_sound_volume';
const DEFAULT_VOLUME = 0.35;

let audioCtx: AudioContext | null = null;
let unlocked = false;
let unlockBound = false;

type SoundKind = 'success' | 'error';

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

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  return audioCtx;
}

async function ensureUnlocked(): Promise<AudioContext | null> {
  const ctx = getAudioContext();
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return null;
    }
  }
  unlocked = ctx.state === 'running';
  return unlocked ? ctx : null;
}

function handleUnlock(): void {
  void ensureUnlocked().finally(() => {
    if (unlocked) {
      document.removeEventListener('pointerdown', handleUnlock);
      document.removeEventListener('keydown', handleUnlock);
      document.removeEventListener('touchstart', handleUnlock);
      unlockBound = false;
    }
  });
}

export function initSoundUnlock(): void {
  if (unlockBound || typeof document === 'undefined') return;
  unlockBound = true;
  document.addEventListener('pointerdown', handleUnlock, { passive: true });
  document.addEventListener('keydown', handleUnlock);
  document.addEventListener('touchstart', handleUnlock, { passive: true });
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
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

async function play(kind: SoundKind, force = false): Promise<void> {
  if (!force && !getSoundEnabled()) return;
  const ctx = await ensureUnlocked();
  if (!ctx) return;
  const volume = clampVolume(getSoundVolume());
  const now = ctx.currentTime + 0.01;

  if (kind === 'success') {
    // Two short ascending notes (pleasant/modern).
    tone(ctx, 660, now, 0.11, volume * 0.22, 'sine');
    tone(ctx, 990, now + 0.11, 0.16, volume * 0.2, 'sine');
  } else {
    // Short discreet low error tone.
    tone(ctx, 220, now, 0.16, volume * 0.18, 'triangle', 140);
  }
}

export function playSuccessSound(): void {
  void play('success').catch(() => {});
}

export function playErrorSound(): void {
  void play('error').catch(() => {});
}

export function previewSound(kind: SoundKind): void {
  void play(kind, true).catch(() => {});
}
