import { Link, useViewTransitionState } from 'react-router-dom';
import { useState, type CSSProperties } from 'react';
import type { Project } from '../data/projects';
import '../styles/row.css';

type Props = {
  project: Project;
  number: number;
  animIndex?: number;
  variant?: 'index' | 'selected';
};

const pad = (n: number) => String(n).padStart(3, '0');

export default function ProjectRow({
  project,
  number,
  animIndex = 0,
  variant = 'index',
}: Props) {
  const liveDemo = project.sourceVisibility === 'private' && project.demoUrl;
  const to = `/p/${project.name}`;
  // When this row is clicked, its title travels to the page heading. Coming
  // back it does not: the row may be far down the list, off screen.
  const [opened, setOpened] = useState(false);
  const travelling = useViewTransitionState(to) && opened;
  const style = { '--i': Math.min(animIndex, 14) } as CSSProperties;
  return (
    <li className={`row row--${variant}${liveDemo ? " row--live" : ""}`} style={style}>
      <Link viewTransition to={to} className="row__link" onClick={() => setOpened(true)}>
        <span className="row__idx mono num" aria-hidden="true">
          {pad(number)}
        </span>
        <span className="row__main">
          <span className="row__title" style={travelling ? { viewTransitionName: 'project-title' } : undefined}>
            {project.title}
            {project.isFlagship && variant === 'index' && (
              <span className="row__flag" title="Selected work" aria-label="Selected work" />
            )}
          </span>
          <span className="row__tagline">{project.tagline}</span>
        </span>
        <span className="row__meta">
          <span className="row__lang">{project.language}</span>
          <span className="row__cat">{project.category}</span>
          {project.sourceVisibility === 'private' && <span className="row__privacy">Private source</span>}
        </span>
      </Link>
      {liveDemo && (
        <a className="row__demo" href={liveDemo} target="_blank" rel="noopener noreferrer"
          aria-label={`Open ${project.title} live demo`}>
          Live demo <span aria-hidden="true">↗</span>
        </a>
      )}
    </li>
  );
}
