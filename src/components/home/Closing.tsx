import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import Arrow from '../Arrow';
import { site } from '../../data/site';
import { totalProjects } from '../../data/stats';

const delay = (n: number) => ({ '--rd': n }) as CSSProperties;

export default function Closing() {
  return (
    <section className="closing" data-scene="mark" aria-labelledby="closing-title">
      <div className="wrap closing__inner" data-scene-open="">
        <h2 id="closing-title" className="closing__title" data-reveal="lines">
          <span className="line">
            <span>Open to SDE</span>
          </span>{' '}
          <span className="line">
            <span style={delay(1)}>and SWE roles.</span>
          </span>
        </h2>
        <ul className="closing__links">
          <li data-reveal="" style={delay(2)}>
            <a className="closing__link" href={`mailto:${site.links.email}`}>
              <span className="closing__link-key">Email</span>
              <span className="closing__link-val">{site.links.email}</span>
              <Arrow className="closing__link-arrow" />
            </a>
          </li>
          <li data-reveal="" style={delay(3)}>
            <a
              className="closing__link"
              href={site.links.linkedin}
              target="_blank"
              rel="noreferrer"
            >
              <span className="closing__link-key">LinkedIn</span>
              <span className="closing__link-val">in/saiasishy</span>
              <Arrow className="closing__link-arrow" />
            </a>
          </li>
          <li data-reveal="" style={delay(4)}>
            <a className="closing__link" href={site.links.github} target="_blank" rel="noreferrer">
              <span className="closing__link-key">GitHub</span>
              <span className="closing__link-val">SAY-5</span>
              <Arrow className="closing__link-arrow" />
            </a>
          </li>
          <li data-reveal="" style={delay(5)}>
            <Link className="closing__link" to="/work" viewTransition>
              <span className="closing__link-key">Index</span>
              <span className="closing__link-val">{totalProjects} projects</span>
              <Arrow className="closing__link-arrow" />
            </Link>
          </li>
        </ul>
        <p className="closing__legal" data-reveal="" style={delay(6)}>
          <span>
            &copy; {new Date().getFullYear()} {site.name}
          </span>
          <span>Source availability is noted on each project.</span>
        </p>
      </div>
    </section>
  );
}
