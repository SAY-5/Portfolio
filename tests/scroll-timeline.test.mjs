import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importTypeScript } from './helpers/import-typescript.mjs';

const { sceneBlend, blendPhase, sectionProgress, stepIndex } = await importTypeScript(
  'src/lib/scrollTimeline.ts',
);

const VH = 800;
const STOPS = [
  { top: 0, height: 1000 },
  { top: 1000, height: 1200 },
  { top: 2200, height: 900 },
];
// Hand-over from stop k to k + 1 runs while the next top crosses 75% to 25% of the viewport.
const windowFor = (nextTop, vh = VH) => [nextTop - 0.75 * vh, nextTop - 0.25 * vh];

function near(actual, expected, message, eps = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= eps, `${message}: got ${actual}, expected ${expected}`);
}

test('sceneBlend with no stops stays on formation 0', () => {
  for (const y of [-500, 0, 1e6]) assert.deepEqual(sceneBlend(y, VH, []), { from: 0, to: 0, t: 0 });
});

test('sceneBlend with one stop always holds it', () => {
  for (const y of [-500, 0, 400, 1e9]) {
    assert.deepEqual(sceneBlend(y, VH, [{ top: 0, height: 3000 }]), { from: 0, to: 0, t: 0 });
  }
});

test('sceneBlend holds each formation until the next section reaches 75% of the viewport', () => {
  const [start01, end01] = windowFor(STOPS[1].top);
  const [start12] = windowFor(STOPS[2].top);
  for (const y of [-1000, 0, start01 - 0.5]) {
    assert.deepEqual(sceneBlend(y, VH, STOPS), { from: 0, to: 0, t: 0 }, `y=${y}`);
  }
  for (const y of [end01, (end01 + start12) / 2, start12 - 0.5]) {
    assert.deepEqual(sceneBlend(y, VH, STOPS), { from: 1, to: 1, t: 0 }, `y=${y}`);
  }
});

test('sceneBlend runs t from 0 to 1 across the hand-over window', () => {
  for (const k of [0, 1]) {
    const [start, end] = windowFor(STOPS[k + 1].top);
    assert.deepEqual(sceneBlend(start, VH, STOPS), { from: k, to: k + 1, t: 0 });
    for (const f of [0.25, 0.5, 0.75]) {
      const b = sceneBlend(start + f * (end - start), VH, STOPS);
      assert.equal(b.from, k);
      assert.equal(b.to, k + 1);
      near(b.t, f, `k=${k} at ${f} of the window`);
    }
    const late = sceneBlend(end - 1e-6, VH, STOPS);
    assert.equal(late.to, k + 1);
    near(late.t, 1, `k=${k} just before the window ends`, 1e-6);
    assert.deepEqual(sceneBlend(end, VH, STOPS), { from: k + 1, to: k + 1, t: 0 });
  }
});

test('sceneBlend holds the last formation past the last hand-over', () => {
  const [, end] = windowFor(STOPS[2].top);
  for (const y of [end, end + 5000, 1e9]) {
    assert.deepEqual(sceneBlend(y, VH, STOPS), { from: 2, to: 2, t: 0 }, `y=${y}`);
  }
});

const UNMEASURED = { top: Number.POSITIVE_INFINITY, height: 0 };
// Stop 2 has no section on the page.
const GAPPED = [STOPS[0], STOPS[1], UNMEASURED, { top: 2200, height: 900 }, { top: 3100, height: 1000 }];

test('sceneBlend never selects a trailing stop that was not measured', () => {
  const stops = [STOPS[0], STOPS[1], UNMEASURED, UNMEASURED];
  for (let y = -1000; y <= 1e5; y += 50) {
    const b = sceneBlend(y, VH, stops);
    assert.ok(b.from <= 1 && b.to <= 1, `y=${y} picked ${b.from} -> ${b.to}`);
    assert.ok(Number.isFinite(b.t), `y=${y} t=${b.t}`);
  }
  assert.deepEqual(sceneBlend(1e9, VH, stops), { from: 1, to: 1, t: 0 });
  for (const y of [0, 1e9]) {
    assert.deepEqual(sceneBlend(y, VH, [STOPS[0], UNMEASURED]), { from: 0, to: 0, t: 0 });
  }
});

