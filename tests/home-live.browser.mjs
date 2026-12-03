import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { importTypeScript } from './helpers/import-typescript.mjs';

const { NUMBERS_URL, showcaseNames } = await importTypeScript('src/data/site.ts');
const { projects } = await importTypeScript('src/data/projects.ts');
const { showcaseMedia } = await importTypeScript('src/data/showcaseMedia.ts');

const executablePath = process.env.CHROME_PATH || (
  process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : '/usr/bin/google-chrome'
);
// Software WebGL 2, so the scene runs without a GPU.
const GL_FLAGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const LIVE_WAIT_MS = 20000;
// Software rendering draws a few frames a second, so scene-driven changes take a while.
const SLOW_MS = 60000;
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
  browser = await chromium.launch({ executablePath, headless: true, args: GL_FLAGS });
});

after(async () => {
  try {
    await browser?.close();
  } finally {
    if (server) await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
  }
});

// Runs in the page: notes whether the first-visit overlay ever appeared.
function watchBoot() {
  window.__bootSeen = false;
  new MutationObserver((_, observer) => {
    if (!document.querySelector('.boot')) return;
    window.__bootSeen = true;
    observer.disconnect();
  }).observe(document, { childList: true, subtree: true });
}

// Opens the home page with motion allowed. Skips the test when the scene cannot
// run here; fails it when the page raised errors on the way.
async function withLivePage(t, run, { firstVisit = false, viewport = { width: 1280, height: 1000 } } = {}) {
  const context = await browser.newContext({ viewport });
  await context.route(NUMBERS_URL, (route) => route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' }));
  await context.addInitScript(firstVisit ? watchBoot : () => sessionStorage.setItem('say5:booted', '1'));
  const page = await context.newPage();
  page.setDefaultTimeout(SLOW_MS);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto(`${origin}/`);
    // Settles live once the scene draws, or static (no WebGL 2, or the scene gave up).
    const live = await page
      .waitForFunction(() => {
        if (document.querySelector('.home.home--live > .scene[data-ready="true"]')) return 'live';
        return document.querySelector('.home.home--static') ? 'static' : null;
      }, undefined, { timeout: LIVE_WAIT_MS })
      .then((handle) => handle.jsonValue(), () => 'timeout')
      .then((mode) => mode === 'live');
    if (!live) {
      assert.deepEqual(errors, [], 'page execution must not raise errors');
      const webgl2 = await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')));
      t.skip(webgl2 ? `the scene did not draw within ${LIVE_WAIT_MS / 1000} s in this browser` : 'WebGL 2 is not available in this browser');
      return;
    }
    await run(page);
    assert.deepEqual(errors, [], 'page execution must not raise errors');
  } finally {
    await context.close();
  }
}

// Instant jump, so the smooth scroller does not ease towards it.
const scrollToY = (page, y) => page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
const sectionBox = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  return { top: el.getBoundingClientRect().top + window.scrollY, height: el.offsetHeight, vh: window.innerHeight };
}, selector);

test('the boot overlay shows on a first visit and is gone once the scene is ready', async (t) => {
  await withLivePage(t, async (page) => {
    assert.equal(await page.evaluate(() => window.__bootSeen), true, 'overlay appeared');
    await page.waitForFunction(() => !document.querySelector('.boot'));
    await page.waitForFunction(() => document.querySelector('.home')?.dataset.entered === 'true');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('say5:booted')), '1');

    await page.reload();
    await page.locator('.home').waitFor();
    assert.equal(await page.locator('.boot').count(), 0, 'no overlay on the next load');
    assert.equal(await page.locator('.home').getAttribute('data-entered'), 'true');
  }, { firstVisit: true });
});

