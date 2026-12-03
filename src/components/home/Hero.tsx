import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import Arrow from '../Arrow';
import GitHubIcon from '../GitHubIcon';
import ClusterPoster from '../ClusterPoster';
import { site } from '../../data/site';
import { totalProjects } from '../../data/stats';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useScrollFrame } from '../../hooks/useScrollFrame';
import { setWire } from '../../lib/sceneStore';
import { play } from '../../lib/sound';

const delay = (n: number) => ({ '--d': n }) as CSSProperties;

type Props = {
  // The WebGL scene is in use on this visit.
  live: boolean;
  // It has drawn its first frame.
  sceneReady: boolean;
};

export default function Hero({ live, sceneReady }: Props) {
  const ref = useRef<HTMLElement>(null);
  // How far the hero has scrolled out, 0 to 1. The type drifts apart on it.
  useScrollFrame((y, vh) => {
    const el = ref.current;
    if (!el) return;
    const hp = Math.min(1, y / Math.max(1, vh * 0.9));
    el.style.setProperty('--hp', hp.toFixed(4));
    // Once the type has faded out, its links must not catch clicks or focus.
    el.toggleAttribute('data-faded', hp > 0.75);
  });
  // Solid blocks, or the same scene drawn as outlines.
  const [wire, setWireView] = useState(false);
  useEffect(() => {
    setWire(wire);
    return () => setWire(false);
  }, [wire]);
  const choose = (next: boolean) => {
    if (next === wire) return;
    play('step');
    setWireView(next);
  };
  const hover = useMediaQuery('(hover: hover)');
  const hint = hover ? ' Hover for the name, click to open.' : ' Tap one to open it.';
  return (
    <section
      className="hero"
      data-scene="slab"
      data-scene-open=""
      aria-labelledby="hero-title"
      ref={ref}
    >
      {/* The poster stands in until the scene draws, and stays when there is none. */}
      <div
        className="hero__stage"
        aria-hidden="true"
        data-hidden={live && sceneReady ? 'true' : 'false'}
      >
        <ClusterPoster className="hero__poster" />
      </div>
      <div className="wrap hero__inner">
        <p className="hero__intro rise" style={delay(0)}>
          {site.name} <span className="hero__sep">/</span> software engineer
          <span className="hero__sep">/</span> {site.focus}
        </p>

        <h1 id="hero-title" className="hero__title">
          <span className="hero__title-a">
            <span className="mask">
              <span style={delay(1)}>I build</span>
            </span>
            <span className="mask">
              <span style={delay(2)}>infrastructure</span>
            </span>
          </span>
          <span className="hero__title-b">
            <span className="mask">
              <span style={delay(3)}>and keep it</span>
            </span>
            <span className="mask">
              <span style={delay(4)}>
                <em>running.</em>
              </span>
            </span>
          </span>
        </h1>

        <div className="hero__side rise" style={delay(5)}>
          <p className="hero__lede">
            One block per project, {totalProjects} in all. Lit blocks are the selected projects.
            {live ? hint : ''}
          </p>
          <p className="hero__status">
            <span className="hero__status-dot" aria-hidden="true" />
            {site.status}
          </p>
        </div>

        <p className="hero__metric rise" style={delay(6)}>
          <span className="metric hero__count">{totalProjects}</span>
          <span className="hero__metric-cap">
            engineering
            <br />
            projects
          </span>
        </p>

        <div className="hero__mid rise" style={delay(8)}>
          {live && (
            <div className="hero__view" role="group" aria-label="How the blocks are drawn">
              <button type="button" aria-pressed={!wire} onClick={() => choose(false)}>
                Solid
              </button>
              <button type="button" aria-pressed={wire} onClick={() => choose(true)}>
                Wire
              </button>
            </div>
          )}
          <p className="hero__cue" aria-hidden="true">
            <span className="hero__cue-line" />
            Scroll
          </p>
        </div>

        <div className="hero__cta rise" style={delay(7)}>
          <Link to="/work" className="btn btn--solid" viewTransition>
            Open the index <Arrow className="btn__arrow" />
          </Link>
          <a className="tlink hero__gh" href={site.links.github} target="_blank" rel="noreferrer">
            <GitHubIcon size={13} /> github.com/SAY-5
          </a>
        </div>
      </div>
    </section>
  );
}
