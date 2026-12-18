/**
 * Scroll Reveal centralizado: um único IntersectionObserver para toda a app.
 * Cada elemento é revelado uma vez e deixado de ser observado em seguida.
 */

const VISIBLE_CLASS = 'is-visible';

let observer: IntersectionObserver | null = null;
const observedElements = new Set<HTMLElement>();

function releaseIfIdle(io: IntersectionObserver): void {
  if (observedElements.size === 0 && observer === io) {
    io.disconnect();
    observer = null;
  }
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getObserver(): IntersectionObserver | null {
  if (typeof IntersectionObserver === 'undefined') return null;
  if (observer) return observer;

  observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const element = entry.target as HTMLElement;
      element.classList.add(VISIBLE_CLASS);
      observer?.unobserve(element);
      observedElements.delete(element);
    }
    if (observer) releaseIfIdle(observer);
  }, {
    threshold: 0.08,
    rootMargin: '0px 0px -6% 0px',
  });

  return observer;
}

/** Registra um elemento. Retorna uma função de limpeza para desconectá-lo. */
export function observeReveal(element: HTMLElement): () => void {
  if (prefersReducedMotion()) {
    element.classList.add(VISIBLE_CLASS);
    return () => {};
  }

  const io = getObserver();
  if (!io) {
    element.classList.add(VISIBLE_CLASS);
    return () => {};
  }

  io.observe(element);
  observedElements.add(element);

  return () => {
    observedElements.delete(element);
    io.unobserve(element);
    releaseIfIdle(io);
  };
}
