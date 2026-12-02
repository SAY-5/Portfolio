import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { importTypeScript } from './helpers/import-typescript.mjs';

const { NUMBERS_URL, openSourceFallback, showcaseNames } = await importTypeScript('src/data/site.ts');
const { projects } = await importTypeScript('src/data/projects.ts');

const executablePath = process.env.CHROME_PATH || (
  process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : '/usr/bin/google-chrome'
);
let server;
let browser;
let origin;

before(async () => {
  assert.ok(existsSync(executablePath), `Chrome is required at ${executablePath}; set CHROME_PATH to an existing binary`);
  server = await preview({
    configFile: false,
    preview: { host: '127.0.0.1', port: 0, strictPort: true },
  });
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  // launch() creates its own temporary profile; never connect to a personal browser.
  browser = await chromium.launch({ executablePath, headless: true });
});

after(async () => {
  try {
    await browser?.close();
  } finally {
    if (server) await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
  }
});

const fmt = new Intl.NumberFormat('en-US');
const CORS = { 'access-control-allow-origin': '*' };
const numbersResponse = (status, body) => (route) => route.fulfill({ status, headers: CORS, contentType: 'application/json', body });

// numbers.json is always answered locally, so no test reaches the network for it.
async function withPage(width, run, { numbers = numbersResponse(404, '') } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
  await context.route(NUMBERS_URL, numbers);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await run(page);
    assert.deepEqual(errors, [], 'page execution must not raise errors');
  } finally {
    await context.close();
  }
}

async function openHome(page) {
  await page.goto(`${origin}/`);
  await page.locator('.home').waitFor();
  assert.equal(await page.locator('.home').getAttribute('class'), 'home home--static');
  // The progress bar is drawn from an effect committed with the app's key listener,
  // so once it has a frame the keyboard shortcuts are live.
  await page.waitForFunction(() => document.querySelector('.home__progress > span')?.style.transform.startsWith('scaleX('));
}

// Measured after web fonts settle, since they change text widths.
const noHorizontalOverflow = (page) => page.evaluate(async () => {
  await document.fonts.ready;
  return document.documentElement.scrollWidth <= innerWidth;
});

// Waits for fonts and the title's entrance, then checks every word lies inside its mask and the viewport.
async function titleWordsInView(page) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForFunction(() => {
    const spans = [...document.querySelectorAll('.hero__title .mask > span')];
    return spans.length > 0 && spans.every((s) => new DOMMatrix(getComputedStyle(s).transform).m42 === 0);
  });
  return page.locator('.hero__title .mask > span').evaluateAll((spans) => spans.map((span) => {
    const range = document.createRange();
    range.selectNodeContents(span);
    const text = range.getBoundingClientRect();
    const mask = span.parentElement.getBoundingClientRect();
    return {
      word: span.textContent,
      inside: text.left >= Math.max(0, mask.left) - 1 && text.right <= Math.min(innerWidth, mask.right) + 1,
    };
  }));
}