test('the Solid / Wire switch exposes which view is on', async (t) => {
  await withLivePage(t, async (page) => {
    const view = page.locator('.hero__view');
    assert.equal(await view.count(), 1);
    const solid = view.getByRole('button', { name: 'Solid', exact: true });
    const wire = view.getByRole('button', { name: 'Wire', exact: true });
    const state = async () => [await solid.getAttribute('aria-pressed'), await wire.getAttribute('aria-pressed')];
    assert.deepEqual(await state(), ['true', 'false']);
    await wire.click();
    await page.waitForFunction(() => document.querySelectorAll('.hero__view [aria-pressed="true"]')[0]?.textContent.trim() === 'Wire');
    assert.deepEqual(await state(), ['false', 'true']);
    await solid.click();
    await page.waitForFunction(() => document.querySelectorAll('.hero__view [aria-pressed="true"]')[0]?.textContent.trim() === 'Solid');
    assert.deepEqual(await state(), ['true', 'false']);
  });
});

test('open source parts are hidden until scrolled to, then revealed', async (t) => {
  await withLivePage(t, async (page) => {
    const parts = page.locator('.oss [data-reveal]');
    assert.ok(await parts.count() >= 5);
    assert.equal(await page.locator('.oss [data-reveal][data-revealed]').count(), 0, 'nothing revealed from the top');
    assert.equal(await parts.first().evaluate((el) => getComputedStyle(el).opacity), '0', 'hidden before it is reached');

    const oss = await sectionBox(page, '.oss');
    await scrollToY(page, oss.top);
    await page.waitForFunction(() => [...document.querySelectorAll('.oss [data-reveal]')]
      .every((el) => el.dataset.revealed === 'true' && getComputedStyle(el).opacity === '1'));
  });
});

test('the pinned showcase mounts one loop, for the project on screen, and it loads', async (t) => {
  await withLivePage(t, async (page) => {
    assert.equal(await page.locator('.showcase--pinned').count(), 1);
    const box = await sectionBox(page, '.showcase--pinned');
    for (const i of [0, 3]) {
      const name = showcaseNames[i];
      const media = showcaseMedia[name];
      await scrollToY(page, box.top + ((i + 0.5) / showcaseNames.length) * (box.height - box.vh));
      await page.waitForFunction((src) => {
        const loops = document.querySelectorAll('.showcase__live');
        return loops.length === 1 && loops[0].getAttribute('src') === src && loops[0].complete;
      }, media.live);
      const loop = page.locator('.showcase__live');
      assert.deepEqual(await loop.evaluate((el) => [el.naturalWidth, el.naturalHeight]), [media.liveWidth, media.liveHeight], `${name} loop size`);
      assert.equal(await loop.evaluate((el) => el.closest('.showcase__shot').classList.contains('is-active')), true);
      const title = projects.find((p) => p.name === name).title;
      assert.equal(await page.locator('.showcase--pinned .showcase__title').innerText(), title);
    }
  });
});

test('the category labels pin to the rows while the section holds', async (t) => {
  await withLivePage(t, async (page) => {
    const categories = new Set(projects.map((p) => p.category));
    const pins = page.locator('.catalog__pin');
    assert.equal(await pins.count(), categories.size);
    assert.deepEqual(new Set(await pins.allInnerTexts()), categories);

    const box = await sectionBox(page, '.catalog--pinned');
    await scrollToY(page, box.top + 0.7 * box.vh);
    await page.waitForFunction(() => document.querySelector('.catalog__stage')?.dataset.pinned === 'true'
      && getComputedStyle(document.querySelector('.catalog__pin')).opacity === '1');
    const placed = await pins.evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      return { label: el.textContent, opacity: getComputedStyle(el).opacity, onScreen: r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight };
    }));
    for (const { label, opacity, onScreen } of placed) {
      assert.equal(opacity, '1', `${label} label is faded`);
      assert.ok(onScreen, `${label} label is off screen`);
    }
  });
});

