import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importTypeScript } from './helpers/import-typescript.mjs';

const {
  STRIDE,
  FORMATIONS,
  MARK_ROWS,
  CAMERA_WIDE,
  CAMERA_TALL,
  hash01,
  easeInOut,
  glyphPixels,
  buildSlab,
  buildSkyline,
  buildTowers,
  buildRows,
  buildRing,
  buildMark,
  blendPoses,
  lerpCamera,
} = await importTypeScript('src/lib/formations.ts');

const COLS = 17;
const CATEGORIES = ['Systems', 'Data', 'Machine Learning', 'Tools', 'Security', 'Web'];
// Uneven category sizes, like the real catalog.
const SKEW = [0, 0, 0, 0, 1, 1, 1, 2, 2, 3, 4, 5];

function makeCells(n) {
  return Array.from({ length: n }, (_, i) => ({
    col: i % COLS,
    row: Math.floor(i / COLS),
    height: 0.3 + (i % 10) / 9,
    lit: i % 7 === 3,
    category: CATEGORIES[SKEW[i % SKEW.length]],
  }));
}

function gridFor(n) {
  return { cols: COLS, rows: Math.max(1, Math.ceil(n / COLS)), cell: 1, gap: 0.16 };
}

function pose(poses, i) {
  const o = i * STRIDE;
  return {
    x: poses[o],
    y: poses[o + 1],
    z: poses[o + 2],
    sx: poses[o + 3],
    sy: poses[o + 4],
    sz: poses[o + 5],
    rx: poses[o + 6],
    ry: poses[o + 7],
    lit: poses[o + 8],
  };
}

function near(actual, expected, message, eps = 1e-5) {
  assert.ok(Math.abs(actual - expected) <= eps, `${message}: got ${actual}, expected ${expected}`);
}

const builders = {
  slab: (cells) => buildSlab(cells, gridFor(cells.length)),
  skyline: (cells) => buildSkyline(cells, gridFor(cells.length)),
  towers: (cells) => buildTowers(cells, gridFor(cells.length)),
  rows: (cells) => buildRows(cells, CATEGORIES).poses,
  ring: (cells) => buildRing(cells, 0.7),
  mark: (cells) => buildMark(cells),
};

test('every formation gives every block a finite pose with a positive size', () => {
  for (const key of FORMATIONS) {
    assert.ok(builders[key], `no builder under test for formation ${key}`);
    for (const n of [1, 63, 175, 200]) {
      const poses = builders[key](makeCells(n));
      assert.equal(poses.length, n * STRIDE, `${key} n=${n}`);
      for (let i = 0; i < n; i++) {
        const p = pose(poses, i);
        for (const [channel, v] of Object.entries(p)) {
          assert.ok(Number.isFinite(v), `${key} n=${n} block ${i} ${channel}=${v}`);
        }
        assert.ok(p.sx > 0 && p.sy > 0 && p.sz > 0, `${key} n=${n} block ${i} has no size`);
      }
    }
  }
});

test('every formation but the mark lights exactly the selected projects', () => {
  const cells = makeCells(175);
  for (const key of FORMATIONS.filter((k) => k !== 'mark')) {
    const poses = builders[key](cells);
    cells.forEach((c, i) => assert.equal(pose(poses, i).lit, c.lit ? 1 : 0, `${key} block ${i}`));
  }
});

test('slab puts each block at its own grid slot, centred on the origin', () => {
  const grid = { cols: 5, rows: 3, cell: 1.5, gap: 0.2 };
  const cells = [];
  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col < grid.cols; col++) {
      cells.push({ col, row, height: 0.4 + col * 0.1 + row, lit: (col + row) % 2 === 0, category: 'x' });
    }
  }
  // Block i follows cells[i], whatever order the cells come in.
  cells.reverse();
  const poses = buildSlab(cells, grid);
  cells.forEach((c, i) => {
    const p = pose(poses, i);
    const at = `col ${c.col} row ${c.row}`;
    // Columns 0..4 sit at -3..3 and rows 0..2 at -1.5..1.5.
    near(p.x, (c.col - 2) * 1.5, `${at} x`);
    near(p.z, (c.row - 1) * 1.5, `${at} z`);
    assert.equal(p.y, 0, `${at} y`);
    near(p.sx, 1.3, `${at} width`);
    near(p.sz, 1.3, `${at} depth`);
    near(p.sy, c.height, `${at} height`);
    assert.equal(p.lit, c.lit ? 1 : 0, `${at} lit`);
  });
});

