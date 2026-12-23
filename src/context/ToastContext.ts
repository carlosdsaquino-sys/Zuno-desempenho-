import { createContext, useContext } from 'react';

export type ToastKind = 'success' | 'error' | 'info' | 'warning';
export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

/** Isolated so toast updates don't re-render every useApp() consumer. */
export const ToastContext = createContext<Toast[] | null>(null);

export function useToasts(): Toast[] {
  const toasts = useContext(ToastContext);
  if (!toasts) throw new Error('useToasts must be used within AppProvider');
  return toasts;
}
