import { useEffect, useRef } from 'react';

// Calls `cb` once per animation frame in which the scroll position, viewport
// height or page height changed. For scrubbing DOM styles without re-rendering.
export function useScrollFrame(cb: (scrollY: number, viewport: number) => void): void {
  const latest = useRef(cb);
  useEffect(() => {
    latest.current = cb;
  });
  useEffect(() => {
    let raf = 0;
    let lastY = -1;
    let lastH = -1;
    let lastDoc = -1;
    const tick = () => {
      const y = window.scrollY;
      const h = window.innerHeight;
      const doc = document.documentElement.scrollHeight;
      if (y !== lastY || h !== lastH || doc !== lastDoc) {
        lastY = y;
        lastH = h;
        lastDoc = doc;
        latest.current(y, h);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
}
