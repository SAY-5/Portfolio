import { useEffect, type RefObject } from 'react';
import { FORMATIONS, type FormationKey } from '../lib/formations';
import { sceneStore } from '../lib/sceneStore';

// Measures every [data-scene] section under `root` and publishes where each
// formation's section sits, so the scene can follow the scroll position.
export function useSceneStops(root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const stops = FORMATIONS.map(() => ({ top: Number.POSITIVE_INFINITY, height: 0 }));
      for (const section of el.querySelectorAll<HTMLElement>('[data-scene]')) {
        const i = FORMATIONS.indexOf(section.dataset.scene as FormationKey);
        if (i === -1) continue;
        stops[i] = {
          top: section.getBoundingClientRect().top + window.scrollY,
          height: section.offsetHeight,
        };
      }
      sceneStore.stops = stops;
    };
    measure();
    // The root's height changes whenever a section's does.
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      sceneStore.stops = [];
    };
  }, [root]);
}
