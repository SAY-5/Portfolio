import type Lenis from 'lenis';

// The active smooth-scroll instance, if the home page started one.
let instance: Lenis | null = null;
// How many dialogs currently hold the page still.
let locks = 0;
const listeners = new Set<() => void>();

export function setSmoothScroll(next: Lenis | null): void {
  instance = next;
  if (next && locks > 0) next.stop();
}

export function scrollToY(y: number): void {
  if (instance) instance.scrollTo(y, { duration: 1.1 });
  else window.scrollTo({ top: y, behavior: 'smooth' });
}

// Freeze page scrolling while a dialog is open. Calls are counted, so one
// dialog closing does not release the page under another.
export function lockScroll(locked: boolean): void {
  const before = locks > 0;
  locks = Math.max(0, locks + (locked ? 1 : -1));
  const now = locks > 0;
  if (now) instance?.stop();
  else instance?.start();
  document.documentElement.classList.toggle('scroll-locked', now);
  if (before !== now) listeners.forEach((notify) => notify());
}

export function isScrollLocked(): boolean {
  return locks > 0;
}

export function subscribeScrollLock(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}
