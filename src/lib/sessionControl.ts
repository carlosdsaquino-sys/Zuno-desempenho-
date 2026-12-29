/**
 * Controle global de sessão: expiração diária e detecção de nova versão.
 * A autoridade da sessão continua sendo o Supabase Auth; aqui só há metadados
 * auxiliares (dia local, avisos e sincronização entre abas).
 */

const SESSION_DAY_PREFIX = 'zuno_session_day';
const NOTICE_KEY = 'zuno_session_notice';
export const FORCE_SIGNOUT_STORAGE_KEY = 'zuno_force_signout';
const RELOAD_GUARD_PREFIX = 'zuno_version_reload';
const VERSION_URL = '/version.json';

export const APP_VERSION: string = __APP_VERSION__;
export const APP_DISPLAY_VERSION: string = __ZUNO_DISPLAY_VERSION__;

const FRIENDLY_VERSION_RE = /^\d+(?:\.\d+){0,3}(?:[-+][0-9A-Za-z.-]+)?$/;

/** Nunca exibe UUID/SHA como versão amigável. */
export function isFriendlyVersion(value: string | null | undefined): boolean {
  return !!value && FRIENDLY_VERSION_RE.test(value.trim());
}

/** Prioriza a versão configurada do build; fallback para a última versão publicada. */
export function resolveDisplayVersion(latestPublishedVersion?: string | null): string | null {
  if (isFriendlyVersion(APP_DISPLAY_VERSION)) return APP_DISPLAY_VERSION.trim();
  if (isFriendlyVersion(latestPublishedVersion)) return latestPublishedVersion!.trim();
  return null;
}

/** Resumo curto do identificador técnico do bundle, preservando o valor completo no tooltip. */
export function formatBundleIdentifier(identifier: string): string {
  return identifier.length > 12 ? `${identifier.slice(0, 8)}…` : identifier;
}

export const UPDATE_MESSAGE =
  'Uma nova atualização do Zuno Desempenho está disponível. Para garantir o funcionamento correto, você será desconectado e precisará entrar novamente.';
export const DAILY_LOGOUT_MESSAGE =
  'Sua sessão diária foi encerrada na virada do dia. Entre novamente para continuar.';
export const DAILY_WARNING_MESSAGE =
  'Sua sessão será encerrada em breve devido à virada do dia. Salve suas alterações.';

export interface SessionControlMessage {
  type: 'force-signout';
  message: string;
  reload?: boolean;
}

/** Chave local (YYYY-MM-DD) usando data/hora do navegador. */
export function localDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function sessionDayStorageKey(userId: string): string {
  return `${SESSION_DAY_PREFIX}:${encodeURIComponent(userId)}`;
}

export function readSessionDay(userId: string): string | null {
  try {
    return localStorage.getItem(sessionDayStorageKey(userId));
  } catch {
    return null;
  }
}

export function writeSessionDay(userId: string, day: string = localDateKey()): void {
  try {
    localStorage.setItem(sessionDayStorageKey(userId), day);
  } catch {
    /* storage indisponível */
  }
}

export function clearSessionDay(userId: string): void {
  try {
    localStorage.removeItem(sessionDayStorageKey(userId));
  } catch {
    /* storage indisponível */
  }
}

export function readNotice(): string | null {
  try {
    return localStorage.getItem(NOTICE_KEY);
  } catch {
    return null;
  }
}

export function writeNotice(message: string): void {
  try {
    localStorage.setItem(NOTICE_KEY, message);
  } catch {
    /* storage indisponível */
  }
}

export function clearNotice(): void {
  try {
    localStorage.removeItem(NOTICE_KEY);
  } catch {
    /* storage indisponível */
  }
}

/** Evita recarregar em loop caso a versão publicada continue divergindo. */
export function hasReloadGuard(): boolean {
  try {
    return sessionStorage.getItem(`${RELOAD_GUARD_PREFIX}:${APP_VERSION}`) === '1';
  } catch {
    return false;
  }
}

export function markReloadGuard(): void {
  try {
    sessionStorage.setItem(`${RELOAD_GUARD_PREFIX}:${APP_VERSION}`, '1');
  } catch {
    /* storage indisponível */
  }
}

export function publishForceSignoutLocally(message: SessionControlMessage): void {
  try {
    localStorage.setItem(FORCE_SIGNOUT_STORAGE_KEY, JSON.stringify({ ...message, at: Date.now() }));
  } catch {
    /* storage indisponível */
  }
}

export function parseForceSignout(raw: string | null): SessionControlMessage | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SessionControlMessage> & { at?: number };
    if (parsed.type !== 'force-signout' || typeof parsed.message !== 'string') return null;
    if (typeof parsed.at !== 'number' || Date.now() - parsed.at > 60_000) return null;
    return { type: 'force-signout', message: parsed.message, reload: !!parsed.reload };
  } catch {
    return null;
  }
}

/** Consulta a versão publicada sem cache (query única + headers no-cache). */
export async function fetchPublishedVersion(): Promise<string | null> {
  try {
    const response = await fetch(`${VERSION_URL}?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { version?: unknown };
    return typeof data.version === 'string' ? data.version : null;
  } catch {
    return null;
  }
}