test('sceneBlend hands over across a missing section and reaches the ones after it', () => {
  const [start13, end13] = windowFor(GAPPED[3].top);
  const [start34, end34] = windowFor(GAPPED[4].top);
  assert.deepEqual(sceneBlend(start13 - 1, VH, GAPPED), { from: 1, to: 1, t: 0 });
  assert.deepEqual(sceneBlend(start13, VH, GAPPED), { from: 1, to: 3, t: 0 });
  const mid = sceneBlend((start13 + end13) / 2, VH, GAPPED);
  assert.equal(mid.from, 1);
  assert.equal(mid.to, 3);
  near(mid.t, 0.5, 'middle of the 1 -> 3 window');
  near(blendPhase(mid), 2, 'phase passes the missing formation halfway');
  assert.deepEqual(sceneBlend(end13, VH, GAPPED), { from: 3, to: 3, t: 0 });
  near(sceneBlend((start34 + end34) / 2, VH, GAPPED).t, 0.5, 'middle of the 3 -> 4 window');
  assert.deepEqual(sceneBlend(end34, VH, GAPPED), { from: 4, to: 4, t: 0 });
  assert.deepEqual(sceneBlend(1e9, VH, GAPPED), { from: 4, to: 4, t: 0 });
  for (let y = -500; y <= 5000; y += 10) {
    const b = sceneBlend(y, VH, GAPPED);
    assert.ok(b.from !== 2 && b.to !== 2, `y=${y} picked the missing stop: ${b.from} -> ${b.to}`);
  }
});

test('sceneBlend treats NaN and negative infinity tops as missing too', () => {
  for (const top of [Number.NaN, Number.NEGATIVE_INFINITY]) {
    const stops = GAPPED.map((s, i) => (i === 2 ? { top, height: 0 } : s));
    for (let y = -500; y <= 5000; y += 25) {
      assert.deepEqual(sceneBlend(y, VH, stops), sceneBlend(y, VH, GAPPED), `top=${top} y=${y}`);
    }
  }
});

test('sceneBlend always counts the first stop, even when only a later one is measured', () => {
  const stops = [UNMEASURED, UNMEASURED, { top: 1000, height: 800 }];
  const [start, end] = windowFor(1000);
  assert.deepEqual(sceneBlend(start - 1, VH, stops), { from: 0, to: 0, t: 0 });
  const mid = sceneBlend((start + end) / 2, VH, stops);
  assert.deepEqual([mid.from, mid.to], [0, 2]);
  near(blendPhase(mid), 1, 'phase halfway from 0 to 2');
  assert.deepEqual(sceneBlend(end, VH, stops), { from: 2, to: 2, t: 0 });
  assert.deepEqual(sceneBlend(1e9, VH, [UNMEASURED, UNMEASURED]), { from: 0, to: 0, t: 0 });
});

test('the blend phase stays continuous and monotonic across a missing section', () => {
  let prev = blendPhase(sceneBlend(-500, VH, GAPPED));
  // A window that spans two formations moves the phase twice as fast.
  const maxStep = 2 / (0.5 * VH) + 1e-9;
  for (let y = -499; y <= 5000; y++) {
    const phase = blendPhase(sceneBlend(y, VH, GAPPED));
    assert.ok(phase >= prev, `phase went from ${prev} to ${phase} at y=${y}`);
    assert.ok(phase - prev <= maxStep, `phase jumped from ${prev} to ${phase} at y=${y}`);
    prev = phase;
  }
  assert.equal(prev, GAPPED.length - 1);
});

// The implementation before missing sections were skipped, kept as a reference.
function previousSceneBlend(scrollY, viewport, stops) {
  const last = stops.length - 1;
  if (last < 0) return { from: 0, to: 0, t: 0 };
  const vh = Math.max(1, viewport);
  for (let k = 0; k < last; k++) {
    const nextTop = stops[k + 1].top;
    const start = nextTop - vh * 0.75;
    const end = nextTop - vh * 0.25;
    if (scrollY < start) return { from: k, to: k, t: 0 };
    if (scrollY < end) return { from: k, to: k + 1, t: (scrollY - start) / (end - start) };
  }
  return { from: last, to: last, t: 0 };
}
const previousPhase = (b) => b.from + (b.to === b.from ? 0 : b.t);

test('with every section measured the blend matches the previous behaviour', () => {
  const six = [
    { top: 0, height: 900 },
    { top: 900, height: 1400 },
    { top: 2300, height: 4000 },
    { top: 6300, height: 2200 },
    { top: 8500, height: 1100 },
    { top: 9600, height: 900 },
  ];
  const cases = [
    [STOPS, VH],
    [six, 900],
    [six, 390],
    [[UNMEASURED, ...six.slice(1)], 900],
    [[STOPS[0]], VH],
    [[], VH],
  ];
  for (const [stops, vh] of cases) {
    for (let y = -600; y <= 11000; y += 7) {
      const now = sceneBlend(y, vh, stops);
      const before = previousSceneBlend(y, vh, stops);
      assert.deepEqual(now, before, `${stops.length} stops, vh=${vh}, y=${y}`);
      assert.equal(blendPhase(now), previousPhase(before), `phase at y=${y}`);
    }
  }
});

