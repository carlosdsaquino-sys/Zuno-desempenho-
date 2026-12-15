import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { confirmDialog as confirmDialogFallback, registerConfirmDialog, type ConfirmDialogOptions, type DialogKind } from '@/lib/dialog';

interface DialogContextValue {
  confirm: (options: ConfirmDialogOptions) => Promise<boolean>;
}

const DialogContext = createContext<DialogContextValue | null>(null);

export function useDialog(): DialogContextValue {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    return { confirm: confirmDialogFallback };
  }
  return ctx;
}

type DialogRequest = ConfirmDialogOptions & {
  resolve: (value: boolean) => void;
};

const KIND_META: Record<DialogKind, { icon: typeof Info; tone: 'brand' | 'danger' | 'success' | 'warning' | 'info' }> = {
  confirm: { icon: AlertTriangle, tone: 'warning' },
  warning: { icon: AlertTriangle, tone: 'warning' },
  danger: { icon: Trash2, tone: 'danger' },
  info: { icon: Info, tone: 'info' },
  success: { icon: CheckCircle2, tone: 'success' },
  error: { icon: AlertTriangle, tone: 'danger' },
};

function toneClasses(tone: 'brand' | 'danger' | 'success' | 'warning' | 'info') {
  switch (tone) {
    case 'danger':
      return {
        icon: 'border-red-200 bg-red-50 text-red-600 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-400',
        confirm: 'sigep-btn-danger',
        glow: 'via-red-500/70',
      };
    case 'success':
      return {
        icon: 'border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-400',
        confirm: 'sigep-btn-primary',
        glow: 'via-emerald-500/70',
      };
    case 'warning':
      return {
        icon: 'border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300',
        confirm: 'sigep-btn-primary',
        glow: 'via-amber-500/70',
      };
    case 'info':
    case 'brand':
    default:
      return {
        icon: 'border-brand-200 bg-brand-50 text-brand-600 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-300',
        confirm: 'sigep-btn-primary',
        glow: 'via-brand-500/70',
      };
  }
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<DialogRequest | null>(null);
  const queueRef = useRef<DialogRequest[]>([]);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  const confirm = useCallback((options: ConfirmDialogOptions) => {
    return new Promise<boolean>((resolve) => {
      const req: DialogRequest = { ...options, resolve };
      queueRef.current.push(req);
      setCurrent((prev) => prev ?? (queueRef.current.shift() ?? null));
    });
  }, []);

  useEffect(() => {
    registerConfirmDialog(confirm);
    return () => registerConfirmDialog(null);
  }, [confirm]);

  const close = useCallback((result: boolean) => {
    setCurrent((prev) => {
      if (prev) prev.resolve(result);
      return null;
    });
    // show next queued dialog on next tick
    window.setTimeout(() => {
      setCurrent((prev) => prev ?? (queueRef.current.shift() ?? null));
    }, 0);
  }, []);

  useEffect(() => {
    if (!current) return;
    // Focus the safe action (cancel/continue) by default.
    const t = window.setTimeout(() => cancelBtnRef.current?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [close, current]);

  const value = useMemo(() => ({ confirm }), [confirm]);

  const kind: DialogKind = current?.kind ?? (current?.danger ? 'danger' : 'confirm');
  const meta = KIND_META[kind];
  const tone = toneClasses(meta.tone);
  const Icon = meta.icon;

  return (
    <DialogContext.Provider value={value}>
      {children}
      {current &&
        createPortal(
          <div className="fixed inset-0 z-[80] grid place-items-center p-6" role="dialog" aria-modal="true" aria-label={current.title}>
            <div className="absolute inset-0 bg-black/50 animate-fade-in" onClick={() => close(false)} />
            <div className="relative flex max-h-[calc(100dvh-48px)] w-full max-w-[460px] animate-scale-in flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_20px_50px_-20px_rgba(15,23,42,0.35)] dark:border-brand-500/15 dark:bg-[#0E0E12] dark:shadow-[0_24px_60px_-24px_rgba(0,0,0,0.85)]">
              <div className={cn('pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent to-transparent', tone.glow)} />
              <div className="flex items-start gap-4">
                <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border', tone.icon)}>
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">{current.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{current.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => close(false)}
                  className="sigep-icon-btn -mr-1 -mt-1 shrink-0"
                  aria-label="Fechar"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-6 flex flex-wrap justify-end gap-3">
                <button ref={cancelBtnRef} type="button" onClick={() => close(false)} className="sigep-btn-secondary">
                  {current.cancelLabel ?? 'Cancelar'}
                </button>
                <button
                  type="button"
                  onClick={() => close(true)}
                  className={current.danger || kind === 'danger' ? 'sigep-btn-danger' : tone.confirm}
                >
                  {current.confirmLabel ?? 'Confirmar'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </DialogContext.Provider>
  );
}
