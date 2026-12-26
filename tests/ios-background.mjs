#!/usr/bin/env node
/**
 * iOS background-audio checks (simulated iPhone UA in Chromium):
 * - on iOS the Web Audio graph is NEVER created, so a plain <audio> element can
 *   keep playing when the screen is locked (Web Audio gets suspended by iOS);
 * - Media Session metadata/state is populated for the lock screen;
 * - the EQ panel explains the trade-off and its controls are disabled;
 * - on desktop the equalizer graph still gets created (no regression).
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
const PORT = Number(process.env.HORIZON_TEST_PORT || 4198);
const BASE = `http://127.0.0.1:${PORT}/horizon-pages/`;
const manifest = JSON.parse(await readFile(join(__dirname, 'fixtures', 'manifest.json'), 'utf8'));
const fixturePaths = manifest.tracks.slice(0, 2).map((track) => join(__dirname, 'fixtures', track.audio));
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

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

// Instrument AudioContext before any app code runs so we can prove whether it
// was constructed. Also remove the folder picker to mimic iOS.
async function instrument(context) {
  await context.addInitScript(() => {
    try {
      Object.defineProperty(window, 'showDirectoryPicker', { value: undefined, configurable: true });
    } catch {
      // ignore
    }
    window.__horizonAudioContextCalls = 0;
    const Native = window.AudioContext || window.webkitAudioContext;
    if (Native) {
      const Wrapped = new Proxy(Native, {
        construct(target, args) {
          window.__horizonAudioContextCalls += 1;
          return Reflect.construct(target, args);
        },
      });
      try {
        window.AudioContext = Wrapped;
      } catch {
        // ignore
      }
      try {
        if (window.webkitAudioContext) window.webkitAudioContext = Wrapped;
      } catch {
        // ignore
      }
    }
  });
}

async function importAndPlay(page) {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('[data-testid="onboarding-add"]').click(),
  ]);
  await chooser.setFiles(fixturePaths);
  await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 2, null, { timeout: 45000 });
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((toast) => toast.click()));
  await page.locator('.track-row').first().click();
  await page.waitForSelector('.player-bar [data-testid="play-toggle"][aria-label="Пауза"]', { timeout: 15000 });
  await page.waitForFunction(
    () => {
      const value = document.querySelector('.player-time')?.textContent?.trim();
      return value && value !== '0:00';
    },
    null,
    { timeout: 15000 },
  );
}

let browser;
try {
  if (!(await waitServer())) throw new Error(`Server did not start:\n${serverLog}`);
  browser = await chromium.launch({ executablePath: findChrome(), headless: true });

  // ---- iPhone ----
  const iphone = await browser.newContext({
    userAgent: IPHONE_UA,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    locale: 'ru-RU',
  });
  await instrument(iphone);
  let page = await iphone.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.onboarding-actions');
  check(
    (await page.locator('[data-testid="onboarding-add"]').innerText()).includes('Сохранить музыку в браузер'),
    'iPhone onboarding primary is «Сохранить музыку в браузер»',
  );
  await importAndPlay(page);
  const media = await page.evaluate(() => ({
    audioContextCalls: window.__horizonAudioContextCalls,
    title: navigator.mediaSession?.metadata?.title ?? '',
    artist: navigator.mediaSession?.metadata?.artist ?? '',
    state: navigator.mediaSession?.playbackState ?? '',
    audioSessionType: navigator.audioSession?.type ?? null,
  }));
  check(media.audioContextCalls === 0, `iOS must bypass Web Audio, calls=${media.audioContextCalls}`);
  check(media.title === 'After Midnight', `Media Session title missing, got «${media.title}»`);
  check(media.artist === 'Vesper', `Media Session artist missing, got «${media.artist}»`);
  check(media.state === 'playing', `Media Session state should be playing, got «${media.state}»`);
  check(media.audioSessionType === null || media.audioSessionType === 'playback', 'Audio Session type must be playback when supported');
  await page.locator('[data-testid="player-title"]').click();
  await page.waitForSelector('[data-testid="now-playing"]');
  await page.locator('[data-testid="np-eq-btn"]').click();
  await page.waitForSelector('.eq-modal');
  check((await page.locator('[data-testid="eq-ios-note"]').innerText()).includes('Фоновое воспроизведение'), 'iOS EQ note missing');
  check((await page.locator('.eq-power').isDisabled()) === true, 'EQ power must be disabled on iOS');
  check((await page.locator('.eq-power').innerText()).includes('Обработка выкл'), 'EQ power must read «Обработка выкл» on iOS');
  check((await page.locator('.eq-band-range').first().isDisabled()) === true, 'EQ bands must be disabled on iOS');
  check((await page.locator('.eq-preset').first().isDisabled()) === true, 'EQ presets must be disabled on iOS');
  check((await page.locator('.eq-off-note').innerText()).includes('напрямую'), 'iOS note explains direct audio path');
  check(errors.length === 0, `iPhone page errors: ${errors.slice(0, 2).join('; ')}`);
  await iphone.close();

  // ---- Desktop regression: Web Audio EQ graph is still used ----
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ru-RU' });
  await instrument(desktop);
  page = await desktop.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.onboarding-actions');
  await importAndPlay(page);
  const desktopState = await page.evaluate(() => ({
    audioContextCalls: window.__horizonAudioContextCalls,
    title: navigator.mediaSession?.metadata?.title ?? '',
  }));
  check(desktopState.audioContextCalls > 0, 'Desktop should still create the Web Audio equalizer graph');
  check(desktopState.title === 'After Midnight', 'Desktop Media Session metadata missing');
  await page.locator('[data-testid="player-eq-btn"]').click();
  await page.waitForSelector('.eq-modal');
  check((await page.locator('[data-testid="eq-ios-note"]').count()) === 0, 'iOS EQ note must not appear on desktop');
  check((await page.locator('.eq-power').isDisabled()) === false, 'EQ must remain available on desktop');
  await desktop.close();

  console.log(`✓ iOS background-audio checks passed: ${checks}`);
} catch (error) {
  console.error('✗ iOS background-audio check failed:', error.message);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => undefined);
  server.kill();
}
