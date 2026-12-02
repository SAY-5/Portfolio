import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useReducedMotion } from 'framer-motion';
import Boot from '../components/home/Boot';
import Hero from '../components/home/Hero';
import Statement from '../components/home/Statement';
import Showcase from '../components/home/Showcase';
import Catalog from '../components/home/Catalog';
import OpenSource from '../components/home/OpenSource';
import Closing from '../components/home/Closing';
import DemoTheater from '../components/home/DemoTheater';
import ErrorBoundary from '../components/ErrorBoundary';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useReveal } from '../hooks/useReveal';
import { useSceneStops } from '../hooks/useSceneStops';
import { useScrollFrame } from '../hooks/useScrollFrame';
import { useSmoothScroll } from '../hooks/useSmoothScroll';
import { projects } from '../data/projects';
import { totalProjects } from '../data/stats';
import type { ClusterCell } from '../lib/cluster';
import { setEntered as setSceneEntered } from '../lib/sceneStore';
import { play } from '../lib/sound';
import '../styles/home.css';

const SceneCanvas = lazy(() => import('../components/scene/SceneCanvas'));

const indexOf = new Map(projects.map((p, i) => [p.name, i + 1]));
const BOOT_KEY = 'say5:booted';
// If the scene has not drawn by then, the page settles as a plain document.
const SCENE_WAIT_MS = 15000;

// The renderer needs WebGL 2. The probe context is released straight away.
function hasWebGL2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function bootSeen(): boolean {
  try {
    return window.sessionStorage.getItem(BOOT_KEY) === '1';
  } catch {
    return true;
  }
}

function markBootSeen(): void {
  try {
    window.sessionStorage.setItem(BOOT_KEY, '1');
  } catch {
    // Private mode: the overlay simply shows again next visit.
  }
}

export default function Home() {
  useDocumentTitle();
  const reduce = Boolean(useReducedMotion());
  const navigate = useNavigate();
  const root = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [webgl] = useState(hasWebGL2);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const live = webgl && !reduce && !failed;
  const [booting] = useState(() => live && !bootSeen());
  const [entered, setEntered] = useState(!booting);
  const [hover, setHover] = useState<{ cell: ClusterCell; x: number; y: number } | null>(null);
  const [theater, setTheater] = useState<string | null>(null);

  useSmoothScroll(!reduce);
  useSceneStops(root);
  useReveal(root);
  useScrollFrame((y, vh) => {
    const span = document.documentElement.scrollHeight - vh;
    if (progress.current) {
      progress.current.style.transform = `scaleX(${span > 0 ? Math.min(1, y / span).toFixed(4) : 0})`;
    }
  });
  useEffect(() => {
    setSceneEntered(entered);
    return () => setSceneEntered(false);
  }, [entered]);

  // A scene that never draws (blocked context, stalled download) must not
  // leave the page waiting on it.
  useEffect(() => {
    if (!live || ready) return;
    const id = window.setTimeout(() => setFailed(true), SCENE_WAIT_MS);
    return () => window.clearTimeout(id);
  }, [live, ready]);

  // The tooltip follows the pointer by writing its position directly, so
  // moving across a block does not re-render the page.
  const hovering = hover !== null;
  useEffect(() => {
    if (!hovering) return;
    const onMove = (e: PointerEvent) => {
      if (!tip.current) return;
      tip.current.style.left = `${e.clientX}px`;
      tip.current.style.top = `${e.clientY}px`;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [hovering]);

  const onHover = useCallback((cell: ClusterCell | null, x: number, y: number) => {
    setHover(cell ? { cell, x, y } : null);
    if (cell) play('tick');
  }, []);
  const onSelect = useCallback(
    (name: string) => {
      play('open');
      navigate(`/p/${name}`, { viewTransition: true });
    },
    [navigate],
  );
  const onReady = useCallback(() => setReady(true), []);
  const onFail = useCallback(() => setFailed(true), []);
  const onBootDone = useCallback(() => {
    markBootSeen();
    setEntered(true);
  }, []);
  const closeTheater = useCallback(() => setTheater(null), []);

  return (
    <div
      className={`home ${live ? 'home--live' : 'home--static'}`}
      ref={root}
      data-entered={entered ? 'true' : 'false'}
    >
      {live && (
        <div className="scene" aria-hidden="true" data-ready={ready ? 'true' : 'false'}>
          {/* Also catches the scene's own chunk failing to download. */}
          <ErrorBoundary onError={onFail}>
            <Suspense fallback={null}>
              <SceneCanvas
                eventSource={root}
                onHover={onHover}
                onSelect={onSelect}
                onReady={onReady}
                onFail={onFail}
              />
            </Suspense>
          </ErrorBoundary>
        </div>
      )}
      <span className="home__progress" aria-hidden="true">
        <span ref={progress} />
      </span>
      {booting && <Boot total={totalProjects} ready={ready} onDone={onBootDone} />}

      <Hero live={live} sceneReady={ready} />
      <Statement />
      <Showcase onRunDemo={setTheater} live={live} />
      <Catalog live={live && ready} />
      <OpenSource />
      <Closing />

      <DemoTheater name={theater} onClose={closeTheater} />

      {hover && (
        <div
          className="scene-tip"
          role="status"
          ref={tip}
          key={hover.cell.name}
          style={{ left: hover.x, top: hover.y }}
        >
          <span className="scene-tip__idx mono num">
            {String(indexOf.get(hover.cell.name) ?? 0).padStart(3, '0')}
          </span>
          <span className="scene-tip__title">{hover.cell.title}</span>
          <span className="scene-tip__meta">
            {hover.cell.language} &middot; {hover.cell.category}
          </span>
        </div>
      )}
    </div>
  );
}
