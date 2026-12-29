import { useEffect } from 'react';
import { playErrorSound } from '@/lib/sound';

/**
 * Toca o som de erro quando um estado de validação/falha é confirmado na interface.
 * Aceita uma mensagem (string) ou um mapa de campos (Record<string, string | undefined>).
 * O dedupe em sound.ts evita duplicar o som caso um toast de erro seja emitido no mesmo fluxo.
 */
export function useErrorSound(errorState: unknown): void {
  useEffect(() => {
    const hasError = typeof errorState === 'string'
      ? errorState.trim().length > 0
      : !!errorState
        && typeof errorState === 'object'
        && Object.values(errorState as Record<string, unknown>).some(Boolean);
    if (hasError) playErrorSound();
  }, [errorState]);
}
