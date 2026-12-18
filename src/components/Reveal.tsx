import { useEffect, useRef, type HTMLAttributes, type ReactNode } from 'react';
import { observeReveal } from '@/lib/scrollReveal';
import { cn } from '@/lib/utils';

type RevealProps = HTMLAttributes<HTMLDivElement> & {
  children?: ReactNode;
  /** Atraso curto, em ms, para escalonar elementos próximos. */
  delay?: number;
};

/** Wrapper leve: opacity + transform controlados por um único IntersectionObserver. */
export function Reveal({ children, className, delay = 0, ...rest }: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.setProperty('--reveal-delay', `${delay}ms`);
    return observeReveal(element);
  }, [delay]);

  return (
    <div ref={ref} data-reveal className={cn('reveal', className)} {...rest}>
      {children}
    </div>
  );
}
