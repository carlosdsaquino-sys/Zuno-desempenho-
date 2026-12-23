import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useApp } from '@/context/AppContext';
import { confirmDialog } from '@/lib/dialog';

export const FORM_DRAFT_VERSION = 1;
export const FORM_DRAFT_PREFIX = 'sigep_form_draft_v1';

export type FormDraftStatus = 'idle' | 'saving' | 'saved' | 'error' | 'restored';

interface StoredFormDraft<T> {
  version: number;
  userId: string;
  key: string;
  value: T;
  savedAt: string;
}

const SENSITIVE_KEY = /(password|passwd|senha|token|secret|credential|authorization|apikey|api_key|service_role|supabase_key|confirm)/i;

function clone<T>(value: T): T {
  try { return JSON.parse(JSON.stringify(value)) as T; } catch { return value; }
}

function sanitize(value: unknown, key = ''): unknown {
  if (SENSITIVE_KEY.test(key)) return undefined;
  if (Array.isArray(value)) return value.map((item) => sanitize(item));
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [childKey, childValue] of Object.entries(value as Record<string, unknown>)) {
      const sanitized = sanitize(childValue, childKey);
      if (sanitized !== undefined) output[childKey] = sanitized;
    }
    return output;
  }
  return value;
}

function serialized(value: unknown): string {
  try { return JSON.stringify(sanitize(value)) ?? ''; } catch { return ''; }
}

export function formDraftStorageKey(userId: string, key: string): string {
  return `${FORM_DRAFT_PREFIX}:${encodeURIComponent(userId)}:${encodeURIComponent(key)}`;
}

export function readFormDraft<T>(userId: string, key: string): T | null {
  if (!userId || typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(formDraftStorageKey(userId, key));
    if (!raw) return null;
    const stored = JSON.parse(raw) as StoredFormDraft<T>;
    if (stored.version !== FORM_DRAFT_VERSION || stored.userId !== userId || stored.key !== key || stored.value === undefined) return null;
    return clone(stored.value);
  } catch { return null; }
}

export function writeFormDraft<T>(userId: string, key: string, value: T): boolean {
  if (!userId || typeof sessionStorage === 'undefined') return false;
  try {
    const stored: StoredFormDraft<unknown> = { version: FORM_DRAFT_VERSION, userId, key, value: sanitize(value), savedAt: new Date().toISOString() };
    sessionStorage.setItem(formDraftStorageKey(userId, key), JSON.stringify(stored));
    return true;
  } catch { return false; }
}

export function removeFormDraft(userId: string, key: string): void {
  if (!userId || typeof sessionStorage === 'undefined') return;
  try { sessionStorage.removeItem(formDraftStorageKey(userId, key)); } catch { /* storage unavailable */ }
}

export function clearFormDraftsForUser(userId: string): void {
  if (!userId || typeof sessionStorage === 'undefined') return;
  try {
    const prefix = `${FORM_DRAFT_PREFIX}:${encodeURIComponent(userId)}:`;
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(prefix)) keys.push(key);
    }
    for (const key of keys) sessionStorage.removeItem(key);
  } catch { /* storage unavailable */ }
}

export function hasFormDraft(userId: string, key: string): boolean { return readFormDraft(userId, key) !== null; }

export interface FormDraftController<T> {
  clearDraft: () => void;
  discardDraft: (resetValue?: T) => void;
  setBaseline: (value: T) => void;
  status: FormDraftStatus;
  recovered: boolean;
  isDirty: boolean;
}

/**
 * Reusable sessionStorage draft for any serializable controlled form state.
 * Keys are scoped by authenticated user + module + record + form.
 * No password/token/credential keys are persisted.
 */