test('home renders every section without motion at 1280px', async () => {
  await withPage(1280, async (page) => {
    await openHome(page);
    assert.equal(await page.locator('.scene').count(), 0, 'no WebGL scene');
    assert.equal(await page.locator('.boot').count(), 0, 'no boot overlay');
    assert.equal(await page.locator('.showcase--pinned, .catalog--pinned').count(), 0, 'nothing pins');

    const h1 = page.locator('h1');
    assert.equal(await h1.count(), 1);
    assert.match(await h1.innerText(), /infrastructure/);
    for (const name of ['Selected work', 'By category', 'Open source']) {
      assert.equal(await page.getByRole('heading', { name, exact: true }).count(), 1, name);
    }

    const opacities = await page.locator('.statement__text span').evaluateAll((spans) => spans.map((s) => getComputedStyle(s).opacity));
    assert.ok(opacities.length > 10, 'statement is split into words');
    assert.deepEqual([...new Set(opacities)], ['1'], 'every statement word is fully visible');

    const cards = await page.locator('.showcase__card').evaluateAll((els) => els.map((el) => el.dataset.project));
    assert.deepEqual(cards, showcaseNames);
    const openLinks = await page.locator('.showcase__card .showcase__actions a').evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    assert.deepEqual(openLinks, showcaseNames.map((name) => `/p/${name}`));

    const total = Number(await page.locator('.hero__count').innerText());
    assert.equal(total, projects.length);
    const categories = new Set(projects.map((p) => p.category));
    const counts = (await page.locator('.catalog .spread__row .spread__count').allInnerTexts()).map(Number);
    assert.equal(await page.locator('.catalog .spread__row').count(), categories.size);
    assert.equal(counts.length, categories.size);
    assert.equal(counts.reduce((sum, n) => sum + n, 0), total, 'category counts add up to the hero count');

    const closing = page.locator('.closing');
    assert.equal(await closing.locator('a[href^="mailto:"]').count(), 1, 'email link');
    assert.equal(await closing.locator('a[href^="https://www.linkedin.com/"]').count(), 1, 'LinkedIn link');
    assert.equal(await closing.locator('a[href="https://github.com/SAY-5"]').count(), 1, 'GitHub link');

    for (const { word, inside } of await titleWordsInView(page)) assert.ok(inside, `"${word}" is clipped`);
    assert.equal(await noHorizontalOverflow(page), true, 'home must not overflow horizontally');
  });
});

test('home fits a 390px phone', async () => {
  await withPage(390, async (page) => {
    await openHome(page);
    assert.equal(await page.locator('h1').isVisible(), true);
    for (const { word, inside } of await titleWordsInView(page)) assert.ok(inside, `"${word}" is clipped`);
    assert.equal(await noHorizontalOverflow(page), true, 'home must not overflow horizontally');
  });
});

test('command palette opens from the keyboard and the header, searches and navigates', async () => {
  await withPage(1280, async (page) => {
    await openHome(page);
    const dialog = page.locator('dialog.palette');
    const input = dialog.getByRole('combobox', { name: 'Search projects' });
    const waitOpen = (open) => page.waitForFunction((want) => document.querySelector('dialog.palette')?.open === want, open);
    const inputFocused = () => input.evaluate((el) => el === document.activeElement);

    for (const keys of ['Control+k', 'Meta+k']) {
      await page.keyboard.press(keys);
      await waitOpen(true);
      assert.equal(await inputFocused(), true, `${keys} puts focus in the input`);
      await input.fill('kafka');
      await page.keyboard.press('Escape');
      // The dialog's close event, which clears the query, fires a task after it closes.
      await page.waitForFunction(() => {
        const dialog = document.querySelector('dialog.palette');
        return !dialog.open && dialog.querySelector('input').value === '';
      });
      assert.equal(new URL(page.url()).pathname, '/', 'Escape does not navigate');
    }

    await page.getByRole('button', { name: 'Search projects', exact: true }).click();
    await waitOpen(true);
    assert.equal(await inputFocused(), true);
    assert.equal(await input.inputValue(), '');

    await input.fill('kafka');
    const options = dialog.getByRole('option');
    // The best match comes first and mentions Kafka.
    await page.waitForFunction(() => document.querySelector('dialog.palette [role="option"]')?.textContent.includes('Kafka'));
    assert.ok(await options.count() >= 2);
    const selected = () => options.evaluateAll((els) => els.findIndex((el) => el.getAttribute('aria-selected') === 'true'));
    assert.equal(await selected(), 0);
    await page.keyboard.press('ArrowDown');
    assert.equal(await selected(), 1);
    const id = await options.nth(1).getAttribute('id');
    assert.match(id, /^palette-p:/);
    assert.equal(await input.getAttribute('aria-activedescendant'), id);

    await page.keyboard.press('Enter');
    const name = id.slice('palette-p:'.length);
    await page.waitForURL((url) => url.pathname === `/p/${name}`);
    await waitOpen(false);
  });
});

