// Captures the home page showcase images from the running demos.
//
//   npm run dev -- --port 5199          (in another terminal)
//   node scripts/capture-showcase.mjs http://localhost:5199
//
// For each project it opens the project page, starts the demo the way a
// visitor would, waits for it to run, and saves the demo region to
// public/images/showcase/<name>.webp (needs `cwebp` on PATH; otherwise the PNG
// is left next to it). Update src/data/showcaseMedia.ts if the sizes change.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const origin = process.argv[2] ?? 'http://localhost:5199';
const outDir = fileURLToPath(new URL('../public/images/showcase/', import.meta.url));
mkdirSync(outDir, { recursive: true });

const WIDTH = 1165; // CSS px, the demo's width at a 1280 px viewport
const HEIGHT = 1010;

// clicks: button labels to press in order. top: where the crop starts, in CSS
// px below the top of the demo, to skip its heading. wait: ms to let it run.
const SHOTS = [
  { name: 'scanguard', clicks: [/^Run scan sequence/i], top: 185, wait: 12500 },
  { name: 'dispatchgrid', clicks: [/^Run 60 s load/i], top: 225, wait: 9000 },
  { name: 'ledgermesh', clicks: [], top: 270, wait: 9000 },
  { name: 'failsafe', clicks: [/^Start chaos run/i], top: 280, wait: 8000 },
  { name: 'snapvault', clicks: [/^Run pipeline/i], top: 0, wait: 7000 },
  { name: 'modelgate', clicks: [/^Start 200 rps/i], top: 200, wait: 6000 },
  { name: 'agentdesk', clicks: [/^R-4816/i, /^Run/i], top: 150, wait: 7000 },
  { name: 'codelens', clicks: [/^Find references/i], top: 130, wait: 4500 },
];

const executablePath =
  process.env.CHROME_PATH ||
  (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : '/usr/bin/google-chrome');
const browser = await chromium.launch({ executablePath, headless: true });

for (const shot of SHOTS) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 1200 },
    deviceScaleFactor: 2,
  });
  await page.goto(`${origin}/p/${shot.name}`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.addStyleTag({
    content: '.site-header{display:none!important} body::after{display:none!important}',
  });
  const demo = page.locator('.detail__demo').first();
  await demo.waitFor({ timeout: 20000 });
  await page.waitForTimeout(1200);
  const pressed = [];
  for (const label of shot.clicks) {
    for (const button of await demo.locator('button:visible').all()) {
      const text = ((await button.innerText().catch(() => '')) || '').trim().replace(/\s+/g, ' ');
      if (!label.test(text) || !(await button.isEnabled().catch(() => false))) continue;
      await button.click().catch(() => {});
      pressed.push(text.slice(0, 40));
      await page.waitForTimeout(500);
      break;
    }
  }
  await page.waitForTimeout(shot.wait);
  const box = await demo.boundingBox();
  if (!box) throw new Error(`${shot.name}: the demo region is not on the page`);
  const height = Math.min(HEIGHT, Math.floor(box.height - shot.top));
  const scrollY = await page.evaluate(() => window.scrollY);
  const png = `${outDir}${shot.name}.png`;
  await page.screenshot({
    path: png,
    fullPage: true,
    clip: {
      x: Math.round(box.x),
      y: Math.round(box.y + scrollY + shot.top),
      width: Math.min(WIDTH, Math.floor(box.width)),
      height,
    },
  });
  let saved = png;
  try {
    execFileSync('cwebp', [
      '-quiet',
      '-q',
      '80',
      '-resize',
      '1600',
      '0',
      png,
      '-o',
      `${outDir}${shot.name}.webp`,
    ]);
    if (existsSync(`${outDir}${shot.name}.webp`)) {
      rmSync(png);
      saved = `${outDir}${shot.name}.webp`;
    }
  } catch {
    // cwebp is not installed; keep the PNG.
  }
  console.log(
    `${shot.name}: pressed ${JSON.stringify(pressed)}, ${Math.round(box.width)}x${height} css px -> ${saved}`,
  );
  await page.close();
}
await browser.close();
