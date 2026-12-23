import { Loader2 } from 'lucide-react';
import { Select } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  SERVICE_PRIORITY_LABELS, SERVICE_STATUS_LABELS,
  type ServicePriority, type ServiceStatus,
} from '@/lib/types';

const SELECT_BASE = 'h-7 max-w-full rounded-full border border-transparent px-2 py-1 pr-6 text-xs font-medium transition-[opacity,box-shadow,background-color,color] focus:outline-none focus:ring-2 focus:ring-brand-500/50 disabled:cursor-wait disabled:opacity-70 hover:opacity-85 hover:shadow-sm';

const STATUS_OPTIONS = Object.keys(SERVICE_STATUS_LABELS) as ServiceStatus[];
const PRIORITY_OPTIONS = Object.keys(SERVICE_PRIORITY_LABELS) as ServicePriority[];

const STATUS_STYLES: Record<ServiceStatus, string> = {
  aguardando: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
  em_andamento: 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300',
  pausado: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300',
  concluido: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
  cancelado: 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300',
};

const PRIORITY_STYLES: Record<ServicePriority, string> = {
  urgente: 'bg-red-100 text-red-700 ring-1 ring-inset ring-red-200/80 dark:bg-red-950/45 dark:text-red-300 dark:ring-red-500/25',
  alta: 'bg-orange-100 text-orange-700 ring-1 ring-inset ring-orange-200/80 dark:bg-orange-950/40 dark:text-orange-300 dark:ring-orange-500/25',
  media: 'bg-yellow-100 text-yellow-800 ring-1 ring-inset ring-yellow-200/80 dark:bg-yellow-950/35 dark:text-yellow-300 dark:ring-yellow-500/25',
  baixa: 'bg-green-100 text-green-700 ring-1 ring-inset ring-green-200/80 dark:bg-green-950/35 dark:text-green-300 dark:ring-green-500/25',
};

interface QuickEnumSelectProps<T extends string> {
  value: T;
  options: T[];
  labels: Record<T, string>;
  onChange: (value: T) => void;
  disabled?: boolean;
  saving?: boolean;
  ariaLabel: string;
  className?: string;
}

function QuickEnumSelect<T extends string>({
  value, options, labels, onChange, disabled, saving, ariaLabel, className,
}: QuickEnumSelectProps<T>) {
  return (
    <span
      className="inline-flex max-w-full items-center gap-1.5"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onKeyUp={(e) => e.stopPropagation()}
    >
      <Select
        value={value}
        disabled={disabled || saving}
        aria-label={ariaLabel}
        aria-busy={saving || undefined}
        onChange={(e) => onChange(e.target.value as T)}
        className={cn(SELECT_BASE, className)}
      >
        {options.map((option) => <option key={option} value={option}>{labels[option]}</option>)}
      </Select>
      {saving && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-brand-600 dark:text-brand-300" aria-hidden="true" />}
    </span>
  );
}

export function ServiceStatusSelect({ value, onChange, disabled, saving, ariaLabel = 'Alterar status' }: {
  value: ServiceStatus;
  onChange: (value: ServiceStatus) => void;
  disabled?: boolean;
  saving?: boolean;
  ariaLabel?: string;
}) {
  return (
    <QuickEnumSelect
      value={value}
      options={STATUS_OPTIONS}
      labels={SERVICE_STATUS_LABELS}
      onChange={onChange}
      disabled={disabled}
      saving={saving}
      ariaLabel={ariaLabel}
      className={STATUS_STYLES[value]}
    />
  );
}

export function ServicePrioritySelect({ value, onChange, disabled, saving, ariaLabel = 'Alterar prioridade' }: {
  value: ServicePriority;
  onChange: (value: ServicePriority) => void;
  disabled?: boolean;
  saving?: boolean;
  ariaLabel?: string;
}) {
  return (
    <QuickEnumSelect
      value={value}
      options={PRIORITY_OPTIONS}
      labels={SERVICE_PRIORITY_LABELS}
      onChange={onChange}
      disabled={disabled}
      saving={saving}
      ariaLabel={ariaLabel}
      className={PRIORITY_STYLES[value]}
    />
  );
}
