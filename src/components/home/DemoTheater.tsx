import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import Arrow from '../Arrow';
import DemoSlot from '../DemoSlot';
import ErrorBoundary from '../ErrorBoundary';
import { useBackdropClose } from '../../hooks/useBackdropClose';
import { getProject } from '../../data/projects';
import { lockScroll } from '../../lib/smoothScroll';

type Props = { name: string | null; onClose: () => void };

// Runs a project's demo in a dialog over the home page.
export default function DemoTheater({ name, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const project = name ? getProject(name) : undefined;
  const backdrop = useBackdropClose(onClose);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (name) {
      if (!dialog.open) dialog.showModal();
      lockScroll(true);
    } else if (dialog.open) {
      dialog.close();
    }
    return () => {
      if (name) lockScroll(false);
    };
  }, [name]);

  return (
    <dialog
      ref={ref}
      className="theater"
      aria-label={project ? `${project.title} demo` : 'Demo'}
      data-lenis-prevent=""
      onClose={onClose}
      {...backdrop}
    >
      {project && (
        <div className="theater__panel">
          <header className="theater__head">
            <p className="theater__title">{project.title}</p>
            <Link to={`/p/${project.name}`} className="tlink theater__open" viewTransition>
              Read the write-up <Arrow size={12} />
            </Link>
            <button type="button" className="theater__close" onClick={onClose}>
              Close
            </button>
          </header>
          <ErrorBoundary
            key={project.name}
            fallback={
              <p className="theater__error">
                The demo did not load. It is also on the project&rsquo;s page.
              </p>
            }
          >
            <DemoSlot name={project.name} />
          </ErrorBoundary>
        </div>
      )}
    </dialog>
  );
}
