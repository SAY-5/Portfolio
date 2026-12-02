import { useEffect, useRef } from 'react';
import { useMediaQuery } from '../hooks/useMediaQuery';

// A ring that trails the pointer and opens up over anything clickable. The
// system cursor stays; this only runs for a mouse or trackpad.
export default function CursorFollower() {
  const ref = useRef<HTMLDivElement>(null);
  const fine = useMediaQuery('(hover: hover) and (pointer: fine)');
  const still = useMediaQuery('(prefers-reduced-motion: reduce)');
  const enabled = fine && !still;

  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    let x = 0;
    let y = 0;
    let tx = 0;
    let ty = 0;
    let raf = 0;
    let seen = false;
    const frame = () => {
      x += (tx - x) * 0.22;
      y += (ty - y) * 0.22;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.3 ? requestAnimationFrame(frame) : 0;
    };
    const onMove = (e: PointerEvent) => {
      tx = e.clientX;
      ty = e.clientY;
      if (!seen) {
        seen = true;
        x = tx;
        y = ty;
        el.dataset.on = 'true';
      }
      const target = e.target instanceof Element ? e.target : null;
      const hot = Boolean(target?.closest('a, button, [role="option"], input, summary, label'));
      el.dataset.hot = hot || document.body.style.cursor === 'pointer' ? 'true' : 'false';
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const onLeave = () => {
      el.dataset.on = 'false';
      seen = false;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      cancelAnimationFrame(raf);
    };
  }, [enabled]);

  if (!enabled) return null;
  return (
    <div className="cursor" ref={ref} aria-hidden="true">
      <span />
    </div>
  );
}
