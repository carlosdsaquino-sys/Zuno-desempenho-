import { memo, useEffect, useState } from 'react';
import { getCachedAvatarUrl, resolveAvatarUrl } from '@/lib/avatarStorage';
import { cn } from '@/lib/utils';

interface AvatarProps {
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  /** Inicial explícita (ex.: modo demonstração); quando ausente, deriva de name/email. */
  initial?: string;
  variant?: 'gradient' | 'demo' | 'soft';
  className?: string;
  title?: string;
}

const VARIANT_CLASSES: Record<NonNullable<AvatarProps['variant']>, string> = {
  gradient: 'bg-gradient-to-br from-brand-500 to-brand-700 text-white',
  demo: 'bg-gradient-to-br from-amber-500 to-amber-700 text-white',
  soft: 'border border-brand-500/30 bg-brand-500/10 text-brand-700 dark:text-brand-200',
};

/** Exibe a foto assinada do usuário ou as iniciais, mantendo o visual Zuno. */
export const Avatar = memo(function Avatar({
  name,
  email,
  avatarUrl,
  initial,
  variant = 'gradient',
  className,
  title,
}: AvatarProps) {
  const [src, setSrc] = useState<string | null>(() => getCachedAvatarUrl(avatarUrl));

  useEffect(() => {
    let active = true;
    setSrc(getCachedAvatarUrl(avatarUrl));
    if (!avatarUrl) return;
    void resolveAvatarUrl(avatarUrl).then((url) => {
      if (active) setSrc(url);
    });
    return () => { active = false; };
  }, [avatarUrl]);

  const letter = (initial || name?.trim()?.[0] || email?.[0] || 'Z').toUpperCase();

  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden font-semibold',
        VARIANT_CLASSES[variant],
        className
      )}
      title={title}
    >
      {src ? (
        <img src={src} alt={`Foto de ${name || 'usuário'}`} className="h-full w-full object-cover" decoding="async" />
      ) : (
        <span aria-hidden="true">{letter}</span>
      )}
    </div>
  );
});
