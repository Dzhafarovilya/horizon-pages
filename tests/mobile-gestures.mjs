#!/usr/bin/env node
/**
 * Mobile PWA gestures:
 * - tap any empty area of the bottom mini-player opens Now Playing;
 * - tapping transport controls does not open it;
 * - tapping the artist text on a phone opens Now Playing (not the artist page);
 * - swipe down collapses Now Playing; small/upward gestures do not;
 * - the old chevron button still works.
 */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const PORT = Number(process.env.HORIZON_TEST_PORT || 4199);
const BASE = `http://127.0.0.1:${PORT}/horizon-pages/`;
const manifest = JSON.parse(await readFile(join(__dirname, 'fixtures', 'manifest.json'), 'utf8'));
const fixturePaths = manifest.tracks.slice(0, 3).map((track) => join(__dirname, 'fixtures', track.audio));
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

let checks = 0;
function check(condition, message) {
  if (!condition) throw new Error(message);
  checks += 1;
}
function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error('Chrome/Edge not found; set CHROME_PATH');
  return found;
}

const server = spawn(
  process.execPath,
  ['tools/serve.mjs', '--no-open', '--strict-port', '--port', String(PORT), '--base', '/horizon-pages/'],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
);
let serverLog = '';
server.stdout?.on('data', (chunk) => {
  serverLog += String(chunk);
});
server.stderr?.on('data', (chunk) => {
  serverLog += String(chunk);
});

async function waitServer() {
  for (let i = 0; i < 70; i += 1) {
    try {
      if ((await fetch(BASE)).ok) return true;
    } catch {
      // still starting
    }
    await delay(200);
  }
  return false;
}

async function swipe(client, from, to, steps = 12, stepDelay = 18) {
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: from.x, y: from.y, id: 1 }],
  });
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, id: 1 }],
    });
    await delay(stepDelay);
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function blankPointInBar(page) {
  return page.evaluate(() => {
    const bar = document.querySelector('[data-testid="player-bar"]');
    if (!bar) return null;
    const rect = bar.getBoundingClientRect();
    const y = rect.top + rect.height / 2;
    for (let x = rect.left + 6; x < rect.right - 6; x += 4) {
      const element = document.elementFromPoint(x, y);
      if (!element || !bar.contains(element)) continue;
      if (element.closest('button, a, input, select, textarea, [role="slider"]')) continue;
      return { x: Math.round(x), y: Math.round(y) };
    }
    return null;
  });
}