test('slab, skyline and towers stand every block upright on the ground', () => {
  const cells = makeCells(175);
  for (const key of ['slab', 'skyline', 'towers']) {
    const poses = builders[key](cells);
    for (let i = 0; i < cells.length; i++) {
      const p = pose(poses, i);
      assert.equal(p.y, 0, `${key} block ${i} base`);
      assert.equal(p.rx, 0, `${key} block ${i} tilt`);
      assert.equal(p.ry, 0, `${key} block ${i} turn`);
    }
  }
});

test('towers raise every selected project above every other block', () => {
  const cells = makeCells(175);
  const poses = buildTowers(cells, gridFor(175));
  const lit = [];
  const flat = [];
  cells.forEach((c, i) => (c.lit ? lit : flat).push(pose(poses, i).sy));
  assert.ok(lit.length > 0 && flat.length > 0);
  assert.ok(Math.min(...lit) > Math.max(...flat));
});

test('rows puts every block in its category row, one step apart', () => {
  const order = ['Systems', 'Data', 'Empty', 'Machine Learning', 'Tools', 'Security', 'Web'];
  const cells = makeCells(63);
  cells[5] = { ...cells[5], category: 'Unlisted' };
  cells[40] = { ...cells[40], category: 'Unlisted' };
  const opts = { step: 0.44, pitch: 1.7 };
  const { poses, anchors, ends, rowOf, step, pitch } = buildRows(cells, order, opts);
  assert.equal(step, opts.step);
  assert.equal(pitch, opts.pitch);
  assert.equal(anchors.length, order.length * 3);
  assert.equal(ends.length, order.length * 3);

  const last = order.length - 1;
  const xsByRow = order.map(() => []);
  cells.forEach((c, i) => {
    const r = order.includes(c.category) ? order.indexOf(c.category) : last;
    assert.equal(rowOf[i], r, `block ${i} (${c.category}) row`);
    const p = pose(poses, i);
    near(p.z, anchors[r * 3 + 2], `block ${i} z vs row anchor`);
    near(p.z, ends[r * 3 + 2], `block ${i} z vs row end`);
    xsByRow[r].push(p.x);
  });
  assert.equal(rowOf[5], last, 'unknown category goes to the last row');

  xsByRow.forEach((xs, r) => {
    for (const v of [anchors[r * 3], anchors[r * 3 + 1], ends[r * 3], ends[r * 3 + 1]]) {
      assert.ok(Number.isFinite(v), `row ${r} anchor or end is ${v}`);
    }
    if (r > 0) near(anchors[r * 3 + 2] - anchors[(r - 1) * 3 + 2], pitch, `row ${r} pitch`);
    if (!xs.length) return;
    const sorted = [...xs].sort((a, b) => a - b);
    for (let k = 1; k < sorted.length; k++) {
      near(sorted[k] - sorted[k - 1], step, `row ${r} spacing at ${k}`, 1e-4);
    }
    assert.ok(anchors[r * 3] < sorted[0], `row ${r} anchor is left of its first block`);
    assert.ok(ends[r * 3] > sorted.at(-1), `row ${r} end is right of its last block`);
  });

  const longest = xsByRow.reduce((a, b) => (b.length > a.length ? b : a));
  near(Math.min(...longest) + Math.max(...longest), 0, 'longest row is centred on x = 0', 1e-4);
});

