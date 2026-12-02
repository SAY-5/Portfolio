import { NavLink, Link } from 'react-router-dom';
import GitHubIcon from './GitHubIcon';
import SoundToggle from './SoundToggle';

type Props = { onSearch: () => void };

export default function SiteHeader({ onSearch }: Props) {
  return (
    <header className="site-header">
      <div className="wrap site-header__inner">
        <Link to="/" className="brand" aria-label="Sai Asish Y, home" viewTransition>
          <span className="brand__mark">SAY-5</span>
          <span className="brand__name">Sai Asish Y</span>
        </Link>
        <nav className="site-nav" aria-label="Primary">
          <NavLink to="/" end viewTransition className="site-nav__home">
            Home
          </NavLink>
          <NavLink to="/work" viewTransition>
            Work
          </NavLink>
          <button
            type="button"
            className="site-nav__search"
            aria-label="Search projects"
            onClick={onSearch}
            aria-keyshortcuts="Meta+K Control+K"
          >
            <span className="site-nav__label">Search</span>
            <kbd aria-hidden="true">
              <span className="site-nav__mod" />K
            </kbd>
          </button>
          <SoundToggle />
          <a
            className="site-nav__gh"
            aria-label="GitHub profile"
            href="https://github.com/SAY-5"
            target="_blank"
            rel="noreferrer"
          >
            <GitHubIcon size={13} />
            <span className="site-nav__label">GitHub</span>
          </a>
        </nav>
      </div>
    </header>
  );
}
