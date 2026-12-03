import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { importTypeScript } from './helpers/import-typescript.mjs';

const { NUMBERS_URL, openSourceFallback, showcaseNames } = await importTypeScript('src/data/site.ts');
const { projects } = await importTypeScript('src/data/projects.ts');
const { showcaseMedia } = await importTypeScript('src/data/showcaseMedia.ts');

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
async function withPage(width, run, { numbers = numbersResponse(404, ''), init } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
  await context.route(NUMBERS_URL, numbers);
  if (init) await context.addInitScript(init);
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

test('the sound switch starts off and flips with each click', async () => {
  await withPage(1280, async (page) => {
    await openHome(page);
    const toggle = page.getByRole('button', { name: 'Sound', exact: true });
    const pressed = (want) => page.waitForFunction(
      (value) => document.querySelector('.site-nav__sound')?.getAttribute('aria-pressed') === value,
      want,
    );
    // The name matches the visible label, which the header sets in capitals.
    assert.match(await toggle.innerText(), /^sound$/i);
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
    await toggle.click();
    await pressed('true');
    await toggle.click();
    await pressed('false');
  });
});

test('the static home has no scene controls or loops and shows every reveal', async () => {
  await withPage(1280, async (page) => {
    await openHome(page);
    assert.equal(await page.locator('.hero__view').count(), 0, 'no Solid / Wire switch without the scene');
    assert.equal(await page.locator('.showcase__live').count(), 0, 'no animated loops without motion');
    const reveals = await page.locator('[data-reveal]').evaluateAll((els) => els.map((el) => ({
      name: `${el.tagName.toLowerCase()}.${el.className}`,
      opacity: getComputedStyle(el).opacity,
      transform: getComputedStyle(el).transform,
    })));
    assert.ok(reveals.length > 10, 'sections mark their parts for reveal');
    for (const { name, opacity, transform } of reveals) {
      assert.equal(opacity, '1', `${name} is hidden`);
      assert.equal(transform, 'none', `${name} is shifted`);
    }
    const lines = await page.locator('[data-reveal="lines"] .line > span').evaluateAll((els) => els.map((el) => getComputedStyle(el).transform));
    assert.ok(lines.length > 0);
    assert.deepEqual([...new Set(lines)], ['none'], 'heading lines sit in place');
  });
});

// Every visible header control lies inside the viewport.
const headerOverflow = (page) => page.locator('.site-header a, .site-header button').evaluateAll((els) => els
  .filter((el) => el.getClientRects().length > 0)
  .map((el) => ({ name: el.getAttribute('aria-label') || el.textContent.trim(), rect: el.getBoundingClientRect() }))
  .filter(({ rect }) => rect.left < 0 || rect.right > innerWidth)
  .map(({ name }) => name));
const displayed = (page, selector) => page.locator(selector).evaluate((el) => getComputedStyle(el).display !== 'none');

test('the header drops the Home link and keeps a worded search at 390px', async () => {
  await withPage(390, async (page) => {
    await openHome(page);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    assert.equal(await displayed(page, '.site-nav__home'), false, 'Home link is hidden');
    assert.equal(await displayed(page, '.brand__name'), true, 'name still shows above 380px');
    const search = page.getByRole('button', { name: 'Search projects', exact: true });
    // The header sets its labels in capitals.
    assert.match(await search.innerText(), /^search$/i);
    assert.equal(await displayed(page, '.site-nav__search kbd'), false, 'no shortcut hint on a phone');
    assert.deepEqual(await headerOverflow(page), []);
  });
});

test('the header fits a 320px phone with the mark standing in for the name', async () => {
  await withPage(320, async (page) => {
    await openHome(page);
    assert.equal(await displayed(page, '.brand__name'), false, 'name text is hidden');
    assert.equal(await displayed(page, '.brand__mark'), true, 'the mark still links home');
    assert.deepEqual(await headerOverflow(page), []);
    assert.equal(await noHorizontalOverflow(page), true, 'home must not overflow horizontally');
  });
});

test('the project page heading carries the shared title transition name, and only it does', async () => {
  await withPage(1280, async (page) => {
    await page.goto(`${origin}/p/scanguard`);
    const h1 = page.locator('h1');
    await h1.waitFor();
    assert.equal(await h1.innerText(), projects.find((p) => p.name === 'scanguard').title);
    const named = await page.evaluate(() => [...document.querySelectorAll('*')]
      .filter((el) => getComputedStyle(el).viewTransitionName === 'project-title')
      .map((el) => el.tagName));
    assert.deepEqual(named, ['H1']);
  });
});

// Runs in the page: records each view transition, how it ends, and any
// animation on the travelling title.
function trackTransitions() {
  window.__vt = { started: 0, settled: 0, problems: [], titleMotion: [] };
  const start = document.startViewTransition?.bind(document);
  if (!start) return;
  document.startViewTransition = (...args) => {
    const transition = start(...args);
    window.__vt.started += 1;
    transition.ready.then(() => {
      for (const animation of document.getAnimations()) {
        const pseudo = animation.effect?.pseudoElement ?? '';
        const ms = animation.effect.getComputedTiming().duration;
        if (pseudo.includes('(project-title)') && ms > 1) window.__vt.titleMotion.push(`${pseudo} ${ms}ms`);
      }
    }, (error) => window.__vt.problems.push(`${error.name}: ${error.message}`));
    const settle = () => {
      window.__vt.settled += 1;
    };
    transition.finished.then(settle, settle);
    return transition;
  };
}

async function openProjectFromRow(page) {
  await page.goto(`${origin}/work?q=scanguard`);
  await page.locator('.rows a[href="/p/scanguard"]').click();
  await page.waitForURL((url) => url.pathname === '/p/scanguard');
  await page.locator('h1').waitFor();
  await page.waitForFunction(() => window.__vt.started > 0 && window.__vt.settled === window.__vt.started);
}

test('opening a project from a row and coming back runs clean view transitions', async () => {
  await withPage(1280, async (page) => {
    await openProjectFromRow(page);
    await page.goBack();
    await page.waitForURL((url) => url.pathname === '/work');
    await page.locator('.rows a[href="/p/scanguard"]').waitFor();
    await page.waitForFunction(() => window.__vt.started >= 2 && window.__vt.settled === window.__vt.started);
    // A duplicate view-transition-name, for one, rejects `ready` with InvalidStateError.
    assert.deepEqual(await page.evaluate(() => window.__vt.problems), []);
  }, { init: trackTransitions });
});

test('going Back while a project is still opening raises no page error', async () => {
  await withPage(1280, async (page) => {
    await page.goto(`${origin}/work?q=scanguard`);
    const row = page.locator('.rows a[href="/p/scanguard"]');
    await row.waitFor();
    // Back as soon as the address changes, before the opening transition has
    // started animating, which is when the browser skips it and rejects.
    await page.evaluate(() => new Promise((resolve) => {
      document.querySelector('.rows a[href="/p/scanguard"]').click();
      const step = () => {
        if (location.pathname !== '/p/scanguard') return requestAnimationFrame(step);
        history.back();
        resolve();
      };
      step();
    }));
    await page.waitForURL((url) => url.pathname === '/work');
    await row.waitFor();
    await page.waitForFunction(() => !document.getAnimations().some((a) => a.effect?.pseudoElement?.startsWith('::view-transition')));
    // One more task, so a rejection from the skipped transition would have surfaced.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)));
  });
});

test('with reduced motion the project title does not travel', async () => {
  await withPage(1280, async (page) => {
    await openProjectFromRow(page);
    assert.deepEqual(await page.evaluate(() => window.__vt.titleMotion), []);
  }, { init: trackTransitions });
});

test('every showcase still loads at the size it declares', async () => {
  await withPage(1280, async (page) => {
    await openHome(page);
    const stills = page.locator('.showcase__still');
    assert.equal(await stills.count(), showcaseNames.length);
    for (const [i, name] of showcaseNames.entries()) {
      const media = showcaseMedia[name];
      const still = stills.nth(i);
      assert.equal(await still.getAttribute('src'), media.poster, `${name} still`);
      await still.scrollIntoViewIfNeeded();
      await page.waitForFunction((el) => el.complete, await still.elementHandle());
      const size = await still.evaluate((el) => [el.naturalWidth, el.naturalHeight]);
      assert.ok(size[0] > 0, `${name} still did not load`);
      assert.deepEqual(size, [media.width, media.height], `${name} still size`);
    }
  });
});

test('every showcase loop decodes at the size it declares', async () => {
  // Loops only mount with the scene running, so decode each file directly.
  const loops = showcaseNames.map((name) => [name, showcaseMedia[name]]).filter(([, media]) => media.live);
  assert.equal(loops.length, showcaseNames.length, 'every showcase project has a loop');
  await withPage(1280, async (page) => {
    await openHome(page);
    const sizes = await page.evaluate((sources) => Promise.all(sources.map(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode().catch(() => undefined);
      return [img.naturalWidth, img.naturalHeight];
    })), loops.map(([, media]) => media.live));
    loops.forEach(([name, media], i) => {
      assert.deepEqual(sizes[i], [media.liveWidth, media.liveHeight], `${name} loop size`);
    });
  });
});
