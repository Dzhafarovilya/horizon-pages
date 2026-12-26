#!/usr/bin/env node
/**
 * Release radar (Option 1): mocked iTunes Search/Lookup API, deterministic
 * dates, tests matching, new badges, filters, caching, manual artist match.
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
const PORT = Number(process.env.HORIZON_TEST_PORT || 4200);
const BASE = `http://127.0.0.1:${PORT}/horizon-pages/`;
const manifest = JSON.parse(await readFile(join(__dirname, 'fixtures', 'manifest.json'), 'utf8'));
const fixturePaths = manifest.tracks.map((track) => join(__dirname, 'fixtures', track.audio));
const coverBytes = await readFile(join(__dirname, 'fixtures', 'custom-cover.jpg'));
const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const dateAgo = (days) => new Date(now - days * DAY).toISOString().slice(0, 10);
const dateAhead = (days) => new Date(now + days * DAY).toISOString().slice(0, 10);
const art = 'https://is1-ssl.mzstatic.com/image/thumb/release/100x100bb.jpg';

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

const CATALOG = {
  vesper: {
    artist: { artistId: 100001, artistName: 'Vesper', primaryGenreName: 'Synthwave' },
    albums: [
      { collectionId: 710001, collectionName: 'After Midnight (Deluxe)', days: -5, tracks: 16 },
      { collectionId: 710002, collectionName: 'Neon Rain - Single', days: -12, tracks: 1 },
      { collectionId: 710003, collectionName: 'Midnight Archive', days: -800, tracks: 12 },
      { collectionId: 710004, collectionName: 'Early Echoes - EP', days: -420, tracks: 5 },
    ],
  },
  sable: {
    artist: { artistId: 100002, artistName: 'Sable', primaryGenreName: 'Dream Pop' },
    albums: [
      { collectionId: 720001, collectionName: 'Velvet Static (Live)', days: -3, tracks: 9 },
      { collectionId: 720002, collectionName: 'Slow Bloom - Single', days: -18, tracks: 1 },
      { collectionId: 720003, collectionName: 'Velvet Static', days: -400, tracks: 10 },
    ],
  },
  hollow: {
    artist: { artistId: 100003, artistName: 'The Hollow', primaryGenreName: 'Dark Rock' },
    albums: [
      { collectionId: 730001, collectionName: 'Smoke Signals', days: 5, tracks: 11 },
      { collectionId: 730002, collectionName: 'Wildfire - EP', days: -10, tracks: 5 },
      { collectionId: 730003, collectionName: 'Ashes & Wine', days: -500, tracks: 12 },
    ],
  },
  nocturne: {
    artist: { artistId: 100004, artistName: 'Nocturne', primaryGenreName: 'Ambient' },
    albums: [
      { collectionId: 740001, collectionName: 'Rain on Glass - Single', days: -25, tracks: 1 },
      { collectionId: 740002, collectionName: 'Eclipse', days: -700, tracks: 8 },
    ],
  },
  // Not an exact match; only manual selection should link this one.
  aurelia: {
    artist: { artistId: 100005, artistName: 'Aurelia Ensemble', primaryGenreName: 'Classical' },
    albums: [
      { collectionId: 750001, collectionName: 'Thorn Crown', days: -2, tracks: 7 },
      { collectionId: 750002, collectionName: 'Velvet Rope', days: -300, tracks: 10 },
    ],
  },
};

function artistResults(term) {
  const q = term.trim().toLowerCase();
  if (q === 'aurelia') {
    return [CATALOG.aurelia.artist, { artistId: 100009, artistName: 'Aurelia Tribute Band', primaryGenreName: 'Rock' }];
  }
  for (const [key, value] of Object.entries(CATALOG)) {
    if (key === 'aurelia') continue;
    const exact = q === value.artist.artistName.toLowerCase() || (q === 'the hollow' && key === 'hollow');
    if (exact) {
      return [
        { artistId: value.artist.artistId + 1000, artistName: `${value.artist.artistName} Tribute`, primaryGenreName: 'Pop' },
        value.artist,
      ];
    }
  }
  return [];
}

function lookupResults(id) {
  const entry = Object.values(CATALOG).find((value) => value.artist.artistId === id);
  if (!entry) return [];
  return [
    { wrapperType: 'artist', artistType: 'Artist', ...entry.artist },
    ...entry.albums.map((album) => ({
      wrapperType: 'collection',
      collectionType: 'Album',
      artistId: entry.artist.artistId,
      artistName: entry.artist.artistName,
      collectionId: album.collectionId,
      collectionName: album.collectionName,
      releaseDate: `${album.days >= 0 ? dateAhead(album.days) : dateAgo(-album.days)}T07:00:00Z`,
      trackCount: album.tracks,
      artworkUrl100: art,
      collectionViewUrl: `https://music.apple.com/us/album/test/${album.collectionId}`,
    })),
  ];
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

let browser;
try {
  if (!(await waitServer())) throw new Error(`Server did not start:\n${serverLog}`);
  browser = await chromium.launch({ executablePath: findChrome(), headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ru-RU' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let calls = [];
  await page.route('https://itunes.apple.com/**', async (route) => {
    const url = new URL(route.request().url());
    calls.push(`${url.pathname}?${url.searchParams.toString()}`);
    let results = [];
    if (url.pathname === '/search') results = artistResults(url.searchParams.get('term') || '');
    else if (url.pathname === '/lookup') results = lookupResults(Number(url.searchParams.get('id')));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ resultCount: results.length, results }),
    });
  });
  await page.route('https://is1-ssl.mzstatic.com/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'image/jpeg', body: coverBytes });
  });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.onboarding-actions');
  await page.locator('#browser-file-input').setInputFiles(fixturePaths);
  await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 12, null, { timeout: 30000 });
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((toast) => toast.click()));

  await page.locator('.sidebar a[href="#/releases"]').click();
  await page.waitForSelector('.releases-page');
  await page.waitForSelector('[data-testid="release-card"]', { timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector('[data-testid="releases-progress"]'), null, { timeout: 30000 });

  check((await page.locator('[data-testid="release-card"]').count()) === 12, 'initial feed should contain 12 releases from 4 matched artists');
  const titles = await page.locator('.release-title').allInnerTexts();
  check(titles.includes('After Midnight (Deluxe)'), 'new Vesper album missing');
  check(titles.includes('Neon Rain'), 'single title should be cleaned of " - Single" suffix');
  check(titles.includes('Smoke Signals'), 'upcoming release missing');
  check(titles.includes('Wildfire'), 'EP title should be cleaned of " - EP" suffix');
  check((await page.locator('.release-new').count()) === 6, 'expected 6 new releases in the last 30 days');
  check((await page.locator('.release-upcoming').count()) === 1, 'expected one upcoming release');
  const releaseKinds = (await page.locator('.release-kind').allInnerTexts()).map((value) => value.toLocaleLowerCase('ru'));
  check(releaseKinds.includes('сингл'), 'release type Сингл missing');
  check(releaseKinds.includes('ep'), 'release type EP missing');
  check((await page.getByTestId('releases-new-summary').innerText()).includes('6'), 'new summary should say 6');
  check((await page.locator('[data-testid="releases-artists"]').getAttribute('open')) !== null, 'artist details should open when someone is unmatched');
  check((await page.locator('[data-testid="release-artist-aurelia"]').innerText()).includes('не найден'), 'Aurelia should be unmatched automatically');
  check(calls.some((call) => call.startsWith('/search?')), 'iTunes artist search was called');
  check(calls.filter((call) => call.startsWith('/lookup?')).length === 4, 'lookup should be called for 4 matched artists');

  // Cover artwork is requested at 600x600 and the Apple Music link is external.
  const artworkSrc = await page.locator('.release-cover img').first().getAttribute('src');
  check((artworkSrc || '').includes('600x600bb'), 'artwork URL should be upgraded to 600x600');
  const href = await page.locator('[data-testid="release-link"]').first().getAttribute('href');
  check((href || '').startsWith('https://music.apple.com/'), 'release link should point to Apple Music');
  check((await page.locator('[data-testid="release-link"]').first().getAttribute('target')) === '_blank', 'external link opens a new tab');

  // New filter only shows releases from the last 30 days (not the upcoming one).
  await page.locator('[data-testid="releases-filter-new"]').click();
  await page.waitForTimeout(200);
  check((await page.locator('[data-testid="release-card"]').count()) === 6, 'new filter should show 6 recent releases');
  await page.locator('[data-testid="releases-filter-all"]').click();
  await page.waitForTimeout(200);
  check((await page.locator('[data-testid="release-card"]').count()) === 12, 'all filter should show 12 releases');

  // Cache: reload must not hit the network again within the 6h TTL.
  const callsBeforeReload = calls.length;
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="release-card"]', { timeout: 10000 });
  check((await page.locator('[data-testid="release-card"]').count()) === 12, 'cached feed should render after reload');
  check(calls.length === callsBeforeReload, 'fresh cache should not trigger API calls on reload');

  // Manual matching for Aurelia.
  await page.locator('[data-testid="release-artist-aurelia"]').click();
  await page.waitForSelector('#release-match-title');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="release-match-select"]').length >= 2, null, {
    timeout: 10000,
  });
  const candidates = await page.locator('.release-match-copy strong').allInnerTexts();
  check(candidates.includes('Aurelia Ensemble'), 'manual search should show catalog candidates');
  await page
    .locator('.release-match-list li')
    .filter({ hasText: 'Aurelia Ensemble' })
    .locator('[data-testid="release-match-select"]')
    .click();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.release-title')).some((title) => title.textContent?.trim() === 'Thorn Crown'), null, { timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector('[data-testid="releases-progress"]'), null, { timeout: 15000 });
  check((await page.locator('[data-testid="release-card"]').count()) === 14, 'manually matched artist adds their releases');
  check((await page.locator('[data-testid="release-artist-aurelia"]').textContent()).includes('Aurelia Ensemble'), 'artist chip should show manual match');
  check((await page.locator('[data-testid="releases-artists"]').getAttribute('open')) === null, 'unmatched details closes after matching');

  // Manual refresh always asks the API again; manual match survives reload.
  const callsBeforeRefresh = calls.length;
  await page.locator('[data-testid="releases-refresh"]').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="releases-progress"]'), null, { timeout: 30000 });
  check(calls.length > callsBeforeRefresh, 'manual refresh should call the API');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.release-title')).some((title) => title.textContent?.trim() === 'Thorn Crown'), null, { timeout: 10000 });
  check((await page.locator('[data-testid="release-artist-aurelia"]').textContent()).includes('Aurelia Ensemble'), 'manual match is cached after reload');
  check(errors.length === 0, `release page errors: ${errors.slice(0, 2).join('; ')}`);

  // Mobile layout smoke: one column and readable cards.
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'ru-RU' });
  const mobilePage = await mobile.newPage();
  await mobilePage.route('https://itunes.apple.com/**', async (route) => {
    const url = new URL(route.request().url());
    const results = url.pathname === '/search' ? artistResults(url.searchParams.get('term') || '') : lookupResults(Number(url.searchParams.get('id')));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ resultCount: results.length, results }) });
  });
  await mobilePage.route('https://is1-ssl.mzstatic.com/**', async (route) => route.fulfill({ status: 200, contentType: 'image/jpeg', body: coverBytes }));
  await mobilePage.goto(BASE, { waitUntil: 'networkidle' });
  await mobilePage.waitForSelector('.onboarding-actions');
  await mobilePage.locator('#browser-file-input').setInputFiles(fixturePaths.slice(0, 3));
  await mobilePage.waitForFunction(() => document.querySelectorAll('.track-row').length === 3, null, { timeout: 30000 });
  await mobilePage.evaluate(() => document.querySelectorAll('.toast').forEach((toast) => toast.click()));
  await mobilePage.locator('.topbar-menu-btn').tap();
  await mobilePage.waitForSelector('.sidebar.is-open');
  await mobilePage.locator('.sidebar a[href="#/releases"]').tap();
  await mobilePage.waitForSelector('[data-testid="release-card"]', { timeout: 30000 });
  check((await mobilePage.locator('.releases-page').count()) === 1, 'mobile releases page renders');
  check(
    await mobilePage.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.release-card'));
      if (cards.length < 2) return true;
      const first = cards[0].getBoundingClientRect();
      const second = cards[1].getBoundingClientRect();
      return Math.abs(first.left - second.left) < 2 && second.top >= first.bottom - 1;
    }),
    'mobile release cards should stack in one column',
  );
  await mobile.close();

  console.log(`✓ Release radar checks passed: ${checks}`);
  await context.close();
} catch (error) {
  console.error('✗ Release radar check failed:', error.message);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => undefined);
  server.kill();
}
