import { CheckCircle2, Loader2, Save, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { FormDraftStatus } from '@/lib/useFormDraft';

const LABELS: Partial<Record<FormDraftStatus, string>> = {
  saving: 'Salvando...',
  saved: 'Rascunho salvo.',
  error: 'Erro ao salvar rascunho.',
  restored: 'Rascunho recuperado.',
};

export function FormDraftStatus({ status, className }: { status: FormDraftStatus; className?: string }) {
  const label = LABELS[status];
  if (!label) return null;
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 animate-fade-in', status === 'error' && 'text-red-600 dark:text-red-400', className)} role="status" aria-live="polite">
      {status === 'saving' ? <Loader2 className="h-3 w-3 animate-spin" /> : status === 'error' ? <XCircle className="h-3 w-3" /> : status === 'restored' ? <Save className="h-3 w-3 text-brand-600 dark:text-brand-300" /> : <CheckCircle2 className="h-3 w-3 text-brand-600 dark:text-brand-300" />}
      {label}
    </span>
  );
}