test('the largest category row opens that category in the index', async () => {
  await withPage(1280, async (page) => {
    await openHome(page);
    const rows = page.locator('.catalog .spread__row');
    await rows.first().waitFor();
    const buckets = await rows.evaluateAll((els) => els.map((el) => ({
      label: el.querySelector('.spread__name').textContent,
      count: Number(el.querySelector('.spread__count').textContent),
    })));
    const largest = buckets.reduce((best, b) => (b.count > best.count ? b : best));
    assert.equal(largest.count, projects.filter((p) => p.category === largest.label).length);
    await rows.nth(buckets.indexOf(largest)).click();
    await page.waitForURL((url) => url.pathname === '/work');
    assert.equal(new URL(page.url()).search, `?c=${encodeURIComponent(largest.label)}`);
    await page.waitForFunction((n) => document.querySelectorAll('.rows .row').length === n, largest.count);
    assert.equal(await page.locator('.rows .row').count(), largest.count);
  });
});

test('Run the demo opens the theater for the first showcase project', async () => {
  await withPage(1280, async (page) => {
    await openHome(page);
    const first = page.locator('.showcase__card').first();
    assert.equal(await first.getAttribute('data-project'), showcaseNames[0]);
    const title = projects.find((p) => p.name === showcaseNames[0]).title;
    await first.locator('.showcase__actions').getByRole('button', { name: 'Run the demo', exact: true }).click();
    const theater = page.locator('dialog.theater');
    await page.waitForFunction(() => document.querySelector('dialog.theater')?.open === true);
    assert.equal(await theater.locator('.theater__title').innerText(), title);
    assert.equal(await theater.getAttribute('aria-label'), `${title} demo`);
    await theater.getByRole('button', { name: 'Close', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('dialog.theater')?.open === false);
    assert.equal(new URL(page.url()).pathname, '/');
  });
});

// The figure is drawn twice: digits that count up for the eye, and the final
// value for assistive technology.
const figureShown = (page) => page.locator('.oss__figure-num [aria-hidden="true"]').innerText();
const figureRead = (page) => page.locator('.oss__figure-num .visually-hidden').innerText();
const today = () => new Date().toISOString().slice(0, 10);

test('open source figures come from numbers.json when it is valid and newer', async () => {
  const taken = today();
  const body = JSON.stringify({ mergedPRsElsewhere: 2000, publicReposNotForks: 170, pullsTaken: taken });
  await withPage(1280, async (page) => {
    await openHome(page);
    await page.waitForFunction(() => document.querySelector('.oss__figure-num .visually-hidden')?.textContent === '2,000');
    assert.equal(await figureRead(page), '2,000');
    assert.equal(await figureShown(page), '2,000');
    assert.equal(await page.locator('.oss__stats li').first().locator('b').innerText(), '170');
    assert.match(await page.locator('.oss__note').innerText(), new RegExp(`on ${taken}\\.$`));
  }, { numbers: numbersResponse(200, body) });
});

for (const [label, status, body] of [
  ['a server error', 500, '{}'],
  ['invalid JSON', 200, '{"mergedPRsElsewhere": 2000,'],
  ['figures older than the built-in ones', 200, JSON.stringify({ mergedPRsElsewhere: 2000, publicReposNotForks: 170, pullsTaken: '2000-01-01' })],
  ['figures dated in the far future', 200, JSON.stringify({ mergedPRsElsewhere: 2000, publicReposNotForks: 170, pullsTaken: '2099-01-01' })],
  ['a count far beyond anything real', 200, JSON.stringify({ mergedPRsElsewhere: 1e21, publicReposNotForks: 170, pullsTaken: today() })],
]) {
  test(`open source figures keep the built-in fallback on ${label}`, async () => {
    await withPage(1280, async (page) => {
      const answered = page.waitForEvent('requestfinished', { predicate: (request) => request.url() === NUMBERS_URL });
      await openHome(page);
      await answered;
      // Give the fetch chain time to settle after the response arrives.
      await page.waitForTimeout(300);
      const merged = fmt.format(openSourceFallback.mergedElsewhere);
      assert.equal(await figureShown(page), merged);
      assert.equal(await figureRead(page), merged);
      assert.equal(await page.locator('.oss__stats li').first().locator('b').innerText(), fmt.format(openSourceFallback.publicRepos));
      assert.match(await page.locator('.oss__note').innerText(), new RegExp(`on ${openSourceFallback.taken}\\.$`));
    }, { numbers: numbersResponse(status, body) });
  });
}
