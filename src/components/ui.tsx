import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useApp } from '@/context/AppContext';
import { useToasts } from '@/context/ToastContext';
import { Reveal } from './Reveal';

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-4', className)}>
      <Reveal className="min-w-0">
        {eyebrow && <p className="sigep-eyebrow mb-1.5">{eyebrow}</p>}
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-[28px]">{title}</h1>
        {description && (
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-500 dark:text-slate-400">{description}</p>
        )}
      </Reveal>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const OVERLAY_CLASS = 'absolute inset-0 bg-black/50 animate-fade-in';
const DIALOG_PANEL_CLASS =
  'relative flex w-full flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_20px_50px_-20px_rgba(15,23,42,0.35)] dark:border-brand-500/15 dark:bg-[#0E0E12] dark:shadow-[0_24px_60px_-24px_rgba(0,0,0,0.85)]';

const MODAL_SIZES = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-3xl',
} as const;

type ModalSize = keyof typeof MODAL_SIZES;

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  wide,
  size,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  size?: ModalSize;
}) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;
  const resolvedSize = size ?? (wide ? 'lg' : 'md');
  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-center p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className={OVERLAY_CLASS} onClick={onClose} />
      <div
        className={cn(
          DIALOG_PANEL_CLASS,
          'max-h-[calc(100dvh-48px)] animate-scale-in',
          MODAL_SIZES[resolvedSize]
        )}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-500/70 to-transparent" />
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/80 bg-slate-50/50 px-5 py-4 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <div className="min-w-0">
            <h2 className="truncate text-[17px] font-semibold tracking-tight text-slate-900 dark:text-white">{title}</h2>
            {subtitle && <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="sigep-icon-btn -mr-1 -mt-0.5 shrink-0"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="sigep-scrollbar min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200/80 bg-slate-50/40 px-5 py-4 dark:border-white/[0.07] dark:bg-white/[0.015] sm:px-6">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

type DialogTone = 'confirm' | 'warning' | 'danger' | 'info' | 'success' | 'error';

const DIALOG_TONE_META: Record<DialogTone, { icon: typeof Info; iconCls: string; confirmCls: string; glow: string }> = {
  confirm: {
    icon: AlertTriangle,
    iconCls: 'border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300',
    confirmCls: 'sigep-btn-primary',
    glow: 'via-amber-500/70',
  },
  warning: {
    icon: AlertTriangle,
    iconCls: 'border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300',
    confirmCls: 'sigep-btn-primary',
    glow: 'via-amber-500/70',
  },
  danger: {
    icon: AlertTriangle,
    iconCls: 'border-red-200 bg-red-50 text-red-600 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-400',
    confirmCls: 'sigep-btn-danger',
    glow: 'via-red-500/70',
  },
  info: {
    icon: Info,
    iconCls: 'border-brand-200 bg-brand-50 text-brand-600 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-300',
    confirmCls: 'sigep-btn-primary',
    glow: 'via-brand-500/70',
  },
  success: {
    icon: CheckCircle2,
    iconCls: 'border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-400',
    confirmCls: 'sigep-btn-primary',
    glow: 'via-emerald-500/70',
  },
  error: {
    icon: AlertTriangle,
    iconCls: 'border-red-200 bg-red-50 text-red-600 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-400',
    confirmCls: 'sigep-btn-danger',
    glow: 'via-red-500/70',
  },
};

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  danger,
  kind,
  busy,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  kind?: DialogTone;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => cancelRef.current?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onCancel, busy]);

  if (!open) return null;
  const tone = DIALOG_TONE_META[kind ?? (danger ? 'danger' : 'confirm')];
  const Icon = tone.icon;
  return createPortal(
    <div className="fixed inset-0 z-[60] grid place-items-center p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className={OVERLAY_CLASS} onClick={busy ? undefined : onCancel} />
      <div className={cn(DIALOG_PANEL_CLASS, 'max-h-[calc(100dvh-48px)] max-w-[460px] animate-scale-in p-6')}>
        <div className={cn('pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent to-transparent', tone.glow)} />
        <div className="flex items-start gap-4">
          <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border', tone.iconCls)}>
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{message}</p>
          </div>
          <button type="button" onClick={busy ? undefined : onCancel} className="sigep-icon-btn -mr-1 -mt-1 shrink-0" aria-label="Fechar" disabled={busy}>
            <X className="h-5 w-5" />
          </button>
        </div>
        {children && <div className="mt-4">{children}</div>}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button ref={cancelRef} type="button" onClick={onCancel} className="sigep-btn-secondary" disabled={busy}>
            {cancelLabel}
          </button>
          <button type="button" onClick={onConfirm} className={danger ? 'sigep-btn-danger' : tone.confirmCls} disabled={busy}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function Toaster() {
  const { dismiss } = useApp();
  const toasts = useToasts();
  return (
    <div className="fixed bottom-4 right-4 z-[70] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            'flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm shadow-xl animate-slide-in',
            'bg-white/95 text-slate-800 dark:bg-[#101014]/95 dark:text-slate-100',
            t.kind === 'success' && 'border-emerald-200/80 dark:border-emerald-500/25',
            t.kind === 'error' && 'border-red-200/80 dark:border-red-500/25',
            t.kind === 'warning' && 'border-amber-200/80 dark:border-amber-500/25',
            t.kind === 'info' && 'border-brand-200/80 dark:border-brand-500/25'
          )}
        >
          <span
            className={cn(
              'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border',
              t.kind === 'success' && 'border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-400',
              t.kind === 'error' && 'border-red-200 bg-red-50 text-red-600 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-400',
              t.kind === 'warning' && 'border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300',
              t.kind === 'info' && 'border-brand-200 bg-brand-50 text-brand-600 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-300'
            )}
          >
            {t.kind === 'success' && <CheckCircle2 className="h-4 w-4" />}
            {t.kind === 'error' && <AlertTriangle className="h-4 w-4" />}
            {t.kind === 'warning' && <AlertTriangle className="h-4 w-4" />}
            {t.kind === 'info' && <Info className="h-4 w-4" />}
          </span>
          <span className="flex-1 pt-1 leading-snug">{t.message}</span>
          <button onClick={() => dismiss(t.id)} className="sigep-icon-btn -mr-1 shrink-0" aria-label="Fechar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, description }: { icon: ReactNode; title: string; description?: string }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="relative mb-5">
        <div className="absolute inset-0 rounded-2xl bg-brand-500/20 blur-xl" aria-hidden="true" />
        <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-brand-200 bg-brand-50 text-brand-600 shadow-sm dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-300">
          {icon}
        </div>
      </div>
      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500 dark:text-slate-400">{description}</p>}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16">
      <div className="relative h-9 w-9">
        <div className="absolute inset-0 rounded-full border-2 border-brand-200/70 dark:border-brand-500/20" />
        <div className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-brand-500 dark:border-t-brand-400" />
      </div>
      {label && <p className="text-sm text-slate-500 dark:text-slate-400">{label}</p>}
    </div>
  );
}

