import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importTypeScript } from './helpers/import-typescript.mjs';

const { paletteScore, searchPalette } = await importTypeScript('src/lib/paletteSearch.ts');

function project(name, title, extra = {}) {
  return {
    name,
    title,
    tagline: 'Plain tagline',
    category: 'Misc',
    language: 'Go',
    stack: ['Postgres'],
    ...extra,
  };
}

// One project per match level for the query 'flow', best first.
const LADDER = [
  project('flow', 'Flow'),
  project('deck', 'Flowdeck Workflow Engine'),
  project('chart', 'Visual Flowchart Builder'),
  project('flowgate', 'Request Router'),
  project('guard', 'Overflow Guard'),
  project('cashflowd', 'Treasury Planner'),
  project('runner', 'Pipeline Runner', { tagline: 'Runs data flow graphs' }),
];
const NO_MATCH = project('nothing', 'Nothing Here');

test('paletteScore ranks the match levels in order', () => {
  assert.deepEqual(
    LADDER.map((p) => paletteScore(p, 'flow')),
    [0, 1, 2, 3, 4, 5, 6],
  );
  assert.equal(paletteScore(NO_MATCH, 'flow'), -1);
});

test('paletteScore treats an exact name like an exact title', () => {
  assert.equal(paletteScore(project('ledgermesh', 'Ledger Mesh Service'), 'ledgermesh'), 0);
  assert.equal(paletteScore(project('ledgermesh', 'Ledger Mesh Service'), 'Ledger Mesh Service'), 0);
});

test('paletteScore searches tagline, language, category and every stack entry', () => {
  const p = project('svc', 'Service', {
    tagline: 'Double entry accounting',
    language: 'Rust',
    category: 'Data Systems',
    stack: ['Postgres', 'Kafka'],
  });
  for (const query of ['accounting', 'rust', 'data systems', 'postgres', 'kafka']) {
    assert.equal(paletteScore(p, query), 6, query);
  }
});

test('paletteScore ignores case and surrounding whitespace in the query', () => {
  for (const query of ['FLOWGATE', '  flowgate  ', '\tFlowGate\n']) {
    assert.equal(paletteScore(LADDER[3], query), 0, JSON.stringify(query));
  }
});

test('paletteScore matches special characters literally', () => {
  const p = project('cpp-kit', 'Kit (C++)', { stack: ['C++', 'CMake'] });
  assert.equal(paletteScore(p, 'c++'), 4);
  assert.equal(paletteScore(p, '(c++)'), 2);
  assert.equal(paletteScore(p, 'cmake'), 6);
  for (const query of ['[', '.*', 'c#', "' or 1=1"]) assert.equal(paletteScore(p, query), -1, query);
  assert.equal(paletteScore(project('cafe', 'Café Menu'), 'CAFÉ'), 1);
});

test('searchPalette returns matches best first and drops the rest', () => {
  const shuffled = [LADDER[4], NO_MATCH, LADDER[6], LADDER[0], LADDER[2], LADDER[5], LADDER[1], LADDER[3]];
  assert.deepEqual(searchPalette(shuffled, 'flow'), LADDER);
  assert.deepEqual(searchPalette([NO_MATCH], 'flow'), []);
});

test('searchPalette with an empty or blank query keeps every item in order', () => {
  const list = [...LADDER, NO_MATCH];
  for (const query of ['', '   ', '\n\t']) {
    assert.deepEqual(searchPalette(list, query), list, JSON.stringify(query));
  }
});

test('searchPalette keeps input order between equal scores', () => {
  const list = Array.from({ length: 60 }, (_, i) =>
    i % 3 === 0 ? project(`flow${i}`, `Flow ${i}`) : project(`other${i}`, `Other ${i}`, { tagline: 'flow' }),
  );
  const result = searchPalette(list, 'flow', 100);
  const prefix = list.filter((_, i) => i % 3 === 0);
  const rest = list.filter((_, i) => i % 3 !== 0);
  assert.deepEqual(result, [...prefix, ...rest]);
});

test('searchPalette respects the limit and defaults to 40', () => {
  const list = Array.from({ length: 100 }, (_, i) => project(`p${i}`, `Project ${i}`));
  assert.equal(searchPalette(list, '').length, 40);
  assert.deepEqual(searchPalette(list, '', 3), list.slice(0, 3));
  assert.deepEqual(searchPalette(list, 'project', 0), []);
  assert.deepEqual(searchPalette(LADDER, 'flow', 2), LADDER.slice(0, 2));
  assert.deepEqual(searchPalette(LADDER, 'flow', Number.POSITIVE_INFINITY), LADDER);
});

test('searchPalette with a negative limit returns nothing', () => {
  for (const limit of [-1, -5, Number.NEGATIVE_INFINITY]) {
    assert.deepEqual(searchPalette(LADDER, 'flow', limit), [], `limit ${limit}`);
    assert.deepEqual(searchPalette(LADDER, '', limit), [], `blank query, limit ${limit}`);
  }
});

test('searchPalette returns the original objects and leaves the input alone', () => {
  const full = LADDER.map((p, i) => ({ ...p, number: i + 1 }));
  const before = [...full];
  const result = searchPalette(full, 'flow');
  result.forEach((item, i) => assert.equal(item, full[i]));
  assert.equal(result[3].number, 4);
  assert.deepEqual(full, before);
});
