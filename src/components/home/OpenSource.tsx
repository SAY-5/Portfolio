import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { flagshipProjects } from '../../data/projects';
import { totalProjects } from '../../data/stats';
import {
  NUMBERS_URL,
  openSourceFallback,
  parseNumbers,
  site,
  type OpenSourceNumbers,
} from '../../data/site';

const fmt = new Intl.NumberFormat('en-US');
const delay = (n: number) => ({ '--rd': n }) as CSSProperties;

// Reads the figures the GitHub profile publishes daily; keeps the built-in
// ones when that file cannot be read.
function useOpenSourceNumbers(): OpenSourceNumbers {
  const [numbers, setNumbers] = useState(openSourceFallback);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(NUMBERS_URL, { signal: ctrl.signal, referrerPolicy: 'no-referrer' })
      .then((res) => (res.ok ? res.json() : null))
      .then((raw) => {
        const next = parseNumbers(raw);
        // Newer than the built-in figures, and not dated past tomorrow.
        const latest = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
        if (next && next.taken >= openSourceFallback.taken && next.taken <= latest) {
          setNumbers(next);
        }
      })
      .catch(() => {
        // Keep the fallback.
      });
    return () => ctrl.abort();
  }, []);
  return numbers;
}

// Counts up to `value` the first time it scrolls into view.
function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still || typeof IntersectionObserver === 'undefined') {
      el.textContent = fmt.format(value);
      return;
    }
    let raf = 0;
    let done = false;
    const run = () => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / 1500);
        const eased = 1 - Math.pow(1 - t, 4);
        el.textContent = fmt.format(Math.round(value * eased));
        if (t < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || done) return;
        done = true;
        io.disconnect();
        run();
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value]);
  // The animated digits are for the eye; the final figure is what gets read.
  return (
    <span className="metric oss__figure-num">
      <span ref={ref} aria-hidden="true">
        {fmt.format(value)}
      </span>
      <span className="visually-hidden">{fmt.format(value)}</span>
    </span>
  );
}

export default function OpenSource() {
  const numbers = useOpenSourceNumbers();
  return (
    <section className="oss" data-scene="ring" aria-labelledby="oss-title">
      <div className="oss__stage" data-scene-open="">
        <div className="wrap oss__inner">
          <h2 id="oss-title" className="oss__title" data-reveal="">
            Open source
          </h2>
          <p className="oss__figure" data-reveal="" style={delay(1)}>
            <CountUp value={numbers.mergedElsewhere} />
            <span className="oss__caption">
              merged pull requests in
              <br />
              projects outside this account
            </span>
          </p>
          <p className="oss__text" data-reveal="" style={delay(2)}>
            Changes merged into other people&rsquo;s projects across the JavaScript, Python, Go, and
            Rust ecosystems.
          </p>
          <ul className="oss__stats">
            <li data-reveal="" style={delay(3)}>
              <b className="metric">{fmt.format(numbers.publicRepos)}</b>
              <span>public repositories, not counting forks</span>
            </li>
            <li data-reveal="" style={delay(4)}>
              <b className="metric">{totalProjects}</b>
              <span>projects in the catalog</span>
            </li>
            <li data-reveal="" style={delay(5)}>
              <b className="metric">{flagshipProjects.length}</b>
              <span>selected, each with a live demo</span>
            </li>
          </ul>
          <p className="oss__note mono" data-reveal="" style={delay(6)}>
            Figures read from{' '}
            <a className="tlink" href={site.links.github} target="_blank" rel="noreferrer">
              github.com/SAY-5
            </a>{' '}
            on {numbers.taken}.
          </p>
        </div>
      </div>
    </section>
  );
}