test('sceneBlend does not read the first stop top', () => {
  // The first formation has no section of its own, so its stop can stay unmeasured.
  const stops = [{ top: Number.POSITIVE_INFINITY, height: 0 }, ...STOPS.slice(1)];
  for (let y = -500; y <= 3000; y += 25) {
    assert.deepEqual(sceneBlend(y, VH, stops), sceneBlend(y, VH, STOPS), `y=${y}`);
  }
});

test('the blend phase never jumps or runs backwards while scrolling down', () => {
  let prev = blendPhase(sceneBlend(-500, VH, STOPS));
  // t moves 1 / (0.5 * VH) per pixel inside a window.
  const maxStep = 1 / (0.5 * VH) + 1e-9;
  for (let y = -499; y <= 3500; y++) {
    const phase = blendPhase(sceneBlend(y, VH, STOPS));
    assert.ok(phase >= prev, `phase went from ${prev} to ${phase} at y=${y}`);
    assert.ok(phase - prev <= maxStep, `phase jumped from ${prev} to ${phase} at y=${y}`);
    prev = phase;
  }
  assert.equal(prev, STOPS.length - 1);
});

test('sceneBlend treats a zero or negative viewport as one pixel tall', () => {
  for (const vh of [0, -300]) {
    const [start, end] = windowFor(STOPS[1].top, 1);
    const b = sceneBlend((start + end) / 2, vh, STOPS);
    assert.equal(b.from, 0);
    assert.equal(b.to, 1);
    near(b.t, 0.5, `vh=${vh}`);
  }
});

test('blendPhase runs from `from` to `to` as t goes from 0 to 1', () => {
  assert.equal(blendPhase({ from: 0, to: 0, t: 0 }), 0);
  near(blendPhase({ from: 2, to: 3, t: 0.3 }), 2.3, 'mid blend');
  assert.equal(blendPhase({ from: 4, to: 4, t: 0.7 }), 4);
  assert.equal(blendPhase({ from: 1, to: 2, t: 0 }), 1);
  assert.equal(blendPhase({ from: 1, to: 3, t: 0 }), 1);
  assert.equal(blendPhase({ from: 1, to: 3, t: 0.5 }), 2);
  near(blendPhase({ from: 1, to: 3, t: 0.25 }), 1.5, 'quarter of a two-step blend');
  assert.equal(blendPhase({ from: 1, to: 3, t: 1 }), 3);
});

test('sectionProgress runs 0 to 1 while the section scrolls through and clamps outside', () => {
  const stop = { top: 1000, height: 3000 };
  // Progress spans height - viewport = 2000 px of scroll.
  for (const [y, expected] of [[0, 0], [999, 0], [1000, 0], [1500, 0.25], [2000, 0.5], [3000, 1], [9000, 1]]) {
    near(sectionProgress(y, 1000, stop), expected, `y=${y}`);
  }
});

test('sectionProgress steps straight from 0 to 1 for a section no taller than the viewport', () => {
  for (const height of [500, 1000]) {
    const stop = { top: 1000, height };
    assert.equal(sectionProgress(999.5, 1000, stop), 0, `height ${height} before its top`);
    assert.equal(sectionProgress(1000, 1000, stop), 1, `height ${height} at its top`);
    assert.equal(sectionProgress(5000, 1000, stop), 1, `height ${height} well past`);
  }
});

test('stepIndex splits 0..1 into equal steps and clamps the ends', () => {
  const count = 8;
  for (const [p, expected] of [
    [-0.5, 0],
    [0, 0],
    [1 / count - 1e-9, 0],
    [1 / count, 1],
    [0.5, 4],
    [1 - 1e-9, count - 1],
    [1, count - 1],
    [1.5, count - 1],
  ]) {
    assert.equal(stepIndex(p, count), expected, `p=${p}`);
  }
  const hits = new Array(count).fill(0);
  for (let s = 0; s < 800; s++) hits[stepIndex(s / 800, count)]++;
  assert.deepEqual(hits, new Array(count).fill(100));
});

test('stepIndex with no steps or one step is always 0', () => {
  for (const p of [-1, 0, 0.5, 1, 2]) {
    assert.equal(stepIndex(p, 0), 0, `count 0, p=${p}`);
    assert.equal(stepIndex(p, -3), 0, `count -3, p=${p}`);
    assert.equal(stepIndex(p, 1), 0, `count 1, p=${p}`);
  }
});
