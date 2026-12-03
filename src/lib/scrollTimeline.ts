// Maps the page scroll position onto the scene: which two formations are in
// play and how far the blend between them has run. No runtime imports.

export type Stop = { top: number; height: number };

export type Blend = { from: number; to: number; t: number };

// A formation holds while its section fills the viewport, and hands over to
// the next one while that section's top edge crosses the middle half of the
// screen (from 75% down the viewport to 25% down).
export function sceneBlend(scrollY: number, viewport: number, stops: readonly Stop[]): Blend {
  // Sections that are not on the page (top not finite) are skipped, so the
  // formations after a missing one stay reachable. The first always counts.
  const measured: number[] = [];
  stops.forEach((stop, i) => {
    if (i === 0 || Number.isFinite(stop.top)) measured.push(i);
  });
  if (measured.length === 0) return { from: 0, to: 0, t: 0 };
  const vh = Math.max(1, viewport);
  for (let k = 0; k < measured.length - 1; k++) {
    const from = measured[k];
    const to = measured[k + 1];
    const start = stops[to].top - vh * 0.75;
    const end = stops[to].top - vh * 0.25;
    if (scrollY < start) return { from, to: from, t: 0 };
    if (scrollY < end) return { from, to, t: (scrollY - start) / (end - start) };
  }
  const last = measured[measured.length - 1];
  return { from: last, to: last, t: 0 };
}

// The blend as one number: 2.3 is 30% of the way from formation 2 to 3. When a
// section is missing, the hand-over spans the formations in between.
export function blendPhase(b: Blend): number {
  return b.from + (b.to - b.from) * b.t;
}

// Progress of the viewport through a section, 0 when the section's top reaches
// the top of the viewport and 1 when its bottom reaches the bottom.
export function sectionProgress(scrollY: number, viewport: number, stop: Stop): number {
  const span = stop.height - viewport;
  if (span <= 0) return scrollY >= stop.top ? 1 : 0;
  return Math.min(1, Math.max(0, (scrollY - stop.top) / span));
}

// Which of `count` equal steps a 0..1 progress falls in.
export function stepIndex(progress: number, count: number): number {
  if (count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.floor(progress * count)));
}
