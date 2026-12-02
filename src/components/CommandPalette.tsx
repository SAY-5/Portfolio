import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { flagshipProjects, projects } from '../data/projects';
import { site } from '../data/site';
import { searchPalette } from '../lib/paletteSearch';
import { lockScroll } from '../lib/smoothScroll';
import { play } from '../lib/sound';
import { useBackdropClose } from '../hooks/useBackdropClose';
import '../styles/palette.css';

type Props = { open: boolean; onClose: () => void };

type Entry =
  | { kind: 'project'; id: string; label: string; meta: string; index: number; to: string }
  | { kind: 'page'; id: string; label: string; meta: string; to: string }
  | { kind: 'link'; id: string; label: string; meta: string; href: string };

const NUMBER = new Map(projects.map((p, i) => [p.name, i + 1]));

const PLACES: Entry[] = [
  { kind: 'page', id: 'home', label: 'Home', meta: 'Page', to: '/' },
  { kind: 'page', id: 'index', label: 'Index', meta: `${projects.length} projects`, to: '/work' },
  {
    kind: 'link',
    id: 'github',
    label: 'GitHub',
    meta: 'github.com/SAY-5',
    href: site.links.github,
  },
  {
    kind: 'link',
    id: 'linkedin',
    label: 'LinkedIn',
    meta: 'in/saiasishy',
    href: site.links.linkedin,
  },
  {
    kind: 'link',
    id: 'email',
    label: 'Email',
    meta: site.links.email,
    href: `mailto:${site.links.email}`,
  },
];

function toEntry(p: (typeof projects)[number]): Entry {
  return {
    kind: 'project',
    id: `p:${p.name}`,
    label: p.title,
    meta: `${p.language} · ${p.category}`,
    index: NUMBER.get(p.name) ?? 0,
    to: `/p/${p.name}`,
  };
}

// Search across every project, plus the few places worth jumping to.
export default function CommandPalette({ open, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
      lockScroll(true);
      input.current?.focus();
    } else if (el.open) {
      el.close();
    }
    return () => {
      if (open) lockScroll(false);
    };
  }, [open]);

  const entries = useMemo<Entry[]>(() => {
    const q = query.trim();
    if (!q) return [...PLACES, ...flagshipProjects.slice(0, 8).map(toEntry)];
    const places = PLACES.filter((p) => p.label.toLowerCase().includes(q.toLowerCase()));
    return [...searchPalette(projects, q).map(toEntry), ...places];
  }, [query]);

  const active = Math.min(cursor, Math.max(0, entries.length - 1));

  useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [active, entries]);

  const close = () => {
    setQuery('');
    setCursor(0);
    onClose();
  };

  const backdrop = useBackdropClose(close);

  const run = (entry: Entry | undefined) => {
    if (!entry) return;
    play('open');
    close();
    if (entry.kind === 'link')
      window.open(entry.href, entry.href.startsWith('mailto:') ? '_self' : '_blank', 'noopener');
    else navigate(entry.to, { viewTransition: true });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor(entries.length ? (active + 1) % entries.length : 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor(entries.length ? (active - 1 + entries.length) % entries.length : 0);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(entries[active]);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label="Search projects"
      data-lenis-prevent=""
      onClose={close}
      {...backdrop}
    >
      <div className="palette__panel">
        <div className="palette__field">
          <input
            ref={input}
            className="palette__input"
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-autocomplete="list"
            aria-activedescendant={entries[active] ? `palette-${entries[active].id}` : undefined}
            aria-label="Search projects"
            placeholder={`Search ${projects.length} projects`}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={onKeyDown}
          />
          <kbd className="palette__esc">esc</kbd>
        </div>
        <ul
          className="palette__list"
          id="palette-list"
          role="listbox"
          aria-label="Results"
          ref={list}
        >
          {entries.map((entry, i) => (
            <li
              key={entry.id}
              id={`palette-${entry.id}`}
              role="option"
              aria-selected={i === active}
              className="palette__item"
              onPointerMove={() => setCursor(i)}
              onClick={() => run(entry)}
            >
              <span className="palette__idx mono num">
                {entry.kind === 'project' ? String(entry.index).padStart(3, '0') : 'go'}
              </span>
              <span className="palette__label">{entry.label}</span>
              <span className="palette__meta">{entry.meta}</span>
            </li>
          ))}
        </ul>
        {entries.length === 0 && (
          <p className="palette__empty">No project matches &ldquo;{query.trim()}&rdquo;.</p>
        )}
        <p className="visually-hidden" role="status">
          {entries.length === 0 ? 'No results' : `${entries.length} results`}
        </p>
        <p className="palette__hint mono" aria-hidden="true">
          <span>
            <kbd>&uarr;</kbd>
            <kbd>&darr;</kbd> move
          </span>
          <span>
            <kbd>enter</kbd> open
          </span>
          <span>{entries.length} shown</span>
        </p>
      </div>
    </dialog>
  );
}