test('rows with an empty category order puts every block in one row', () => {
  const cells = makeCells(10);
  const { poses, anchors, ends, rowOf, step } = buildRows(cells, []);
  assert.ok(poses.every(Number.isFinite), 'poses are finite');
  assert.deepEqual([...rowOf], new Array(cells.length).fill(0));
  assert.equal(anchors.length, 3);
  assert.equal(ends.length, 3);
  assert.ok([...anchors, ...ends].every(Number.isFinite), 'anchor and end are finite');
  const xs = cells.map((_, i) => pose(poses, i).x).sort((a, b) => a - b);
  for (let k = 1; k < xs.length; k++) near(xs[k] - xs[k - 1], step, `spacing at ${k}`, 1e-4);
  for (let i = 0; i < cells.length; i++) near(pose(poses, i).z, anchors[2], `block ${i} z`);
  assert.ok(anchors[0] < xs[0] && ends[0] > xs.at(-1));
});

test('buildRing writes every value into the buffer it is given and returns it', () => {
  const cells = makeCells(175);
  const buffer = new Float32Array(cells.length * STRIDE).fill(Number.NaN);
  assert.equal(buildRing(cells, 0.3, buffer), buffer);
  assert.ok(buffer.every(Number.isFinite));
});

test('ring keeps every block on one radius with its cap facing out', () => {
  const cells = makeCells(175);
  for (const opts of [undefined, { radius: 3 }, { radius: 9, bands: 3 }]) {
    const poses = buildRing(cells, 0.4, undefined, opts);
    const radius = Math.hypot(poses[0], poses[2]);
    if (opts?.radius) near(radius, opts.radius, 'radius option', 1e-4);
    for (let i = 0; i < cells.length; i++) {
      const p = pose(poses, i);
      const r = Math.hypot(p.x, p.z);
      near(r, radius, `block ${i} radius`, 1e-4);
      near(Math.sin(p.ry), p.x / r, `block ${i} faces out (x)`, 1e-4);
      near(Math.cos(p.ry), p.z / r, `block ${i} faces out (z)`, 1e-4);
    }
  }
});

test('ring phase turns the drum, alternate bands in opposite directions', () => {
  const cells = makeCells(175);
  const before = buildRing(cells, 0);
  const after = buildRing(cells, 0.5);
  const turnByBand = new Map();
  for (let i = 0; i < cells.length; i++) {
    const a = pose(before, i);
    const b = pose(after, i);
    near(b.y, a.y, `block ${i} keeps its band`);
    near(Math.hypot(b.x, b.z), Math.hypot(a.x, a.z), `block ${i} keeps its radius`, 1e-4);
    const turn = Math.atan2(Math.sin(b.ry - a.ry), Math.cos(b.ry - a.ry));
    near(Math.abs(turn), 0.5, `block ${i} turn`, 1e-4);
    const band = a.y.toFixed(3);
    const signs = turnByBand.get(band) ?? new Set();
    signs.add(Math.sign(turn));
    turnByBand.set(band, signs);
  }
  const bands = [...turnByBand.keys()].sort((p, q) => Number(p) - Number(q));
  assert.ok(bands.length >= 2, 'more than one band');
  bands.forEach((band, k) => {
    const signs = [...turnByBand.get(band)];
    assert.equal(signs.length, 1, `band ${k} turns one way`);
    if (k > 0) assert.equal(signs[0], -[...turnByBand.get(bands[k - 1])][0], `band ${k} vs ${k - 1}`);
  });
});

const WORD = glyphPixels('SAY-5');
const WORD_PIXELS = [...WORD.join('')].filter((ch) => ch === '#').length;

