import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import Arrow from '../Arrow';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useScrollFrame } from '../../hooks/useScrollFrame';
import { sectionProgress, stepIndex } from '../../lib/scrollTimeline';
import { sceneStore } from '../../lib/sceneStore';
import { scrollToY } from '../../lib/smoothScroll';
import { hasDemo } from '../../lib/demoRegistry';
import { getProjectDemoUrl } from '../../lib/projectLinks';
import { flagshipProjects, projects, type Project } from '../../data/projects';
import { showcaseNames } from '../../data/site';
import { showcaseMedia } from '../../data/showcaseMedia';
import { totalProjects } from '../../data/stats';

const ITEMS: Project[] = showcaseNames
  .map((name) => projects.find((p) => p.name === name))
  .filter((p): p is Project => Boolean(p));
const NUMBER = new Map(projects.map((p, i) => [p.name, i + 1]));
const pad3 = (n: number) => String(n).padStart(3, '0');

// The highlight that carries the most figures and still fits the column.
function keyFact(project: Project): string {
  const fits = project.highlights.filter((h) => h.length <= 230);
  const pool = fits.length ? fits : project.highlights;
  const digits = (text: string) => (text.match(/\d/g) ?? []).length;
  return pool.reduce((best, h) => (digits(h) > digits(best) ? h : best), pool[0] ?? '');
}
const FACT = new Map(ITEMS.map((p) => [p.name, keyFact(p)]));
const pad2 = (n: number) => String(n).padStart(2, '0');

type Props = {
  onRunDemo: (name: string) => void;
  // False when the scene is off (reduced motion or no WebGL): nothing pins.
  live: boolean;
};
type Run = Props['onRunDemo'];