test('Pause takes the showcase loop down and Play brings it back', async (t) => {
  await withLivePage(t, async (page) => {
    const box = await sectionBox(page, '.showcase--pinned');
    const media = showcaseMedia[showcaseNames[0]];
    await scrollToY(page, box.top + (0.5 / showcaseNames.length) * (box.height - box.vh));
    const loopShown = () => page.waitForFunction((src) => {
      const loops = document.querySelectorAll('.showcase__live');
      return loops.length === 1 && loops[0].getAttribute('src') === src && loops[0].complete && loops[0].naturalWidth > 0;
    }, media.live);
    await loopShown();

    const toggle = page.locator('.showcase--pinned .showcase__pause');
    // The word itself; the bar sets it in capitals.
    const word = () => toggle.evaluate((el) => el.textContent.trim());
    assert.equal(await word(), 'Pause');
    assert.equal(await toggle.getAttribute('aria-label'), 'Pause the demo previews');
    await toggle.click();
    await page.waitForFunction(() => document.querySelectorAll('.showcase__live').length === 0);
    assert.equal(await word(), 'Play');
    assert.equal(await toggle.getAttribute('aria-label'), 'Play the demo previews');

    await toggle.click();
    await loopShown();
    assert.equal(await word(), 'Pause');
  });
});

test('on a phone the stacked showcase plays one loop at a time', async (t) => {
  await withLivePage(t, async (page) => {
    assert.equal(await page.locator('.showcase--stacked').count(), 1, 'narrow screens stack the showcase');
    // Records the most loops mounted at any moment, not just at the samples.
    await page.evaluate(() => {
      window.__mostLoops = document.querySelectorAll('.showcase__live').length;
      new MutationObserver(() => {
        window.__mostLoops = Math.max(window.__mostLoops, document.querySelectorAll('.showcase__live').length);
      }).observe(document.body, { childList: true, subtree: true });
    });
    for (const name of showcaseNames) {
      const top = await page.evaluate((project) => {
        const r = document.querySelector(`.showcase__card[data-project="${project}"]`).getBoundingClientRect();
        return r.top + window.scrollY + r.height / 2 - window.innerHeight / 2;
      }, name);
      await scrollToY(page, top);
      await page.waitForFunction((project) => {
        const loops = document.querySelectorAll('.showcase__live');
        return loops.length === 1 && loops[0].closest('.showcase__card')?.dataset.project === project;
      }, name);
    }
    assert.equal(await page.evaluate(() => window.__mostLoops), 1, 'never more than one loop mounted');
  }, { viewport: { width: 390, height: 844 } });
});

test('the hero text hides once scrolled away and returns at the top', async (t) => {
  await withLivePage(t, async (page) => {
    const hero = page.locator('.hero');
    // Found by CSS: once hidden it also leaves the accessibility tree, so a role query would miss it.
    const index = page.locator('.hero__cta a[href="/work"]');
    assert.match(await index.innerText(), /open the index/i);
    const visibility = () => index.evaluate((el) => getComputedStyle(el).visibility);
    assert.equal(await visibility(), 'visible');
    assert.equal(await page.getByRole('link', { name: 'Open the index', exact: true }).count(), 1);

    await page.evaluate(() => window.scrollTo({ top: 0.8 * window.innerHeight, behavior: 'instant' }));
    await page.waitForFunction(() => document.querySelector('.hero')?.hasAttribute('data-faded'));
    assert.equal(await visibility(), 'hidden');
    const focused = await index.evaluate((el) => {
      el.focus();
      return document.activeElement === el;
    });
    assert.equal(focused, false, 'a hidden link cannot take focus');
    assert.equal(await page.getByRole('link', { name: 'Open the index', exact: true }).count(), 0, 'out of the accessibility tree');

    await scrollToY(page, 0);
    await page.waitForFunction(() => !document.querySelector('.hero')?.hasAttribute('data-faded'));
    assert.equal(await hero.getAttribute('data-faded'), null);
    assert.equal(await visibility(), 'visible');
  });
});