let browser;
try {
  if (!(await waitServer())) throw new Error(`Server did not start:\n${serverLog}`);
  browser = await chromium.launch({ executablePath: findChrome(), headless: true });
  const context = await browser.newContext({
    userAgent: ANDROID_UA,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    locale: 'ru-RU',
  });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.onboarding-actions');

  // Import session tracks through the existing hidden input (fast fixture setup).
  await page.locator('#file-input').setInputFiles(fixturePaths);
  await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 3, null, { timeout: 30000 });
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((toast) => toast.click()));
  await page.locator('.track-row').first().click();
  await page.waitForSelector('.player-bar [data-testid="play-toggle"][aria-label="Пауза"]', { timeout: 15000 });

  const bar = await page.locator('[data-testid="player-bar"]').boundingBox();
  check(!!bar, 'mobile player bar is visible');
  check(bar.height >= 44, `player bar should be a comfortable tap target, got ${bar.height}px`);
  const blank = await blankPointInBar(page);
  check(!!blank, 'found an empty tap area inside the player bar');

  // Tapping a control must not navigate to Now Playing.
  const toggle = page.locator('.player-bar [data-testid="play-toggle"]');
  await toggle.tap();
  await page.waitForSelector('.player-bar [data-testid="play-toggle"][aria-label="Играть"]');
  check((await page.locator('[data-testid="now-playing"]').count()) === 0, 'play control tap must not open Now Playing');
  await toggle.tap();
  await page.waitForSelector('.player-bar [data-testid="play-toggle"][aria-label="Пауза"]');
  check((await page.locator('[data-testid="now-playing"]').count()) === 0, 'second play control tap must not open Now Playing');

  // Tapping the empty strip opens Now Playing.
  await page.touchscreen.tap(blank.x, blank.y);
  await page.waitForSelector('[data-testid="now-playing"]', { timeout: 3000 });
  check((await page.locator('[data-testid="now-playing"]').count()) === 1, 'tap on empty mini-player area opens Now Playing');

  // The chevron still closes it.
  await page.locator('.np-round-btn').tap();
  await page.waitForSelector('[data-testid="now-playing"]', { state: 'detached', timeout: 3000 });
  check((await page.locator('[data-testid="now-playing"]').count()) === 0, 'chevron button closes Now Playing');

  // Tapping the artist text in the mobile bar opens Now Playing instead of navigating away.
  await page.locator('.player-artist').tap();
  await page.waitForSelector('[data-testid="now-playing"]', { timeout: 3000 });
  check((await page.locator('[data-testid="now-playing"]').count()) === 1, 'artist text tap opens Now Playing on mobile');
  await page.locator('.np-round-btn').tap();
  await page.waitForSelector('[data-testid="now-playing"]', { state: 'detached', timeout: 3000 });

  // Re-open for swipe tests.
  await page.touchscreen.tap(blank.x, blank.y);
  await page.waitForSelector('[data-testid="now-playing"]', { timeout: 3000 });
  await page.waitForTimeout(500); // let the opening animation finish
  const client = await context.newCDPSession(page);

  // A small slow pull must snap back, not close.
  await swipe(client, { x: 195, y: 300 }, { x: 195, y: 348 }, 6, 35);
  await page.waitForTimeout(450);
  check((await page.locator('[data-testid="now-playing"]').count()) === 1, 'small downward pull snaps back');
  check(
    await page.evaluate(() => {
      const sheet = document.querySelector('.now-playing');
      return !sheet || getComputedStyle(sheet).transform === 'none' || getComputedStyle(sheet).transform === 'matrix(1, 0, 0, 1, 0, 0)';
    }),
    'Now Playing returns to its original transform after a small pull',
  );

  // A long downward swipe closes it (content is still at the top).
  await swipe(client, { x: 195, y: 280 }, { x: 195, y: 470 }, 12, 16);
  await page.waitForTimeout(250);
  await page.waitForSelector('[data-testid="now-playing"]', { state: 'detached', timeout: 4000 });
  check((await page.locator('[data-testid="now-playing"]').count()) === 0, 'long swipe down collapses Now Playing');
  check((await page.locator('[data-testid="player-bar"]').count()) === 1, 'mini-player is visible again after swipe');

  // Swipe right on a regular screen opens the sidebar (the hamburger menu).
  const menuSwipeStart = await page.evaluate(() => {
    const main = document.querySelector('.main');
    if (!main) return { x: 80, y: 360 };
    const rect = main.getBoundingClientRect();
    return { x: Math.round(rect.left + 70), y: Math.round(rect.top + Math.min(rect.height - 80, 280)) };
  });
  await swipe(client, menuSwipeStart, { x: menuSwipeStart.x + 180, y: menuSwipeStart.y }, 10, 16);
  await page.waitForSelector('.sidebar.is-open', { timeout: 3000 });
  check((await page.locator('.sidebar.is-open').count()) === 1, 'swipe right on a regular screen opens the sidebar');
  await page.waitForTimeout(500);
  await swipe(client, { x: 250, y: 400 }, { x: 90, y: 400 }, 10, 16);
  await page.waitForTimeout(300);
  await page.waitForFunction(() => !document.querySelector('.sidebar.is-open'), null, { timeout: 3000 });
  check((await page.locator('.sidebar.is-open').count()) === 0, 'swipe left closes the sidebar');

  // Re-open Now Playing for horizontal queue and upward swipe tests.
  await page.touchscreen.tap(blank.x, blank.y);
  await page.waitForSelector('[data-testid="now-playing"]', { timeout: 3000 });
  await page.waitForTimeout(500);

  // A tiny horizontal pull snaps back and does not open the queue.
  await swipe(client, { x: 120, y: 250 }, { x: 150, y: 250 }, 4, 30);
  await page.waitForTimeout(400);
  check((await page.locator('[data-testid="queue-drawer"]').count()) === 0, 'small right swipe does not open the queue');
  check((await page.locator('[data-testid="now-playing"]').count()) === 1, 'small right swipe keeps Now Playing open');

  // Swipe right in Now Playing opens the queue (the three-line button).
  await swipe(client, { x: 110, y: 250 }, { x: 290, y: 250 }, 12, 16);
  await page.waitForSelector('[data-testid="queue-drawer"]', { timeout: 3000 });
  check((await page.locator('[data-testid="queue-drawer"]').count()) === 1, 'swipe right in Now Playing opens the queue');
  await page.locator('.queue-close').tap();
  await page.waitForSelector('[data-testid="queue-drawer"]', { state: 'detached', timeout: 3000 });
  check((await page.locator('[data-testid="now-playing"]').count()) === 1, 'closing the queue returns to Now Playing');

  // Upward swipe (which may scroll the content) must NOT close the sheet.
  await swipe(client, { x: 195, y: 500 }, { x: 195, y: 420 }, 8, 20);
  await page.waitForTimeout(300);
  check((await page.locator('[data-testid="now-playing"]').count()) === 1, 'upward swipe does not close Now Playing');
  await page.locator('.np-round-btn').tap();
  await page.waitForSelector('[data-testid="now-playing"]', { state: 'detached', timeout: 3000 });
  check((await page.locator('[data-testid="now-playing"]').count()) === 0, 'chevron button still closes after scrolling');

  console.log(`✓ Mobile gesture checks passed: ${checks}`);
  await context.close();
} catch (error) {
  console.error('✗ Mobile gesture check failed:', error.message);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => undefined);
  server.kill();
}
