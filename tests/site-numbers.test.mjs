import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importTypeScript } from './helpers/import-typescript.mjs';

const { parseNumbers, showcaseNames, openSourceFallback } = await importTypeScript('src/data/site.ts');

const VALID = Object.freeze({ mergedPRsElsewhere: 1453, publicReposNotForks: 166, pullsTaken: '2026-12-02' });

test('parseNumbers reads the published numbers.json shape', () => {
  assert.deepEqual(parseNumbers(VALID), { mergedElsewhere: 1453, publicRepos: 166, taken: '2026-12-02' });
  assert.deepEqual(parseNumbers({ ...VALID, mergedPRsElsewhere: 0, publicReposNotForks: 0 }), {
    mergedElsewhere: 0,
    publicRepos: 0,
    taken: '2026-12-02',
  });
});

test('parseNumbers ignores fields it does not use', () => {
  assert.deepEqual(parseNumbers({ ...VALID, openPRs: 12, note: 'extra' }), parseNumbers(VALID));
});

test('parseNumbers rounds fractional counts', () => {
  assert.deepEqual(parseNumbers({ ...VALID, mergedPRsElsewhere: 1452.6, publicReposNotForks: 165.4 }), {
    mergedElsewhere: 1453,
    publicRepos: 165,
    taken: '2026-12-02',
  });
});

test('parseNumbers rejects anything that is not an object', () => {
  for (const raw of [null, undefined, 0, 1453, '', 'numbers', true, [], [1453, 166, '2026-12-02']]) {
    assert.equal(parseNumbers(raw), null, JSON.stringify(raw) ?? String(raw));
  }
});

test('parseNumbers rejects a payload missing any field', () => {
  for (const key of Object.keys(VALID)) {
    const raw = { ...VALID };
    delete raw[key];
    assert.equal(parseNumbers(raw), null, `without ${key}`);
    assert.equal(parseNumbers({ ...VALID, [key]: null }), null, `${key} null`);
  }
});

test('parseNumbers rejects counts that are negative, not finite or not numbers', () => {
  for (const key of ['mergedPRsElsewhere', 'publicReposNotForks']) {
    for (const bad of [-1, -0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '1453', '', true, {}]) {
      assert.equal(parseNumbers({ ...VALID, [key]: bad }), null, `${key} = ${String(bad)}`);
    }
  }
});

test('parseNumbers rejects a date that is not YYYY-MM-DD', () => {
  for (const bad of ['2026-12-2', '26-12-02', '2026/12/02', '12/02/2026', '2026-12-02T00:00:00Z', ' 2026-12-02', '', 20261202]) {
    assert.equal(parseNumbers({ ...VALID, pullsTaken: bad }), null, JSON.stringify(bad));
  }
});

test('parseNumbers rejects dates that are not on the calendar', () => {
  for (const bad of ['2026-13-45', '2026-02-30', '2026-00-10', '2026-04-31', '2025-02-29', '2026-12-00']) {
    assert.equal(parseNumbers({ ...VALID, pullsTaken: bad }), null, bad);
  }
  for (const good of ['2024-02-29', '2026-01-31', '2026-12-31']) {
    assert.equal(parseNumbers({ ...VALID, pullsTaken: good })?.taken, good, good);
  }
});

test('parseNumbers returns zero, not negative zero', () => {
  // JSON.parse('-0') gives -0, which Intl.NumberFormat prints as "-0".
  const parsed = parseNumbers(JSON.parse('{"mergedPRsElsewhere":-0,"publicReposNotForks":-0,"pullsTaken":"2026-12-02"}'));
  assert.ok(Object.is(parsed.mergedElsewhere, 0), `mergedElsewhere is ${Object.is(parsed.mergedElsewhere, -0) ? '-0' : parsed.mergedElsewhere}`);
  assert.ok(Object.is(parsed.publicRepos, 0), `publicRepos is ${Object.is(parsed.publicRepos, -0) ? '-0' : parsed.publicRepos}`);
  assert.ok(Object.is(parseNumbers({ ...VALID, mergedPRsElsewhere: 0.4 }).mergedElsewhere, 0));
});

test('the built-in fallback passes the same validation', () => {
  const raw = {
    mergedPRsElsewhere: openSourceFallback.mergedElsewhere,
    publicReposNotForks: openSourceFallback.publicRepos,
    pullsTaken: openSourceFallback.taken,
  };
  assert.deepEqual(parseNumbers(raw), openSourceFallback);
});

test('showcaseNames lists each project once', () => {
  assert.ok(showcaseNames.length > 0);
  assert.equal(new Set(showcaseNames).size, showcaseNames.length);
});

test('every showcase name is a project in the catalog', async () => {
  // Showcase.tsx drops names it cannot find, so a renamed project would vanish silently.
  const { projects } = await importTypeScript('src/data/projects.ts');
  const names = new Set(projects.map((p) => p.name));
  for (const name of showcaseNames) assert.ok(names.has(name), `${name} is not in projects.ts`);
});
