#!/usr/bin/env node
/**
 * Persistence checks for "Сохранить в браузер" (OPFS local library):
 * - non-FS browser flow (like iPhone Safari): import, like, custom cover, reload, offline reload;
 * - upgrading an existing session-only library without losing likes/covers;
 * - adding more files into the same browser library without duplicates.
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
const PORT = Number(process.env.HORIZON_TEST_PORT || 4197);
const BASE_PATH = '/horizon-pages/';
const BASE = `http://127.0.0.1:${PORT}${BASE_PATH}`;
const manifest = JSON.parse(await readFile(join(__dirname, 'fixtures', 'manifest.json'), 'utf8'));
const fixturePaths = manifest.tracks.map((track) => join(__dirname, 'fixtures', track.audio));
const hiresPath = join(__dirname, 'fixtures', manifest.hires[0].audio);
const customCoverPath = join(__dirname, 'fixtures', manifest.customCover);
const TRACK_COUNT = fixturePaths.length;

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
  ['tools/serve.mjs', '--no-open', '--strict-port', '--port', String(PORT), '--base', BASE_PATH],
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

async function dismissToasts(page) {
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((toast) => toast.click()));
  await delay(150);
}

async function waitRows(page, count, timeout = 45000) {
  await page.waitForFunction((expected) => document.querySelectorAll('.track-row').length === expected, count, {
    timeout,
  });
}

async function trackRow(page, title) {
  return page
    .locator('.track-row')
    .filter({ has: page.locator('.track-name', { hasText: new RegExp(`^${title}$`) }) })
    .first();
}

async function addCustomCover(page, title) {
  const row = await trackRow(page, title);
  await row.scrollIntoViewIfNeeded();
  await row.hover();
  await row.locator('.more-btn').click();
  await page.waitForSelector('[data-testid="context-menu"]');
  await page.getByRole('menuitem', { name: /^Заменить обложку/ }).click();
  await page.waitForSelector('.cover-modal');
  await page.locator('[data-testid="cover-file-input"]').setInputFiles(customCoverPath);
  await page.waitForSelector('.cover-editor-preview img');
  await page.waitForFunction(
    () => {
      const button = document.querySelector('[data-testid="cover-save"]');
      const image = document.querySelector('.cover-editor-preview img');
      return (
        button instanceof HTMLButtonElement &&
        !button.disabled &&
        image instanceof HTMLImageElement &&
        image.complete &&
        image.naturalWidth > 0
      );
    },
    null,
    { timeout: 15000 },
  );
  await page.locator('[data-testid="cover-save"]').click();
  await page.waitForSelector('.cover-modal', { state: 'detached' });
  await page.waitForTimeout(400);
  await dismissToasts(page);
}

async function readStorage(page) {
  return page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const library = await root.getDirectoryHandle('Horizon Local Library');
    let files = 0;
    const walk = async (directory) => {
      for await (const [, handle] of directory.entries()) {
        if (handle.kind === 'directory') await walk(handle);
        else files += 1;
      }
    };
    await walk(library);
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('volna-db');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const sources = await new Promise((resolve, reject) => {
      const request = db.transaction('sources', 'readonly').objectStore('sources').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    const prefs = JSON.parse(localStorage.getItem('horizon:prefs:v1') || '{}');
    return {
      files,
      sources: sources.map((source) => ({ name: source.name, storage: source.storage || '', id: source.id })),
      likedIds: prefs.likedIds || [],
      playlists: prefs.playlists || [],
    };
  });
}

let browser;
try {
  if (!(await waitServer())) throw new Error(`Server did not start:\n${serverLog}`);
  browser = await chromium.launch({ executablePath: findChrome(), headless: true });

  // ---- Flow 1: non-FS browser (simulates Safari/phone persistence) ----
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ru-RU' });
  await context.addInitScript(() => {
    try {
      Object.defineProperty(window, 'showDirectoryPicker', { value: undefined, configurable: true });
    } catch {
      // ignore
    }
  });
  let page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.onboarding-actions');
  check(
    (await page.locator('[data-testid="onboarding-add"]').innerText()).includes('Сохранить музыку в браузер'),
    'Non-FS onboarding should lead with «Сохранить музыку в браузер»',
  );
  check((await page.locator('[data-testid="onboarding-save"]').count()) === 0, 'no duplicate save button on non-FS');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('[data-testid="onboarding-add"]').click(),
  ]);
  await chooser.setFiles(fixturePaths);
  await page.waitForSelector('.track-row', { timeout: 30000 });
  await waitRows(page, TRACK_COUNT, 60000);
  check((await page.locator('.track-row').count()) === TRACK_COUNT, `all ${TRACK_COUNT} tracks imported`);
  await dismissToasts(page);

  const initial = await readStorage(page);
  check(initial.files === TRACK_COUNT, `OPFS has ${TRACK_COUNT} files, got ${initial.files}`);
  check(
    initial.sources.some((source) => source.storage === 'browser' && source.name === 'Horizon Local Library'),
    'OPFS source is stored in IndexedDB as browser storage',
  );

  const firstRow = await trackRow(page, 'After Midnight');
  await firstRow.locator('.like-btn').click();
  await page.waitForFunction(() => !!document.querySelector('.track-row .like-btn.is-liked'));
  await addCustomCover(page, 'After Midnight');
  const coverBefore = await (await trackRow(page, 'After Midnight')).locator('.track-cover img').getAttribute('src');
  check((coverBefore || '').startsWith('blob:'), 'custom cover applied before reload');
  await page.reload({ waitUntil: 'networkidle' });
  await waitRows(page, TRACK_COUNT);
  check((await page.locator('.onboarding-actions').count()) === 0, 'library restored without onboarding');
  check((await page.locator('.track-row .like-btn.is-liked').count()) === 1, 'like restored after reload');
  const restoredRow = await trackRow(page, 'After Midnight');
  const coverAfter = await restoredRow.locator('.track-cover img').getAttribute('src');
  check((coverAfter || '').startsWith('blob:'), 'custom cover restored after reload');
  await page.waitForFunction(() => {
    const image = document.querySelector('.track-cover img');
    return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
  });
  const restored = await readStorage(page);
  check(restored.files === TRACK_COUNT && restored.likedIds.length === 1, 'OPFS files and likes survive reload');

  // Offline reload must work from the service worker shell + OPFS library.
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitRows(page, TRACK_COUNT, 30000);
  await context.setOffline(false);
  check((await page.locator('.track-row .like-btn.is-liked').count()) === 1, 'like restored offline');

  // Add one more track into the same browser library: no duplicates on reload.
  await page.locator('#browser-file-input').setInputFiles([hiresPath]);
  await page.waitForFunction(
    (expected) => document.querySelectorAll('.track-row').length === expected,
    TRACK_COUNT + 1,
    { timeout: 30000 },
  );
  await dismissToasts(page);
  await page.reload({ waitUntil: 'networkidle' });
  await waitRows(page, TRACK_COUNT + 1);
  check((await page.locator('.track-row').count()) === TRACK_COUNT + 1, 'incremental browser import persists');
  await context.close();

  // ---- Flow 2: migrate existing session-only library to the browser copy ----
  const context2 = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ru-RU' });
  page = await context2.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.onboarding-actions');
  await page.locator('#file-input').setInputFiles(fixturePaths.slice(0, 3));
  await waitRows(page, 3);
  await dismissToasts(page);
  const sessionRow = await trackRow(page, 'After Midnight');
  await sessionRow.locator('.like-btn').click();
  await addCustomCover(page, 'After Midnight');
  check((await page.locator('.track-row .like-btn.is-liked').count()) === 1, 'session like set');
  await page.locator('.sidebar-add-playlist').click();
  await page.waitForSelector('.playlist-form');
  await page.locator('.playlist-form input').fill('Переезд');
  await page.locator('.playlist-form button[type="submit"]').click();
  await page.waitForSelector('.playlist-empty');
  await page.getByRole('link', { name: 'Перейти к трекам' }).click();
  await page.waitForSelector('.track-row');
  const playlistSourceRow = await trackRow(page, 'After Midnight');
  await playlistSourceRow.scrollIntoViewIfNeeded();
  await playlistSourceRow.hover();
  await playlistSourceRow.locator('.more-btn').click();
  await page.waitForSelector('[data-testid="context-menu"]');
  await page.getByRole('menuitem', { name: 'Добавить в плейлист…' }).click();
  await page.waitForSelector('.picker-list');
  await page.locator('.picker-row').filter({ hasText: 'Переезд' }).first().click();
  await page.waitForSelector('.picker-list', { state: 'detached' });
  await page.waitForTimeout(300);
  await dismissToasts(page);

  await page.locator('.sidebar-bottom button').click();
  await page.waitForSelector('[data-testid="pick-browser"]');
  await page.locator('#browser-file-input').setInputFiles(fixturePaths.slice(0, 3));
  await page.waitForFunction(
    () => Array.from(document.querySelectorAll('.toast-success')).some((toast) => toast.textContent?.includes('Сохранено в браузер')),
    null,
    { timeout: 45000 },
  );
  await page.waitForTimeout(500);
  await dismissToasts(page);
  check((await page.locator('.track-row').count()) === 3, 'session tracks replaced 1:1, no duplicates');
  check((await page.locator('.track-row .like-btn.is-liked').count()) === 1, 'like migrated to browser source');
  const migratedCover = await (await trackRow(page, 'After Midnight')).locator('.track-cover img').getAttribute('src');
  check((migratedCover || '').startsWith('blob:'), 'cover migrated to browser source');
  const afterMigration = await readStorage(page);
  const migratedPlaylist = afterMigration.playlists.find((playlist) => playlist.name === 'Переезд');
  check(
    !!migratedPlaylist &&
      migratedPlaylist.trackIds.length === 1 &&
      afterMigration.likedIds.includes(migratedPlaylist.trackIds[0]),
    'playlist migrated to the persistent browser track id',
  );
  await page.reload({ waitUntil: 'networkidle' });
  await waitRows(page, 3);
  check((await page.locator('.track-row .like-btn.is-liked').count()) === 1, 'migrated like survives reload');
  check(
    ((await (await trackRow(page, 'After Midnight')).locator('.track-cover img').getAttribute('src')) || '').startsWith('blob:'),
    'migrated cover survives reload',
  );
  const afterMigrationReload = await readStorage(page);
  check(
    afterMigrationReload.playlists.some((playlist) => playlist.name === 'Переезд' && playlist.trackIds.length === 1),
    'migrated playlist survives reload',
  );
  await context2.close();

  // ---- Flow 3: restore covers/likes even after the session library was already lost on reload ----
  const context3 = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ru-RU' });
  page = await context3.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.onboarding-actions');
  await page.locator('#file-input').setInputFiles(fixturePaths.slice(0, 3));
  await waitRows(page, 3);
  await dismissToasts(page);
  await (await trackRow(page, 'After Midnight')).locator('.like-btn').click();
  await page.waitForFunction(() => !!document.querySelector('.track-row .like-btn.is-liked'));
  await addCustomCover(page, 'After Midnight');
  // A normal reload drops session tracks — exactly the situation the user hit.
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('.boot-splash'));
  check((await page.locator('.track-row').count()) === 0, 'session library is gone after reload (as expected)');
  await page.locator('#browser-file-input').setInputFiles(fixturePaths.slice(0, 3));
  await waitRows(page, 3);
  await page.waitForFunction(
    () => Array.from(document.querySelectorAll('.toast-success')).some((toast) => toast.textContent?.includes('Сохранено в браузер')),
    null,
    { timeout: 45000 },
  );
  await page.waitForTimeout(300);
  await dismissToasts(page);
  check((await page.locator('.track-row .like-btn.is-liked').count()) === 1, 'orphan like restored from IndexedDB');
  check(
    ((await (await trackRow(page, 'After Midnight')).locator('.track-cover img').getAttribute('src')) || '').startsWith('blob:'),
    'orphan custom cover restored from IndexedDB',
  );
  await page.reload({ waitUntil: 'networkidle' });
  await waitRows(page, 3);
  check((await page.locator('.track-row .like-btn.is-liked').count()) === 1, 'restored like survives another reload');
  check(
    ((await (await trackRow(page, 'After Midnight')).locator('.track-cover img').getAttribute('src')) || '').startsWith('blob:'),
    'restored cover survives another reload',
  );
  await context3.close();

  // ---- Flow 4: Safari may not persist the OPFS handle in IndexedDB at all ----
  // Simulate a missing "sources" record and verify the library is re-opened by
  // its fixed OPFS directory name on the next launch.
  const context4 = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ru-RU' });
  await context4.addInitScript(() => {
    try {
      Object.defineProperty(window, 'showDirectoryPicker', { value: undefined, configurable: true });
    } catch {
      // ignore
    }
  });
  page = await context4.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.onboarding-actions');
  const [chooser4] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('[data-testid="onboarding-add"]').click(),
  ]);
  await chooser4.setFiles(fixturePaths.slice(0, 2));
  await waitRows(page, 2);
  await dismissToasts(page);
  await (await trackRow(page, 'After Midnight')).locator('.like-btn').click();
  await page.waitForFunction(() => !!document.querySelector('.track-row .like-btn.is-liked'));
  await addCustomCover(page, 'After Midnight');
  const beforeWipe = await readStorage(page);
  check(beforeWipe.sources.some((source) => source.storage === 'browser'), 'browser source exists before wipe');
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('volna-db');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('sources', 'readwrite');
      tx.objectStore('sources').clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload({ waitUntil: 'networkidle' });
  await waitRows(page, 2);
  check((await page.locator('.track-row').count()) === 2, 'OPFS library restored without a stored source handle');
  check((await page.locator('.track-row .like-btn.is-liked').count()) === 1, 'like survives missing source handle');
  check(
    ((await (await trackRow(page, 'After Midnight')).locator('.track-cover img').getAttribute('src')) || '').startsWith('blob:'),
    'cover survives missing source handle',
  );
  const afterRestore = await readStorage(page);
  check(afterRestore.sources.some((source) => source.storage === 'browser'), 'source record is restored automatically');
  await context4.close();

  console.log(`✓ Browser-local library checks passed: ${checks}`);
} catch (error) {
  console.error('✗ Browser-local library check failed:', error.message);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => undefined);
  server.kill();
}