export function Field({
  label,
  error,
  required,
  children,
}: {
  label: string;
  error?: string | null;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </span>
      <div className="mt-1.5">{children}</div>
      {error && <span className="mt-1 block animate-fade-in text-xs text-red-600 dark:text-red-400">{error}</span>}
    </label>
  );
}

const inputBase =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 transition focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:shadow-none dark:placeholder:text-slate-500 dark:focus:border-brand-400/60 dark:focus:ring-brand-500/25';

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(inputBase, props.className)} />;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className={cn(inputBase, props.className)} />;
}

export { Select } from './Select';

export function Badge({
  color,
  children,
}: {
  color: 'gray' | 'blue' | 'green' | 'amber' | 'orange' | 'yellow' | 'red' | 'teal' | 'violet';
  children: ReactNode;
}) {
  const colors: Record<string, string> = {
    gray: 'border-slate-200/90 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-300',
    blue: 'border-sky-200/80 bg-sky-50 text-sky-700 dark:border-sky-500/20 dark:bg-sky-500/10 dark:text-sky-300',
    green: 'border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300',
    amber: 'border-amber-200/80 bg-amber-50 text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300',
    orange: 'border-orange-200/80 bg-orange-50 text-orange-700 dark:border-orange-500/20 dark:bg-orange-500/10 dark:text-orange-300',
    yellow: 'border-yellow-200/80 bg-yellow-50 text-yellow-800 dark:border-yellow-500/20 dark:bg-yellow-500/10 dark:text-yellow-300',
    red: 'border-red-200/80 bg-red-50 text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300',
    teal: 'border-brand-200/80 bg-brand-50 text-brand-700 dark:border-brand-500/25 dark:bg-brand-500/15 dark:text-brand-200',
    violet: 'border-brand-200/80 bg-brand-50 text-brand-700 dark:border-brand-500/25 dark:bg-brand-500/15 dark:text-brand-200',
  };
  return (
    <span className={cn('inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium leading-5', colors[color])}>
      {children}
    </span>
  );
}

export function SortHeader({
  label,
  field,
  sort,
  onSort,
}: {
  label: string;
  field: string;
  sort: { field: string; dir: 'asc' | 'desc' } | null;
  onSort: (field: string) => void;
}) {
  const active = sort?.field === field;
  return (
    <th className="px-4 py-3 text-left">
      <button
        onClick={() => onSort(field)}
        className={cn(
          'inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide transition-colors',
          active
            ? 'text-brand-700 dark:text-brand-300'
            : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
        )}
      >
        {label}
        <span className="text-[10px]">{active ? (sort?.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
      </button>
    </th>
  );
}

export function usePagination<T>(items: T[], perPage = 12) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / perPage));
  const clamped = Math.min(page, pages);
  const slice = items.slice((clamped - 1) * perPage, clamped * perPage);
  const ref = useRef(items.length);
  if (ref.current !== items.length) {
    ref.current = items.length;
  }
  return { slice, page: clamped, pages, setPage };
}
