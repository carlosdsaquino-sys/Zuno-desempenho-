export type DialogKind = 'confirm' | 'warning' | 'danger' | 'info' | 'success' | 'error';

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  kind?: DialogKind;
  /** When true, confirm action is styled as destructive. */
  danger?: boolean;
}

export type ConfirmDialogHandler = (options: ConfirmDialogOptions) => Promise<boolean>;

let handler: ConfirmDialogHandler | null = null;

export function registerConfirmDialog(next: ConfirmDialogHandler | null) {
  handler = next;
}

export function confirmDialog(options: ConfirmDialogOptions): Promise<boolean> {
  if (handler) return handler(options);
  // Fallback (should not happen inside mounted app): non-blocking safe default.
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    return Promise.resolve(window.confirm(options.message));
  }
  return Promise.resolve(false);
}
