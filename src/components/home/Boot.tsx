import { useEffect, useRef, useState } from 'react';

type Props = {
  total: number;
  // True once the scene has drawn its first frame.
  ready: boolean;
  // Called as the overlay starts to lift.
  onDone: () => void;
};

const COUNT_MS = 1100;
const MAX_WAIT_MS = 3200;

// First-visit overlay: counts the blocks in while the scene loads.
export default function Boot({ total, ready, onDone }: Props) {
  const [phase, setPhase] = useState<'count' | 'out' | 'gone'>('count');
  const num = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const isReady = useRef(ready);

  useEffect(() => {
    isReady.current = ready;
  });

  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / COUNT_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      if (num.current) num.current.textContent = String(Math.round(total * eased)).padStart(3, '0');
      if (bar.current) bar.current.style.transform = `scaleX(${eased.toFixed(3)})`;
      if (t >= 1 && (isReady.current || elapsed > MAX_WAIT_MS)) {
        setPhase('out');
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [total]);

  useEffect(() => {
    if (phase !== 'out') return;
    onDone();
    const id = window.setTimeout(() => setPhase('gone'), 950);
    return () => window.clearTimeout(id);
  }, [phase, onDone]);

  if (phase === 'gone') return null;
  return (
    <div
      className={`boot${phase === 'out' ? ' boot--out' : ''}`}
      role="status"
      aria-label="Loading the scene"
    >
      <p className="boot__count" aria-hidden="true">
        <span className="metric boot__num" ref={num}>
          000
        </span>
        <span className="boot__label">
          blocks,
          <br />
          one per project
        </span>
      </p>
      <span className="boot__bar" aria-hidden="true">
        <span ref={bar} />
      </span>
    </div>
  );
}
