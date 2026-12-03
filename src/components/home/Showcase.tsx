import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useViewTransitionState } from 'react-router-dom';
import Arrow from '../Arrow';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useScrollFrame } from '../../hooks/useScrollFrame';
import { sectionProgress, stepIndex } from '../../lib/scrollTimeline';
import { sceneStore } from '../../lib/sceneStore';
import { scrollToY } from '../../lib/smoothScroll';
import { play } from '../../lib/sound';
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

// `shown`: this project's picture is the visible one. `playing`: its loop of
// the demo running is mounted, which also restarts it from the first frame.
function Media({
  project,
  shown,
  playing,
}: {
  project: Project;
  shown: boolean;
  playing: boolean;
}) {
  const media = showcaseMedia[project.name];
  if (!media) {
    return (
      <div className={`showcase__shot showcase__shot--text${shown ? ' is-active' : ''}`}>
        <p>{project.demoConcept}</p>
      </div>
    );
  }
  return (
    <div className={`showcase__shot${shown ? ' is-active' : ''}${media.live ? ' has-live' : ''}`}>
      <img
        className="showcase__still"
        src={media.poster}
        alt={`${project.title} demo running`}
        width={media.width}
        height={media.height}
        loading="lazy"
        decoding="async"
      />
      {playing && media.live && (
        <img
          className="showcase__live"
          src={media.live}
          alt=""
          aria-hidden="true"
          width={media.liveWidth}
          height={media.liveHeight}
          loading="lazy"
          decoding="async"
        />
      )}
    </div>
  );
}

function Copy({ project, onRunDemo }: { project: Project; onRunDemo: Run }) {
  // The title travels to the project page's heading when this link opens it.
  // Coming back it does not: the showcase may be far down the page by then.
  const [opened, setOpened] = useState(false);
  const travelling = useViewTransitionState(`/p/${project.name}`) && opened;
  return (
    <>
      <p className="showcase__idx mono num">{pad3(NUMBER.get(project.name) ?? 0)}</p>
      <h3
        className="showcase__title"
        style={travelling ? { viewTransitionName: 'project-title' } : undefined}
      >
        {project.title}
      </h3>
      <p className="showcase__tagline">{project.tagline}</p>
      <p className="showcase__meta">
        <span>{project.language}</span>
        <span>{project.category}</span>
      </p>
      <p className="showcase__fact">{FACT.get(project.name)}</p>
      <div className="showcase__actions">
        <Link
          to={`/p/${project.name}`}
          className="btn btn--solid"
          viewTransition
          onClick={() => setOpened(true)}
        >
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

// `loops`: set when the frame's loops can play, with the switch that stops them.
function Frame({
  project,
  onRunDemo,
  loops,
  children,
}: {
  project: Project;
  onRunDemo: Run;
  loops?: { playing: boolean; toggle: () => void };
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
        {loops && (
          <button
            type="button"
            className="showcase__pause"
            aria-label={loops.playing ? 'Pause the demo previews' : 'Play the demo previews'}
            onClick={loops.toggle}
          >
            {loops.playing ? 'Pause' : 'Play'}
          </button>
        )}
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
  // The previews loop on their own, so the visitor can stop them.
  const [playing, setPlaying] = useState(true);
  const loops = { playing, toggle: () => setPlaying((on) => !on) };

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

  // A soft step as the showcase moves on, but not for the one it starts on.
  const sounded = useRef(active);
  useEffect(() => {
    if (sounded.current === active) return;
    sounded.current = active;
    play('step');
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

          <Frame project={project} onRunDemo={onRunDemo} loops={loops}>
            {ITEMS.map((p, i) => (
              <Media
                key={p.name}
                project={p}
                shown={i === active}
                playing={playing && i === active}
              />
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
function Stacked({ onRunDemo, moving }: { onRunDemo: Run; moving: boolean }) {
  const ref = useRef<HTMLElement>(null);
  // Only the card in the middle of the screen plays its loop.
  const [onScreen, setOnScreen] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);
  const loops = moving ? { playing, toggle: () => setPlaying((on) => !on) } : undefined;

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const cards = Array.from(el.querySelectorAll<HTMLElement>('[data-project]'));
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const name = (entry.target as HTMLElement).dataset.project ?? null;
          sceneStore.activeName = name;
          setOnScreen(name);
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
            <li key={p.name} className="showcase__card" data-project={p.name} data-reveal="">
              <Frame project={p} onRunDemo={onRunDemo} loops={loops}>
                <Media project={p} shown playing={moving && playing && p.name === onScreen} />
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
  return wide && live ? (
    <Pinned onRunDemo={onRunDemo} />
  ) : (
    <Stacked onRunDemo={onRunDemo} moving={live} />
  );
}