export function useFormDraft<T>(
  key: string,
  initialValue: T,
  options: { enabled?: boolean } = {},
): [T, Dispatch<SetStateAction<T>>, FormDraftController<T>] {
  const { session } = useApp();
  const userId = session?.user.id ?? '';
  const enabled = options.enabled ?? true;
  const storageKey = key;
  const restored = userId && enabled ? readFormDraft<T>(userId, storageKey) : null;
  const [value, setState] = useState<T>(() => restored ?? clone(initialValue));
  const [status, setStatus] = useState<FormDraftStatus>(restored ? 'restored' : 'idle');
  const [recovered, setRecovered] = useState(!!restored);
  const valueRef = useRef(value);
  const baselineRef = useRef<T>(clone(initialValue));
  const initialValueRef = useRef<T>(clone(initialValue));
  const lastSerializedRef = useRef(serialized(restored ?? initialValue));
  const timerRef = useRef<number | null>(null);
  const previousScopeRef = useRef(`${userId}:${storageKey}`);
  const skipNextPersistRef = useRef(false);

  valueRef.current = value;

  const cancelPending = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  // On user/module/record changes, restore only a matching versioned draft.
  useEffect(() => {
    const scope = `${userId}:${storageKey}`;
    if (previousScopeRef.current === scope) return;
    previousScopeRef.current = scope;
    cancelPending();
    const matching = userId && enabled ? readFormDraft<T>(userId, storageKey) : null;
    if (matching !== null) {
      skipNextPersistRef.current = true;
      setState(matching);
      setStatus('restored');
      setRecovered(true);
      lastSerializedRef.current = serialized(matching);
    }
    // Values are initialized/reset by the calling form; never replace them with empties here.
  }, [cancelPending, enabled, storageKey, userId]);

  const serializedValue = useMemo(() => serialized(value), [value]);

  // Debounced automatic persistence. No database submission occurs here.
  useEffect(() => {
    if (!userId || !enabled) return;
    if (skipNextPersistRef.current) { skipNextPersistRef.current = false; return; }

    const nextSerialized = serializedValue;
    if (nextSerialized === lastSerializedRef.current) return;
    setStatus('saving');
    cancelPending();
    timerRef.current = window.setTimeout(() => {
      const saved = writeFormDraft(userId, storageKey, valueRef.current);
      lastSerializedRef.current = serialized(valueRef.current);
      setStatus(saved ? 'saved' : 'error');
      timerRef.current = null;
    }, 350);
    return undefined;
  }, [cancelPending, enabled, serializedValue, storageKey, userId, value]);

  useEffect(() => cancelPending, [cancelPending]);

  const setValue = useCallback<Dispatch<SetStateAction<T>>>((action) => {
    setState((previous) => typeof action === 'function' ? (action as (prev: T) => T)(previous) : action);
  }, []);

  const clearDraft = useCallback(() => {
    cancelPending();
    if (userId) removeFormDraft(userId, storageKey);
    skipNextPersistRef.current = true;
    lastSerializedRef.current = serialized(valueRef.current);
    setStatus('idle');
  }, [cancelPending, storageKey, userId]);

  const discardDraft = useCallback((resetValue?: T) => {
    cancelPending();
    if (userId) removeFormDraft(userId, storageKey);
    const next = resetValue === undefined ? clone(initialValueRef.current) : resetValue;
    skipNextPersistRef.current = true;
    lastSerializedRef.current = serialized(next);
    baselineRef.current = clone(next);
    setState(next);
    setStatus('idle');
  }, [cancelPending, storageKey, userId]);

  const setBaseline = useCallback((nextBaseline: T) => { baselineRef.current = clone(nextBaseline); }, []);

  const dirty = serializedValue !== serialized(baselineRef.current);
  const controller = useMemo<FormDraftController<T>>(() => ({
    clearDraft,
    discardDraft,
    setBaseline,
    status,
    recovered,
    isDirty: dirty,
  }), [clearDraft, discardDraft, dirty, recovered, setBaseline, status]);

  return [value, setValue, controller];
}


export async function confirmDiscardChanges(isDirty: boolean): Promise<boolean> {
  if (!isDirty) return true;
  return confirmDialog({
    title: 'Descartar alterações?',
    message:
      'Você possui alterações não salvas neste formulário. Se sair agora, poderá perder as informações preenchidas.',
    confirmLabel: 'Descartar alterações',
    cancelLabel: 'Continuar editando',
    kind: 'warning',
    danger: true,
  });
}
