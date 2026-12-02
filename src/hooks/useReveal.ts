import { useEffect, type RefObject } from 'react';

// Marks every [data-reveal] element under `root` as revealed the first time
// it scrolls into view, including ones that mount later (sections swap their
// layout at some widths). The motion itself is CSS.
export function useReveal(root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const pending = () => el.querySelectorAll<HTMLElement>('[data-reveal]:not([data-revealed])');
    if (typeof IntersectionObserver === 'undefined') {
      pending().forEach((t) => (t.dataset.revealed = 'true'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.revealed = 'true';
          io.unobserve(entry.target);
        }
      },
      // No bottom inset: the last row of the page sits at the very edge.
      { threshold: 0.15 },
    );
    const scan = () => pending().forEach((t) => io.observe(t));
    scan();
    const watcher = new MutationObserver(scan);
    watcher.observe(el, { childList: true, subtree: true });
    return () => {
      watcher.disconnect();
      io.disconnect();
    };
  }, [root]);
}
