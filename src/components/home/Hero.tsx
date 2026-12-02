import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import Arrow from '../Arrow';
import GitHubIcon from '../GitHubIcon';
import ClusterPoster from '../ClusterPoster';
import { site } from '../../data/site';
import { totalProjects } from '../../data/stats';
import { useMediaQuery } from '../../hooks/useMediaQuery';

const delay = (n: number) => ({ '--d': n }) as CSSProperties;

type Props = {
  // The WebGL scene is in use on this visit.
  live: boolean;
  // It has drawn its first frame.
  sceneReady: boolean;
};

export default function Hero({ live, sceneReady }: Props) {
  const hover = useMediaQuery('(hover: hover)');
  const hint = hover ? ' Hover for the name, click to open.' : ' Tap one to open it.';
  return (
    <section className="hero" data-scene="slab" data-scene-open="" aria-labelledby="hero-title">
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

        <p className="hero__cue rise" style={delay(8)} aria-hidden="true">
          <span className="hero__cue-line" />
          Scroll
        </p>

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