function demoHost(project: Project): string | null {
  const url = getProjectDemoUrl(project);
  return url ? url.replace(/^https?:\/\//, '') : null;
}

function Media({ project, active }: { project: Project; active: boolean }) {
  const media = showcaseMedia[project.name];
  if (!media) {
    return (
      <div className={`showcase__shot showcase__shot--text${active ? ' is-active' : ''}`}>
        <p>{project.demoConcept}</p>
      </div>
    );
  }
  return (
    <div className={`showcase__shot${active ? ' is-active' : ''}`}>
      <img
        src={media.poster}
        alt={`${project.title} demo running`}
        width={media.width}
        height={media.height}
        loading="lazy"
        decoding="async"
      />
    </div>
  );
}

function Copy({ project, onRunDemo }: { project: Project; onRunDemo: Run }) {
  return (
    <>
      <p className="showcase__idx mono num">{pad3(NUMBER.get(project.name) ?? 0)}</p>
      <h3 className="showcase__title">{project.title}</h3>
      <p className="showcase__tagline">{project.tagline}</p>
      <p className="showcase__meta">
        <span>{project.language}</span>
        <span>{project.category}</span>
      </p>
      <p className="showcase__fact">{FACT.get(project.name)}</p>
      <div className="showcase__actions">
        <Link to={`/p/${project.name}`} className="btn btn--solid" viewTransition>
          Open project <Arrow className="btn__arrow" />
        </Link>
        {hasDemo(project.name) && (
          <button type="button" className="btn btn--ghost" onClick={() => onRunDemo(project.name)}>
            Run the demo
          </button>
        )}
      </div>
    </>
  );
}

function Frame({
  project,
  onRunDemo,
  children,
}: {
  project: Project;
  onRunDemo: Run;
  children: ReactNode;
}) {
  const host = demoHost(project);
  const runnable = hasDemo(project.name);
  return (
    <figure className="showcase__frame" data-solid="">
      <figcaption className="showcase__bar">
        <span className="showcase__dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="showcase__url mono">{host ?? `${project.name}, local demo`}</span>
      </figcaption>
      <div className="showcase__screen">
        {children}
        {runnable && (
          <button
            type="button"
            className="showcase__run"
            aria-label={`Run the ${project.title} demo`}
            onClick={() => onRunDemo(project.name)}
          >
            <span>Run the demo</span>
          </button>
        )}
      </div>
    </figure>
  );
}

// Wide screens: the stage pins and the scroll steps through the projects.
function Pinned({ onRunDemo }: { onRunDemo: Run }) {
  const ref = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);

  useScrollFrame((y, vh) => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + y;
    const p = sectionProgress(y, vh, { top, height: el.offsetHeight });
    const next = stepIndex(p, ITEMS.length);
    setActive((prev) => (prev === next ? prev : next));
  });

  useEffect(() => {
    sceneStore.activeName = ITEMS[active]?.name ?? null;
    return () => {
      sceneStore.activeName = null;
    };
  }, [active]);

  const goTo = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const span = el.offsetHeight - window.innerHeight;
    scrollToY(top + ((i + 0.5) / ITEMS.length) * span);
  };

  const project = ITEMS[active];
  return (
    <section
      className="showcase showcase--pinned"
      data-scene="towers"
      ref={ref}
      aria-labelledby="showcase-title"
      style={{ '--steps': ITEMS.length } as CSSProperties}
    >
      <div className="showcase__stage" data-scene-open="">
        <div className="wrap showcase__grid">
          <header className="showcase__head">
            <h2 id="showcase-title" className="showcase__heading">
              Selected work
            </h2>
            <p className="showcase__count mono num" aria-hidden="true">
              <b>{pad2(active + 1)}</b> / {pad2(ITEMS.length)}
            </p>
          </header>

          <div className="showcase__copy" key={project.name}>
            <Copy project={project} onRunDemo={onRunDemo} />
          </div>

          {/* One project is on screen at a time. This list keeps all of them in
              reach of a screen reader; keyboard users step with the rail below. */}
          <ul className="visually-hidden">
            {ITEMS.map((p) => (
              <li key={p.name}>
                <Link to={`/p/${p.name}`} viewTransition tabIndex={-1}>
                  {p.title}: {p.tagline}
                </Link>
              </li>
            ))}
          </ul>

          <Frame project={project} onRunDemo={onRunDemo}>
            {ITEMS.map((p, i) => (
              <Media key={p.name} project={p} active={i === active} />
            ))}
          </Frame>

          <div className="showcase__foot">
            <ol className="showcase__rail">
              {ITEMS.map((p, i) => (
                <li key={p.name}>
                  <button
                    type="button"
                    className={`showcase__tick${i === active ? ' is-active' : ''}`}
                    aria-label={`Show ${p.title}`}
                    aria-current={i === active ? 'true' : undefined}
                    onClick={() => goTo(i)}
                  >
                    <span className="mono num">{pad2(i + 1)}</span>
                  </button>
                </li>
              ))}
            </ol>
            <Link to="/work" className="tlink showcase__all" viewTransition>
              {flagshipProjects.length} selected, {totalProjects} in the index
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

// Narrow screens: one project after another, no pinning.
function Stacked({ onRunDemo }: { onRunDemo: Run }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const cards = Array.from(el.querySelectorAll<HTMLElement>('[data-project]'));
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting)
            sceneStore.activeName = (entry.target as HTMLElement).dataset.project ?? null;
        }
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    cards.forEach((card) => io.observe(card));
    return () => {
      io.disconnect();
      sceneStore.activeName = null;
    };
  }, []);

  return (
    <section
      className="showcase showcase--stacked"
      data-scene="towers"
      ref={ref}
      aria-labelledby="showcase-title"
    >
      <div className="wrap">
        <header className="showcase__head">
          <h2 id="showcase-title" className="showcase__heading">
            Selected work
          </h2>
        </header>
        <ol className="showcase__cards">
          {ITEMS.map((p) => (
            <li key={p.name} className="showcase__card" data-project={p.name}>
              <Frame project={p} onRunDemo={onRunDemo}>
                <Media project={p} active />
              </Frame>
              <div className="showcase__copy">
                <Copy project={p} onRunDemo={onRunDemo} />
              </div>
            </li>
          ))}
        </ol>
        <Link to="/work" className="btn btn--ghost showcase__all" viewTransition>
          {flagshipProjects.length} selected, {totalProjects} in the index
        </Link>
      </div>
    </section>
  );
}

export default function Showcase({ onRunDemo, live }: Props) {
  const wide = useMediaQuery('(min-width: 960px) and (min-height: 620px)');
  return wide && live ? <Pinned onRunDemo={onRunDemo} /> : <Stacked onRunDemo={onRunDemo} />;
}
