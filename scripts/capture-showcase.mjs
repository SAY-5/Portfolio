// Captures the home page showcase images from the running demos.
//
//   npm run dev -- --port 5199          (in another terminal)
//   node scripts/capture-showcase.mjs http://localhost:5199
//
// For each project it opens the project page, starts the demo the way a
// visitor would, and saves two files under public/images/showcase/:
//   <name>.webp       a still of the demo region once it has run
//   <name>-live.webp  a short looping animation of the demo running
// It needs Chrome, plus `cwebp` and `img2webp` (libwebp) on PATH. Update
// src/data/showcaseMedia.ts if the sizes change.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const origin = process.argv[2] ?? 'http://localhost:5199';
const only = process.argv[3]?.split(',');
const outDir = fileURLToPath(new URL('../public/images/showcase/', import.meta.url));
mkdirSync(outDir, { recursive: true });

const WIDTH = 1165; // CSS px, the demo's width at a 1280 px viewport
const STILL_HEIGHT = 1010;
const LIVE_HEIGHT = 728; // 16:10, the showcase frame's shape
const LIVE_SCALE = 1.1; // 1281 px wide frames
const FRAME_MS = 230; // playback time per frame

// clicks: button labels to press in order. top: where the crop starts, in CSS
// px below the top of the demo, to skip its heading. wait: ms to let it run
// before the still. frames/every: how many animation frames, and how far apart.
// liveTop: a different crop start for the loop, where the motion is elsewhere.
const SHOTS = [
  {
    name: 'scanguard',
    clicks: [/^Run scan sequence/i],
    top: 185,
    wait: 12500,
    frames: 20,
    every: 620,
  },
  {
    name: 'dispatchgrid',
    clicks: [/^Run 60 s load/i],
    top: 225,
    wait: 9000,
    frames: 18,
    every: 380,
  },
  {
    name: 'ledgermesh',
    clicks: [/^Start chaos run/i],
    top: 270,
    wait: 9000,
    frames: 18,
    every: 420,
  },
  { name: 'failsafe', clicks: [/^Start chaos run/i], top: 280, wait: 8000, frames: 18, every: 380 },
  { name: 'snapvault', clicks: [/^Run pipeline/i], top: 0, wait: 7000, frames: 18, every: 380 },
  { name: 'modelgate', clicks: [/^Start 200 rps/i], top: 200, wait: 6000, frames: 18, every: 340 },
  {
    name: 'agentdesk',
    clicks: [/^R-4816/i, /^Run/i],
    top: 150,
    wait: 7000,
    frames: 20,
    every: 130,
  },
  {
    name: 'codelens',
    clicks: [/^Find references/i],
    top: 130,
    liveTop: 380,
    wait: 4500,
    frames: 18,
    every: 260,
  },
].filter((shot) => !only || only.includes(shot.name));

const executablePath =
  process.env.CHROME_PATH ||
  (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : '/usr/bin/google-chrome');
const browser = await chromium.launch({ executablePath, headless: true });

// Opens the project page and starts its demo. Returns the page and the demo's box.
async function start(shot, deviceScaleFactor) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 1200 },
    deviceScaleFactor,
  });
  await page.goto(`${origin}/p/${shot.name}`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.addStyleTag({
    content: '.site-header,.cursor{display:none!important} body::after{display:none!important}',
  });
  const demo = page.locator('.detail__demo').first();
  await demo.waitFor({ timeout: 20000 });
  await page.waitForTimeout(1200);
  for (const label of shot.clicks) {
    for (const button of await demo.locator('button:visible').all()) {
      const text = ((await button.innerText().catch(() => '')) || '').trim().replace(/\s+/g, ' ');
      if (!label.test(text) || !(await button.isEnabled().catch(() => false))) continue;
      await button.click().catch(() => {});
      await page.waitForTimeout(450);
      break;
    }
  }
  // Measured when asked, because a demo can grow while it runs.
  const clip = async (height, top = shot.top) => {
    const box = await demo.boundingBox();
    if (!box) throw new Error(`${shot.name}: the demo region is not on the page`);
    const scrollY = await page.evaluate(() => window.scrollY);
    return {
      x: Math.round(box.x),
      y: Math.round(box.y + scrollY + top),
      width: Math.min(WIDTH, Math.floor(box.width)),
      height: Math.min(height, Math.floor(box.height - top)),
    };
  };
  return { page, clip };
}

for (const shot of SHOTS) {
  // The still, at twice the size and scaled down for sharp text.
  const still = await start(shot, 2);
  await still.page.waitForTimeout(shot.wait);
  const png = join(outDir, `${shot.name}.png`);
  await still.page.screenshot({
    path: png,
    fullPage: true,
    clip: await still.clip(STILL_HEIGHT),
  });
  execFileSync('cwebp', [
    '-quiet',
    '-q',
    '80',
    '-resize',
    '1600',
    '0',
    png,
    '-o',
    join(outDir, `${shot.name}.webp`),
  ]);
  rmSync(png);
  await still.page.close();

  // The loop: frames from a fresh run, packed into one animated WebP.
  const live = await start(shot, LIVE_SCALE);
  const frameDir = mkdtempSync(join(tmpdir(), `showcase-${shot.name}-`));
  const frames = [];
  // One crop for every frame, so the picture does not shift mid-loop.
  const liveClip = await live.clip(LIVE_HEIGHT, shot.liveTop ?? shot.top);
  for (let i = 0; i < shot.frames; i += 1) {
    const file = join(frameDir, `${String(i).padStart(3, '0')}.png`);
    await live.page.screenshot({ path: file, fullPage: true, clip: liveClip });
    frames.push(file);
    await live.page.waitForTimeout(shot.every);
  }
  await live.page.close();
  const liveFile = join(outDir, `${shot.name}-live.webp`);
  execFileSync('img2webp', [
    '-loop',
    '0',
    '-kmax',
    '0',
    '-lossy',
    '-q',
    '58',
    '-m',
    '6',
    '-d',
    String(FRAME_MS),
    ...frames,
    '-o',
    liveFile,
  ]);
  rmSync(frameDir, { recursive: true, force: true });
  console.log(`${shot.name}: still and ${shot.frames}-frame loop saved`);
}
await browser.close();
