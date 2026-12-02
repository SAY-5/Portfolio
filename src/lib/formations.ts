// Formations for the home scene. Every project is one block; each formation
// gives every block a pose, and the scene blends between two formations as the
// page scrolls. This file has no runtime imports so the tests can load it alone.

// One pose: base point (x, y, z), scale (x, y, z), tilt about X, turn about Y,
// and how lit the cap is (0 to 1). A block grows from its base along its own
// up axis, so changing the height never moves its foot.
export const STRIDE = 9;

export const FORMATIONS = ['slab', 'skyline', 'towers', 'rows', 'ring', 'mark'] as const;
export type FormationKey = (typeof FORMATIONS)[number];

export type FormationCell = {
  col: number;
  row: number;
  height: number;
  lit: boolean;
  category: string;
};

export type Grid = { cols: number; rows: number; cell: number; gap: number };

const HALF_PI = Math.PI / 2;

// Deterministic 0..1 value per block, so a formation looks the same every load.
export function hash01(i: number, salt = 0): number {
  const x = Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function put(
  out: Float32Array,
  i: number,
  bx: number,
  by: number,
  bz: number,
  sx: number,
  sy: number,
  sz: number,
  rx: number,
  ry: number,
  lit: number,
): void {
  const o = i * STRIDE;
  out[o] = bx;
  out[o + 1] = by;
  out[o + 2] = bz;
  out[o + 3] = sx;
  out[o + 4] = sy;
  out[o + 5] = sz;
  out[o + 6] = rx;
  out[o + 7] = ry;
  out[o + 8] = lit;
}

function gridXZ(cell: FormationCell, grid: Grid, spread = 1): [number, number] {
  const x = (cell.col - (grid.cols - 1) / 2) * grid.cell * spread;
  const z = (cell.row - (grid.rows - 1) / 2) * grid.cell * spread;
  return [x, z];
}

// The catalog as a slab: a grid of blocks, selected projects lit.
export function buildSlab(cells: readonly FormationCell[], grid: Grid): Float32Array {
  const out = new Float32Array(cells.length * STRIDE);
  const side = grid.cell - grid.gap;
  cells.forEach((c, i) => {
    const [x, z] = gridXZ(c, grid);
    put(out, i, x, 0, z, side, c.height, side, 0, 0, c.lit ? 1 : 0);
  });
  return out;
}

// The same grid pulled apart and stretched upward, read from street level.
export function buildSkyline(cells: readonly FormationCell[], grid: Grid): Float32Array {
  const out = new Float32Array(cells.length * STRIDE);
  const side = grid.cell - grid.gap;
  cells.forEach((c, i) => {
    const [x, z] = gridXZ(c, grid, 1.28);
    const h = 0.5 + c.height * 2.1 + hash01(i, 1) * 2.6 + (c.lit ? 1.4 : 0);
    put(out, i, x, 0, z, side, h, side, 0, 0, c.lit ? 1 : 0);
  });
  return out;
}

// Selected projects stand up as towers; the rest lie flat as the floor.
export function buildTowers(cells: readonly FormationCell[], grid: Grid): Float32Array {
  const out = new Float32Array(cells.length * STRIDE);
  const side = grid.cell - grid.gap;
  cells.forEach((c, i) => {
    const [x, z] = gridXZ(c, grid, 1.12);
    const h = c.lit ? 2.6 + hash01(i, 2) * 2.2 : 0.07;
    put(out, i, x, 0, z, side, h, side, 0, 0, c.lit ? 1 : 0);
  });
  return out;
}

export type RowsLayout = {
  poses: Float32Array;
  // One anchor per category row (x, y, z): the left end of the row.
  anchors: Float32Array;
  // The matching right end of each row, just past its last block.
  ends: Float32Array;
  // Index of the row each block landed in.
  rowOf: Int16Array;
  step: number;
  pitch: number;
};

// One row of blocks per category, longest first: a bar chart you can count.
export function buildRows(
  cells: readonly FormationCell[],
  categoryOrder: readonly string[],
  opts: { step?: number; pitch?: number; width?: number } = {},
): RowsLayout {
  const step = opts.step ?? 0.56;
  const pitch = opts.pitch ?? 1.42;
  // With no categories given, everything goes in one row.
  if (categoryOrder.length === 0) categoryOrder = [''];
  const out = new Float32Array(cells.length * STRIDE);
  const rowOf = new Int16Array(cells.length).fill(-1);
  const counts = categoryOrder.map(() => 0);
  const longest = Math.max(
    1,
    ...categoryOrder.map((label) => cells.filter((c) => c.category === label).length),
  );
  const width = opts.width ?? (longest - 1) * step;
  const x0 = -width / 2;
  const z0 = -((categoryOrder.length - 1) * pitch) / 2;
  const side = step * 0.74;
  cells.forEach((c, i) => {
    let r = categoryOrder.indexOf(c.category);
    if (r === -1) r = categoryOrder.length - 1;
    const n = counts[r]++;
    rowOf[i] = r;
    put(
      out,
      i,
      x0 + n * step,
      0,
      z0 + r * pitch,
      side,
      0.34 + (c.lit ? 0.5 : 0),
      side,
      0,
      0,
      c.lit ? 1 : 0,
    );
  });
  const anchors = new Float32Array(categoryOrder.length * 3);
  const ends = new Float32Array(categoryOrder.length * 3);
  categoryOrder.forEach((_, r) => {
    anchors[r * 3] = x0 - step;
    anchors[r * 3 + 1] = 0;
    anchors[r * 3 + 2] = z0 + r * pitch;
    ends[r * 3] = x0 + Math.max(0, counts[r]) * step;
    ends[r * 3 + 1] = 0;
    ends[r * 3 + 2] = z0 + r * pitch;
  });
  return { poses: out, anchors, ends, rowOf, step, pitch };
}

// Blocks on the wall of a drum, caps facing out. `phase` turns the drum.
export function buildRing(
  cells: readonly FormationCell[],
  phase: number,
  out: Float32Array = new Float32Array(cells.length * STRIDE),
  opts: { bands?: number; radius?: number } = {},
): Float32Array {
  const bands = opts.bands ?? 5;
  const radius = opts.radius ?? 6.2;
  const perBand = Math.ceil(cells.length / bands);
  const arc = (Math.PI * 2) / perBand;
  const side = Math.min(0.9, radius * arc * 0.8);
  const pitch = side * 1.24;
  cells.forEach((c, i) => {
    const band = Math.floor(i / perBand);
    const slot = i % perBand;
    // Alternate bands turn against each other.
    const dir = band % 2 === 0 ? 1 : -1;
    const a = slot * arc + phase * dir + band * 0.31;
    const x = Math.sin(a) * radius;
    const z = Math.cos(a) * radius;
    const y = 0.9 + band * pitch;
    put(out, i, x, y, z, side, 0.3 + (c.lit ? 0.55 : 0), side, HALF_PI, a, c.lit ? 1 : 0);
  });
  return out;
}

// 7-row pixel glyphs. '#' is a lit pixel.
const GLYPHS: Record<string, readonly string[]> = {
  S: ['.###', '#...', '#...', '.##.', '...#', '...#', '###.'],
  A: ['.##.', '#..#', '#..#', '####', '#..#', '#..#', '#..#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  '-': ['....', '....', '....', '.##.', '....', '....', '....'],
  '5': ['####', '#...', '###.', '...#', '...#', '#..#', '.##.'],
};

export const MARK_ROWS = 7;

// The pixel map for a word: MARK_ROWS strings of equal length.
export function glyphPixels(text: string): string[] {
  const rows = Array.from({ length: MARK_ROWS }, () => '');
  let drawn = 0;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (!g) continue;
    // One blank column between glyphs; unknown characters add nothing.
    for (let r = 0; r < MARK_ROWS; r++) rows[r] += (drawn ? '.' : '') + g[r];
    drawn += 1;
  }
  return rows;
}

// A standing panel of blocks, caps toward the viewer; the lit ones spell the
// mark. The word's pixels are filled first, then the cells nearest the middle,
// so the word is whole for any catalog size and spare cells fall at the edges.
export function buildMark(cells: readonly FormationCell[], text = 'SAY-5'): Float32Array {
  const out = new Float32Array(cells.length * STRIDE);
  const pixels = glyphPixels(text);
  const wordCols = pixels[0].length;
  const cols = Math.max(wordCols, Math.ceil(cells.length / MARK_ROWS));
  const pad = Math.floor((cols - wordCols) / 2);
  const step = 0.92;
  const side = step * 0.84;
  const midCol = pad + (wordCols - 1) / 2;
  const midRow = (MARK_ROWS - 1) / 2;
  const slots: Array<{ col: number; row: number; on: boolean; far: number }> = [];
  for (let row = 0; row < MARK_ROWS; row++) {
    for (let col = 0; col < cols; col++) {
      const wc = col - pad;
      const on = wc >= 0 && wc < wordCols && pixels[row][wc] === '#';
      slots.push({ col, row, on, far: Math.hypot(col - midCol, (row - midRow) * 2) });
    }
  }
  slots.sort(
    (a, b) =>
      Number(b.on) - Number(a.on) || (a.on ? 0 : a.far - b.far) || a.row - b.row || a.col - b.col,
  );
  cells.forEach((_, i) => {
    const slot = slots[i];
    if (!slot) return;
    const x = (slot.col - midCol) * step;
    const y = (MARK_ROWS - 1 - slot.row) * step + 0.6;
    put(out, i, x, y, 0, side, slot.on ? 1.15 : 0.22, side, HALF_PI, 0, slot.on ? 1 : 0);
  });
  return out;
}

export function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// Blend formation `a` into `b`. Each block starts a little later than the one
// before it in `stagger` order and flies an arc, so the swarm re-forms instead
// of every block sliding at once. `spread` is how much of the blend the
// staggering uses (0 = all together).
export function blendPoses(
  out: Float32Array,
  a: Float32Array,
  b: Float32Array,
  t: number,
  stagger: Float32Array,
  spread = 0.45,
): void {
  const n = out.length / STRIDE;
  if (t <= 0) {
    out.set(a);
    return;
  }
  if (t >= 1) {
    out.set(b);
    return;
  }
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE;
    const local = Math.min(1, Math.max(0, (t - stagger[i] * spread) / (1 - spread)));
    const k = easeInOut(local);
    for (let c = 0; c < STRIDE; c++) out[o + c] = a[o + c] + (b[o + c] - a[o + c]) * k;
    const dx = b[o] - a[o];
    const dy = b[o + 1] - a[o + 1];
    const dz = b[o + 2] - a[o + 2];
    const travel = Math.sqrt(dx * dx + dy * dy + dz * dz);
    out[o + 1] += Math.sin(Math.PI * k) * Math.min(2.4, travel * 0.16);
  }
}

