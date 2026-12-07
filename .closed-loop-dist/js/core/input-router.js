/**
 * Shared Input Router (non-blocking reduced-motion & scroll-safe event hub)
 */
export function createInputRouter() {
  const mql = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  return {
    isReducedMotion: () => Boolean(mql && mql.matches),
    destroy() {}
  };
}
