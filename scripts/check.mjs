// Checks the production build in real Chrome. Build first (npm run check does both).
//   1. Drives every control and asserts what changed. Pages run in parallel.
//   2. Measures frame rate one page at a time in a visible window, while clicking and moving the mouse.
// Fails on any console error or warning, failed request, wrong result, or a page below 59 fps.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const SECONDS = 6;
const LATE_MS = 25;
const SCENES = ['shaders', 'physics', 'models', 'effects'];
const PAGES = ['index', ...SCENES];
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);

mkdirSync('screenshots/steps', { recursive: true });
const server = await preview({ preview: { port: 4199, strictPort: true }, logLevel: 'error' });
const base = 'http://localhost:4199';
const chrome = { executablePath: process.env.CHROME ?? '/usr/bin/google-chrome' };
const failures = [];

async function open(browser, name, options) {
  const page = await browser.newPage(options);
  const problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`exception: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`request failed: ${r.failure()?.errorText} ${r.url()}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  await page.goto(`${base}/${name}.html`);
  await page.locator('#note').waitFor({ state: 'hidden', timeout: 15000 });
  return { page, problems };
}

const moving = async (page) => Number((await page.textContent('#status')).match(/(\d+) moving/)[1]);
const throwBalls = async (page) => {
  for (const x of [0.55, 0.62, 0.7]) await page.mouse.click(1600 * x, 480);
  await page.waitForTimeout(900);
};

const controls = {
  async index(page) {
    const width = async (id) => (await page.locator(id).boundingBox()).width;
    const before = await width('#physics');
    await page.mouse.move(600, 400);
    await page.waitForTimeout(900);
    assert(await width('#physics') > before * 1.5, 'pointing at a strip widens it');
    await page.screenshot({ path: 'screenshots/steps/index-physics.png' });
    for (const scene of SCENES) {
      await page.click(`#${scene}`);
      await page.waitForURL(`**/${scene}.html`);
      await page.locator('#note').waitFor({ state: 'hidden' });
      await page.click('nav a');
      await page.waitForURL('**/index.html');
      await page.locator('#note').waitFor({ state: 'hidden' });
    }
  },
  async shaders(page) {
    await steps(page, 'shaders');
    await page.click('#steps li:nth-child(1) button');
    await page.mouse.click(1060, 440);
    assert.equal(await page.getAttribute('#steps li:nth-child(2) button', 'aria-pressed'), 'true', 'a stone needs moving water');
  },
  async physics(page) {
    await page.waitForTimeout(500);
    await page.click('#steps li:nth-child(1) button');
    await throwBalls(page);
    assert.equal(await moving(page), 0, 'balls pass through a drawing');
    await page.screenshot({ path: 'screenshots/steps/physics-1.png' });
    await page.click('#steps li:nth-child(2) button');
    await throwBalls(page);
    await page.screenshot({ path: 'screenshots/steps/physics-2.png' });
    await page.click('#steps li:nth-child(3) button');
    await throwBalls(page);
    assert(await moving(page) > 20, 'balls knock blocks over');
    await page.screenshot({ path: 'screenshots/steps/physics-3.png' });
    await page.click('#rebuild');
    await page.waitForTimeout(3000);
    assert.equal(await moving(page), 0, 'a rebuilt wall stands still');
    for (const b of ['#gravity button:nth-child(1)', '#slow']) {
      await page.click(b);
      assert.equal(await page.getAttribute(b, 'aria-pressed'), 'true');
    }
  },
  async models(page) {
    await steps(page, 'models');
    await page.click('#steps li:nth-child(1) button');
    await page.click('#clips button:nth-child(3)');
    assert.equal(await page.getAttribute('#steps li:nth-child(4) button', 'aria-pressed'), 'true', 'choosing a movement shows it');
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'screenshots/steps/models-run.png' });
  },
  async effects(page) {
    const box = await page.locator('#divider').boundingBox();
    await page.mouse.move(box.x + 22, 450);
    await page.mouse.down();
    await page.mouse.move(800, 450, { steps: 4 });
    await page.mouse.up();
    const moved = await page.locator('#divider').boundingBox();
    assert(Math.abs(moved.x + 22 - 800) < 3, 'the divider follows the mouse');
    await page.focus('#divider');
    await page.keyboard.press('ArrowRight');
    assert((await page.locator('#divider').boundingBox()).x > moved.x, 'the divider follows the arrow keys');
    for (const effect of ['bloom', 'focus', 'grade', 'film']) await page.click(`#steps button[value=${effect}]`);
    for (const effect of ['bloom', 'focus', 'grade', 'film']) {
      await page.click(`#steps button[value=${effect}]`);
      await page.waitForTimeout(250);
      await page.screenshot({ path: `screenshots/steps/effects-${effect}.png` });
      await page.click(`#steps button[value=${effect}]`);
    }
  },
};

