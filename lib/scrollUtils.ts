'use client';

let lastScrollToTopAt = 0;

/**
 * Smoothly scrolls the main viewport and any active main scroll container
 * back to the top (y = 0). Deduplicates rapid back-to-back calls (e.g. when
 * both a button's onDoubleClick and a container handler fire).
 */
export function scrollMainViewToTop(container?: HTMLElement | null): void {
  if (typeof window === 'undefined') return;

  const now = Date.now();
  if (now - lastScrollToTopAt < 100) {
    return;
  }
  lastScrollToTopAt = now;

  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (typeof document !== 'undefined') {
    if (document.documentElement && document.documentElement.scrollTop > 0) {
      document.documentElement.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (document.body && document.body.scrollTop > 0) {
      document.body.scrollTo({ top: 0, behavior: 'smooth' });
    }
    const mainEl = document.querySelector('main');
    if (mainEl && mainEl.scrollTop > 0) {
      mainEl.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  if (container && container.scrollTop > 0) {
    container.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