export type CameraKey = {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  // Yaw of the whole formation, and how far it sways at rest.
  yaw: number;
  sway: number;
};

// Camera per formation for a wide viewport and for a tall phone one.
export const CAMERA_WIDE: Record<FormationKey, CameraKey> = {
  slab: { position: [0, 15.5, 24], target: [0, 0.4, 0], fov: 30, yaw: -0.42, sway: 0.1 },
  skyline: { position: [-15, 3.4, 15.5], target: [1.5, 3.1, -1.5], fov: 34, yaw: 0, sway: 0.03 },
  towers: { position: [11, 10.5, 21], target: [3.2, 4.6, 0], fov: 30, yaw: -0.3, sway: 0.14 },
  rows: { position: [-2.9, 57.4, 29], target: [-2.9, 0, -1.5], fov: 16, yaw: 0, sway: 0 },
  ring: { position: [-8, 9.5, 26], target: [-8, 3.1, 0], fov: 30, yaw: 0, sway: 0 },
  mark: { position: [0, 1.6, 36], target: [0, -0.9, 0], fov: 30, yaw: 0, sway: 0.04 },
};

export const CAMERA_TALL: Record<FormationKey, CameraKey> = {
  slab: { position: [0, 22, 30], target: [0, 6.2, 0], fov: 34, yaw: -0.42, sway: 0.1 },
  skyline: { position: [-13, 3.6, 17], target: [1, 4.4, -1], fov: 44, yaw: 0, sway: 0.03 },
  towers: { position: [8, 12, 30], target: [0, 7.5, 0], fov: 36, yaw: -0.3, sway: 0.14 },
  rows: { position: [0, 104, 52], target: [0, 0, -6], fov: 16, yaw: 0, sway: 0 },
  ring: { position: [0, 13, 38], target: [0, 5.5, 0], fov: 36, yaw: 0, sway: 0 },
  mark: { position: [0, -4, 90], target: [0, -8.4, 0], fov: 36, yaw: 0, sway: 0.03 },
};

export function lerpCamera(a: CameraKey, b: CameraKey, t: number): CameraKey {
  const m = (x: number, y: number) => x * (1 - t) + y * t;
  return {
    position: [
      m(a.position[0], b.position[0]),
      m(a.position[1], b.position[1]),
      m(a.position[2], b.position[2]),
    ],
    target: [m(a.target[0], b.target[0]), m(a.target[1], b.target[1]), m(a.target[2], b.target[2])],
    fov: m(a.fov, b.fov),
    yaw: m(a.yaw, b.yaw),
    sway: m(a.sway, b.sway),
  };
}
