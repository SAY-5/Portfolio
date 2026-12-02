import { useRef, type CSSProperties } from 'react';
import { useScrollFrame } from '../../hooks/useScrollFrame';
import { sectionProgress } from '../../lib/scrollTimeline';
import { site } from '../../data/site';

const WORDS = site.statement.split(' ');

// The statement brightens word by word as the section scrolls through.
export default function Statement() {
  const ref = useRef<HTMLElement>(null);
  useScrollFrame((y, vh) => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + y;
    const p = sectionProgress(y, vh, { top, height: el.offsetHeight });
    el.style.setProperty('--p', p.toFixed(4));
  });
  return (
    <section className="statement" data-scene="skyline" ref={ref} aria-labelledby="statement-title">
      <div className="statement__stage" data-scene-open="">
        <div className="wrap statement__inner">
          <h2 id="statement-title" className="visually-hidden">
            About
          </h2>
          <p className="statement__text" style={{ '--n': WORDS.length } as CSSProperties}>
            {WORDS.map((word, i) => (
              <span key={i} style={{ '--i': i } as CSSProperties}>
                {word}{' '}
              </span>
            ))}
          </p>
          <dl className="statement__facts">
            {site.facts.map((fact) => (
              <div key={fact.label} className="statement__fact">
                <dt>{fact.label}</dt>
                {fact.lines.map((line) => (
                  <dd key={line}>{line}</dd>
                ))}
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