async function steps(page, name) {
  const count = await page.locator('#steps button').count();
  for (let i = 1; i <= count; i++) {
    await page.click(`#steps li:nth-child(${i}) button`);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `screenshots/steps/${name}-${i}.png` });
  }
}

const pages = PAGES.filter((p) => !only || p === only);
const hidden = await chromium.launch({ ...chrome, headless: true, args: ['--use-angle=gl', '--enable-gpu'] });
await Promise.all(
  pages.flatMap((name) => [
    (async () => {
      const { page, problems } = await open(hidden, name, { viewport: { width: 1600, height: 900 } });
      await controls[name](page).catch((e) => problems.push(e.message.split('\n')[0]));
      failures.push(...problems.map((p) => `${name} controls: ${p}`));
      await page.close();
    })(),
    (async () => {
      const { page, problems } = await open(hidden, name, { viewport: { width: 390, height: 844 } });
      await page.waitForTimeout(800);
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) problems.push('scrolls sideways');
      await page.screenshot({ path: `screenshots/steps/${name}-phone.png` });
      failures.push(...problems.map((p) => `${name} phone: ${p}`));
      await page.close();
    })(),
  ]),
);
await hidden.close();

const visible = await chromium.launch({ ...chrome, headless: false, args: ['--window-size=1920,1080', '--window-position=0,0'] });
const results = [];
for (const name of pages) {
  const { page, problems } = await open(visible, name, { viewport: null });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `screenshots/${name}.png` });
  const { w, h, gpu, canvas } = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const c = document.querySelector('#gl');
    return { w: innerWidth, h: innerHeight, canvas: `${c.width}x${c.height}`, gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) };
  });
  const recording = page.evaluate(
    (ms) =>
      new Promise((done) => {
        const stamps = [];
        const tick = (t) => {
          stamps.push(t);
          t - stamps[0] < ms ? requestAnimationFrame(tick) : done(stamps);
        };
        requestAnimationFrame(tick);
      }),
    SECONDS * 1000,
  );
  for (let i = 0; i < 12; i++) {
    await page.mouse.move(w * (0.66 + 0.24 * Math.sin(i)), h * (0.45 + 0.12 * Math.cos(i * 1.7)), { steps: 12 });
    if (name !== 'index') await page.mouse.click(w * (0.66 + 0.1 * Math.sin(i * 2)), h * 0.5);
  }
  const stamps = await recording;
  const gaps = stamps.slice(1).map((t, i) => t - stamps[i]);
  const fps = (1000 * gaps.length) / (stamps.at(-1) - stamps[0]);
  const late = gaps.filter((g) => g > LATE_MS).length;
  if (fps < 59) problems.push(`only ${fps.toFixed(1)} fps`);
  failures.push(...problems.map((p) => `${name}: ${p}`));
  results.push({ page: name, fps: +fps.toFixed(1), worstFrameMs: +Math.max(...gaps).toFixed(1), lateFrames: `${late}/${gaps.length}`, canvas, gpu });
  await page.close();
}
await visible.close();
await server.close();

console.table(results.map(({ gpu, ...r }) => r));
console.log(results[0].gpu);
if (!only) writeFileSync('screenshots/results.json', `${JSON.stringify(results, null, 2)}\n`);
if (failures.length) {
  console.error(`\n${failures.length} problem(s):\n${failures.join('\n')}`);
  process.exit(1);
}
console.log('\nAll checks passed.');