const slotKey = (p) => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`;

function litPoses(poses) {
  const lit = [];
  for (let i = 0; i < poses.length / STRIDE; i++) {
    const p = pose(poses, i);
    if (p.lit === 1) lit.push(p);
  }
  return lit;
}

// The word's pixel map trimmed to the box around its '#' pixels.
function inkBox(rows) {
  const ink = [];
  rows.forEach((line, r) => [...line].forEach((ch, c) => ch === '#' && ink.push([r, c])));
  const rs = ink.map(([r]) => r);
  const cs = ink.map(([, c]) => c);
  const [c0, c1] = [Math.min(...cs), Math.max(...cs)];
  return rows.slice(Math.min(...rs), Math.max(...rs) + 1).map((line) => line.slice(c0, c1 + 1));
}

// Redraws the lit blocks as a pixel map with the given number of rows and columns.
function drawLit(lit, rows, cols) {
  const xs = lit.map((p) => p.x);
  const ys = lit.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const dx = (maxX - minX) / (cols - 1);
  const dy = (maxY - minY) / (rows - 1);
  const map = Array.from({ length: rows }, () => Array(cols).fill('.'));
  for (const p of lit) map[Math.round((maxY - p.y) / dy)][Math.round((p.x - minX) / dx)] = '#';
  return map.map((line) => line.join(''));
}

test('mark lights one block per word pixel and never stacks two blocks', () => {
  for (let n = 0; n <= 210; n++) {
    const poses = buildMark(makeCells(n));
    const slots = new Set();
    let lit = 0;
    for (let i = 0; i < n; i++) {
      const p = pose(poses, i);
      assert.ok(p.lit === 0 || p.lit === 1, `n=${n} block ${i} lit=${p.lit}`);
      lit += p.lit;
      const key = slotKey(p);
      assert.ok(!slots.has(key), `n=${n} block ${i} shares slot ${key}`);
      slots.add(key);
    }
    assert.equal(lit, Math.min(n, WORD_PIXELS), `n=${n} lit blocks`);
  }
});

test('mark spells the whole word in the same place for any catalog size', () => {
  const expected = inkBox(WORD);
  const reference = new Set(litPoses(buildMark(makeCells(175))).map(slotKey));
  for (const n of [WORD_PIXELS, 63, 100, 175, 176, 200]) {
    const lit = litPoses(buildMark(makeCells(n)));
    assert.deepEqual(drawLit(lit, expected.length, expected[0].length), expected, `n=${n}`);
    assert.deepEqual(new Set(lit.map(slotKey)), reference, `n=${n} word moved`);
  }
  for (const n of [1, 10, WORD_PIXELS - 1]) {
    const lit = litPoses(buildMark(makeCells(n)));
    assert.equal(lit.length, n);
    for (const p of lit) assert.ok(reference.has(slotKey(p)), `n=${n} lit block off the word`);
  }
});

test('mark with no known glyphs lights nothing and stays finite', () => {
  for (const text of ['', '???', 'say']) {
    const poses = buildMark(makeCells(63), text);
    assert.ok(poses.every(Number.isFinite), `text ${JSON.stringify(text)}`);
    assert.equal(litPoses(poses).length, 0, `text ${JSON.stringify(text)}`);
  }
});

test('glyphPixels gives MARK_ROWS rows of one width, glyphs one column apart', () => {
  for (const text of ['SAY-5', 'S', '5-5', '']) {
    const rows = glyphPixels(text);
    assert.equal(rows.length, MARK_ROWS, text);
    assert.ok(rows.every((r) => r.length === rows[0].length), `${text} rows differ in width`);
    assert.match(rows.join(''), /^[#.]*$/);
  }
  const width = (text) => glyphPixels(text)[0].length;
  const glyphs = [...'SAY-5'];
  assert.equal(width('SAY-5'), glyphs.reduce((sum, ch) => sum + width(ch), 0) + glyphs.length - 1);
  assert.deepEqual(glyphPixels(''), Array(MARK_ROWS).fill(''));
});

test('glyphPixels skips unknown characters wherever they are', () => {
  for (const text of ['?SA', '??SA', 'S?A', 'S A', 'SA!', '?S?A?']) {
    assert.deepEqual(glyphPixels(text), glyphPixels('SA'), JSON.stringify(text));
  }
  assert.deepEqual(glyphPixels('s'), glyphPixels(''));
  assert.deepEqual(glyphPixels('?'), glyphPixels(''));
});

test('mark keeps the word centred when the text starts with an unknown character', () => {
  const cells = makeCells(175);
  const plain = new Set(litPoses(buildMark(cells, 'SAY-5')).map(slotKey));
  const padded = new Set(litPoses(buildMark(cells, ' SAY-5')).map(slotKey));
  assert.deepEqual(padded, plain);
});

const blendCells = makeCells(63);
const slab = buildSlab(blendCells, gridFor(63));
const mark = buildMark(blendCells);
const sceneStagger = (n) => Float32Array.from({ length: n }, (_, i) => hash01(i, 7));

test('blendPoses copies a at t <= 0 and b at t >= 1', () => {
  for (const [t, expected] of [[0, slab], [-0.5, slab], [1, mark], [1.5, mark]]) {
    const out = new Float32Array(slab.length).fill(Number.NaN);
    blendPoses(out, slab, mark, t, sceneStagger(63));
    assert.deepEqual(out, expected, `t=${t}`);
  }
});

test('blendPoses with no stagger moves each block by one fraction and lifts it on an arc', () => {
  const a = slab;
  const b = mark.slice();
  // Block 0 has nowhere to go.
  b.set(a.subarray(0, STRIDE), 0);
  for (const t of [0.25, 0.5, 0.75]) {
    const out = new Float32Array(a.length);
    blendPoses(out, a, b, t, new Float32Array(63), 0);
    for (let i = 0; i < 63; i++) {
      const o = i * STRIDE;
      const at = `t=${t} block ${i}`;
      const fractions = [];
      for (let c = 0; c < STRIDE; c++) {
        if (c === 1) continue;
        const v = out[o + c];
        if (a[o + c] === b[o + c]) {
          assert.equal(v, a[o + c], `${at} channel ${c} should not move`);
          continue;
        }
        const [lo, hi] = [Math.min(a[o + c], b[o + c]), Math.max(a[o + c], b[o + c])];
        assert.ok(v > lo && v < hi, `${at} channel ${c}=${v} outside (${lo}, ${hi})`);
        if (hi - lo > 0.05) fractions.push((v - a[o + c]) / (b[o + c] - a[o + c]));
      }
      const y = out[o + 1];
      assert.ok(Number.isFinite(y), `${at} y`);
      if (i === 0) {
        assert.equal(y, a[o + 1], `${at} still block bobbed`);
        continue;
      }
      assert.ok(fractions.length > 0, `${at} fixture block does not move`);
      for (const f of fractions) near(f, fractions[0], `${at} channels out of step`, 1e-3);
      const chord = a[o + 1] + (b[o + 1] - a[o + 1]) * fractions[0];
      assert.ok(y >= chord - 1e-4, `${at} y ${y} below the straight path ${chord}`);
      const travel = Math.hypot(b[o] - a[o], b[o + 1] - a[o + 1], b[o + 2] - a[o + 2]);
      if (travel > 0.5) assert.ok(y > chord, `${at} y ${y} has no arc over ${chord}`);
    }
  }
});

test('blendPoses starts blocks in stagger order and lands them all by t = 1', () => {
  const a = new Float32Array(3 * STRIDE);
  const b = new Float32Array(3 * STRIDE);
  for (let i = 0; i < 3; i++) {
    a.set([0, 0, 0, 1, 1, 1, 0, 0, 0], i * STRIDE);
    b.set([10, 0, 0, 1, 1, 1, 0, 0, 1], i * STRIDE);
  }
  const stagger = Float32Array.of(0, 0.5, 1);
  const out = new Float32Array(a.length);
  const x = (i) => out[i * STRIDE];

  blendPoses(out, a, b, 0.3, stagger, 0.45);
  assert.ok(x(0) > x(1), 'first block leads');
  assert.ok(x(1) > x(2), 'middle block is ahead of the last');
  assert.equal(x(2), 0, 'last block has not left');

  blendPoses(out, a, b, 0.99, stagger, 0.45);
  for (let i = 0; i < 3; i++) assert.ok(x(i) > 9.9, `block ${i} at ${x(i)} just before t = 1`);
});

test('blendPoses has no jumps from t = 0 to t = 1 with the scene stagger', () => {
  const cells = makeCells(175);
  const a = buildSlab(cells, gridFor(175));
  const b = buildMark(cells);
  const stagger = sceneStagger(175);
  const prev = new Float32Array(a.length);
  const out = new Float32Array(a.length);
  blendPoses(prev, a, b, 0, stagger);
  const steps = 2000;
  for (let s = 1; s <= steps; s++) {
    blendPoses(out, a, b, s / steps, stagger);
    let worst = 0;
    for (let j = 0; j < out.length; j++) worst = Math.max(worst, Math.abs(out[j] - prev[j]));
    assert.ok(worst < 0.25, `jump of ${worst} at t=${s / steps}`);
    prev.set(out);
  }
});

test('hash01 is deterministic, in [0, 1) and spread across the range', () => {
  for (let salt = 0; salt < 16; salt++) {
    let below = 0;
    let min = 1;
    let max = 0;
    for (let i = 0; i < 2000; i++) {
      const v = hash01(i, salt);
      assert.ok(v >= 0 && v < 1, `hash01(${i}, ${salt}) = ${v}`);
      assert.equal(hash01(i, salt), v);
      if (v < 0.5) below++;
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    assert.ok(below > 800 && below < 1200, `salt ${salt}: ${below} of 2000 below 0.5`);
    assert.ok(min < 0.01 && max > 0.99, `salt ${salt}: range ${min}..${max}`);
  }
  let same = 0;
  for (let i = 0; i < 2000; i++) if (hash01(i, 1) === hash01(i, 2)) same++;
  assert.equal(same, 0, 'salts give different values');
});

test('easeInOut runs from 0 to 1, symmetric and never backwards', () => {
  assert.equal(easeInOut(0), 0);
  assert.equal(easeInOut(0.5), 0.5);
  assert.equal(easeInOut(1), 1);
  let prev = 0;
  for (let s = 1; s <= 1000; s++) {
    const t = s / 1000;
    const v = easeInOut(t);
    assert.ok(v >= prev, `easeInOut(${t}) went backwards`);
    near(v + easeInOut(1 - t), 1, `symmetry at ${t}`, 1e-12);
    prev = v;
  }
});

test('lerpCamera returns the endpoints exactly at 0 and 1 and the midpoint at 0.5', () => {
  const flat = (cam) => [...cam.position, ...cam.target, cam.fov, cam.yaw, cam.sway];
  // The scene mixes wide with tall and one formation with the next, so check every pair.
  const cameras = [...Object.values(CAMERA_WIDE), ...Object.values(CAMERA_TALL)];
  for (const a of cameras) {
    for (const b of cameras) {
      assert.deepEqual(lerpCamera(a, b, 0), a);
      assert.deepEqual(lerpCamera(a, b, 1), b);
      const [fa, fb] = [flat(a), flat(b)];
      flat(lerpCamera(a, b, 0.5)).forEach((v, j) => near(v, (fa[j] + fb[j]) / 2, `t=0.5 value ${j}`, 1e-9));
    }
  }
});

test('CAMERA_WIDE and CAMERA_TALL have a usable camera for every formation', () => {
  for (const [name, table] of [['CAMERA_WIDE', CAMERA_WIDE], ['CAMERA_TALL', CAMERA_TALL]]) {
    assert.deepEqual(Object.keys(table).sort(), [...FORMATIONS].sort(), name);
    for (const key of FORMATIONS) {
      const cam = table[key];
      const at = `${name}.${key}`;
      assert.equal(cam.position.length, 3, at);
      assert.equal(cam.target.length, 3, at);
      for (const v of [...cam.position, ...cam.target, cam.yaw, cam.sway]) {
        assert.ok(Number.isFinite(v), `${at} has ${v}`);
      }
      assert.ok(cam.fov > 0 && cam.fov < 180, `${at} fov ${cam.fov}`);
      const dist = Math.hypot(...cam.position.map((v, j) => v - cam.target[j]));
      assert.ok(dist > 0, `${at} camera sits on its target`);
    }
  }
});
