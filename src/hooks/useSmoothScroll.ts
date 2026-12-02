import { useEffect } from 'react';
import { setSmoothScroll } from '../lib/smoothScroll';

// Eased wheel scrolling for the home page. Loaded on demand, mouse and
// trackpad only: touch keeps the platform's own scrolling.
export function useSmoothScroll(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || !window.matchMedia('(pointer: fine)').matches) return;
    let dead = false;
    let raf = 0;
    let destroy: (() => void) | null = null;
    import('lenis')
      .then(({ default: Lenis }) => {
        if (dead) return;
        const lenis = new Lenis({ lerp: 0.115, smoothWheel: true });
        const loop = (time: number) => {
          lenis.raf(time);
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
        setSmoothScroll(lenis);
        destroy = () => {
          setSmoothScroll(null);
          lenis.destroy();
        };
      })
      .catch(() => {
        // The page scrolls natively without it.
      });
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      destroy?.();
    };
  }, [enabled]);
}
