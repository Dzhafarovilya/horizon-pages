#!/usr/bin/env node
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { cp, mkdir, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const PORT = Number(process.env.HORIZON_TEST_PORT || 4186);
const BASE_PATH = (() => {
  const raw = process.env.HORIZON_BASE || '/';
  return `/${raw.replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/$/, '/');
})();
const BASE = `http://127.0.0.1:${PORT}${BASE_PATH}`;
const SHOTS = join(ROOT, 'docs', 'screenshots');

function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const candidates =
    process.platform === 'win32'
      ? [
          'C:/Program Files/Google/Chrome/Application/chrome.exe',
          'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
          'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
          'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            '/Applications/Chromium.app/Contents/MacOS/Chromium',
          ]
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error('Не найден Chrome/Edge. Укажите путь в переменной CHROME_PATH.');
  }
  return found;
}

const fixtureManifest = JSON.parse(await readFile(join(__dirname, 'fixtures', 'manifest.json'), 'utf8'));
const fixtureTracks = fixtureManifest.tracks;
const fixturePaths = fixtureTracks.map((track) => join(__dirname, 'fixtures', track.audio));
const hiresFixture = fixtureManifest.hires[0];
const hiresPath = join(__dirname, 'fixtures', hiresFixture.audio);
const coverlessFixture = fixtureManifest.coverless[0];
const coverlessPath = join(__dirname, 'fixtures', coverlessFixture.audio);
const customCoverPath = join(__dirname, 'fixtures', fixtureManifest.customCover);

let checks = 0;
const check = (condition, message) => {
  checks += 1;
  if (!condition) throw new Error(message);
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function trackRow(page, title, scope = '') {
  const name = page.locator('.track-name').filter({ hasText: new RegExp(`^${escapeRegex(title)}$`) });
  const rows = scope ? page.locator(`${scope} .track-row`) : page.locator('.track-row');
  return rows.filter({ has: name }).first();
}

function albumCard(page, title) {
  const name = page.locator('.card-title').filter({ hasText: new RegExp(`^${escapeRegex(title)}$`) });
  return page.locator('.album-card').filter({ has: name }).first();
}

async function dismissToasts(page) {
  for (let i = 0; i < 8; i += 1) {
    const count = await page.locator('.toast').count();
    if (count === 0) break;
    await page.locator('.toast').first().click({ force: true }).catch(() => undefined);
    await page.waitForTimeout(120);
  }
}

async function waitTitle(page, title) {
  await page.waitForFunction(
    (expected) => document.querySelector('[data-testid="player-title"]')?.textContent?.trim() === expected,
    title,
    { timeout: 10000 },
  );
}

async function scrollTop(page) {
  await page.evaluate(() => {
    document.querySelector('.main')?.scrollTo({ top: 0 });
  });
  await page.waitForTimeout(200);
}

async function shot(page, name) {
  await dismissToasts(page);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, name) });
}

async function addToPlaylist(page, title, playlistName) {
  const row = trackRow(page, title);
  await row.scrollIntoViewIfNeeded();
  await row.hover();
  await row.locator('.more-btn').click();
  await page.waitForSelector('[data-testid="context-menu"]');
  await page.getByRole('menuitem', { name: 'Добавить в плейлист…' }).click();
  await page.waitForSelector('.picker-list');
  await page
    .locator('.picker-row')
    .filter({ hasText: playlistName })
    .first()
    .click();
  await page.waitForSelector('.picker-list', { state: 'detached' });
  await page.waitForTimeout(250);
}

function attachErrorCollector(page, sink) {
  page.on('console', (message) => {
    if (message.type() === 'error') sink.push(message.text());
  });
  page.on('pageerror', (error) => sink.push(`PAGEERROR: ${error.message}`));
}

async function installAudioSpy(context) {
  await context.addInitScript(() => {
    const Original = window.AudioContext;
    if (!Original) return;
    window.__horizonAudio = { contexts: 0, filters: 0, sources: 0, lastContext: null, biquads: [] };
    window.AudioContext = class extends Original {
      constructor(...args) {
        super(...args);
        window.__horizonAudio.contexts += 1;
        window.__horizonAudio.lastContext = this;
      }
      createBiquadFilter() {
        window.__horizonAudio.filters += 1;
        const filter = super.createBiquadFilter();
        window.__horizonAudio.biquads.push(filter);
        return filter;
      }
      createMediaElementSource(element) {
        window.__horizonAudio.sources += 1;
        return super.createMediaElementSource(element);
      }
    };
  });
}

function audioSpyState(page) {
  return page.evaluate(() => ({
    state: window.__horizonAudio?.lastContext?.state ?? null,
    contexts: window.__horizonAudio?.contexts ?? 0,
    filters: window.__horizonAudio?.filters ?? 0,
    sources: window.__horizonAudio?.sources ?? 0,
    gains: (window.__horizonAudio?.biquads ?? []).map((filter) => Math.round(filter.gain.value * 100) / 100),
  }));
}

async function flow(name, fn) {
  process.stdout.write(`\n▸ ${name}\n`);
  try {
    return await fn();
  } catch (error) {
    throw new Error(`${name}: ${error.message}`);
  }
}

await mkdir(SHOTS, { recursive: true });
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

async function serverReady() {
  for (let i = 0; i < 70; i += 1) {
    try {
      const response = await fetch(BASE);
      if (response.ok) return true;
    } catch {
      // still starting
    }
    await delay(200);
  }
  return false;
}

let browser;
const testDir = join(ROOT, 'dist', '__test');
try {
  if (!(await serverReady())) {
    throw new Error(`Локальный сервер не запустился на ${BASE}.\n${serverLog}`);
  }
  browser = await chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });

  const desktopErrors = [];

  await flow('Онбординг и импорт локальной библиотеки', async () => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'ru-RU',
      colorScheme: 'dark',
    });
    await installAudioSpy(context);
    const page = await context.newPage();
    attachErrorCollector(page, desktopErrors);
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('.onboarding-actions');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(
      () => {
        const images = Array.from(document.querySelectorAll('.onboarding-fan-card img'));
        return images.length >= 4 && images.every((image) => image.complete && image.naturalWidth > 0);
      },
      null,
      { timeout: 15000 },
    );
    check((await page.locator('.onboarding-title, .onboarding-lead').count()) === 0, 'Заголовок и описание онбординга должны быть удалены');
    const onboardingCopy = await page.locator('.onboarding-copy').innerText();
    check(!onboardingCopy.includes('Твоя музыка') && !onboardingCopy.includes('Без страха'), 'Удалённые строки остались на онбординге');
    check(!onboardingCopy.includes('тёмный локальный плеер'), 'Удалённое описание осталось на онбординге');
    check((await page.title()).includes('Horizon'), 'Заголовок вкладки не переименован в Horizon');
    check((await page.locator('.brand-word').first().innerText()).includes('Horizon'), 'Логотип не переименован в Horizon');
    check((await page.locator('.sidebar .brand img, .sidebar .brand svg, .topbar-mobile-brand img, .topbar-mobile-brand svg').count()) === 0, 'Иконка-логотип должна быть убрана из шапки и сайдбара');
    check((await page.locator('.sidebar .brand').innerText()).trim() === 'Horizon.', 'В шапке должна остаться только текстовая надпись Horizon.');
    check((await page.locator('.onboarding-chip-label').innerText()).toLowerCase().includes('горизонт') || (await page.locator('.onboarding-chip-label').innerText()).toLowerCase().includes('horizon'), 'Чип эквалайзера не переименован');
    check((await page.locator('.onboarding-art-note').innerText()).includes('Horizon'), 'Подпись на обложке не переименована');
    check((await page.locator('.sidebar-bottom button').count()) === 1, 'Внизу сайдбара должна остаться одна кнопка');
    check((await page.locator('.sidebar-bottom').innerText()).trim() === 'Добавить музыку', 'Внизу сайдбара остались лишние подписи');
    check((await page.locator('.sidebar-bottom .sidebar-import-card, .sidebar-bottom .sidebar-import-eyebrow, .sidebar-bottom .sidebar-import-title').count()) === 0, 'Внизу сайдбара остались логотип или описания');
    check((await page.locator('.onboarding-art .onboarding-fan-card').count()) === 4, 'На онбординге не 4 тёмные обложки');
    await shot(page, '01-onboarding.png');

    await page.locator('#file-input').setInputFiles(fixturePaths);
    await page.waitForSelector('.track-row');
    await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 12, null, { timeout: 30000 });
    check((await page.locator('.track-row').count()) === 12, 'Ожидалось 12 треков из тестовых фикстур');
    const titles = await page.locator('.track-row .track-name').allInnerTexts();
    check(titles.includes('After Midnight'), 'Нет трека «After Midnight»');
    check(titles.includes('Eclipse'), 'Нет трека «Eclipse»');
    check(titles.includes('Thorn Crown'), 'Нет трека «Thorn Crown»');
    const covers = await page.locator('.track-cover img').count();
    check(covers === 12, `Ожидалось 12 обложек из тегов, найдено ${covers}`);
    await dismissToasts(page);
    await page.waitForTimeout(500);
    return { context, page };
  }).then(async (desktop) => {
    // Continue in the same context for the main walkthrough.
    const { context, page } = desktop;
    await flow('Любимые треки, плейлист и главная', async () => {
      for (const likedTitle of ['Thorn Crown', 'Crimson Hour', 'Slow Bloom']) {
        const row = trackRow(page, likedTitle);
        await row.scrollIntoViewIfNeeded();
        await row.locator('.like-btn').click();
        await page.waitForTimeout(220);
      }
      await dismissToasts(page);
      check((await page.locator('.sidebar-liked-meta').innerText()) === '3 трека', 'Счётчик любимых треков не обновился');

      await page.locator('.sidebar-add-playlist').click();
      await page.waitForSelector('.playlist-form');
      await page.waitForFunction(() => document.activeElement?.matches('.playlist-form input'));
      await page.locator('.playlist-form input').fill('Ночной драйв');
      await page.locator('.playlist-form textarea').fill('Синтвейв, огни города и немного тишины.');
      await page.locator('.playlist-form button[type="submit"]').click();
      await page.waitForSelector('.playlist-empty');
      await page.getByRole('link', { name: 'Перейти к трекам' }).click();
      await page.waitForSelector('.track-row');

      for (const title of [
        'After Midnight',
        'Chrome Hearts',
        'Crimson Hour',
        'Eclipse',
        'Velvet Static',
      ]) {
        await addToPlaylist(page, title, 'Ночной драйв');
      }
      await dismissToasts(page);
      await page.locator('.sidebar-playlist').filter({ hasText: 'Ночной драйв' }).click();
      await page.waitForSelector('.playlist-page');
      await page.waitForFunction(() => document.querySelectorAll('.playlist-page .track-row').length === 5);
      check((await page.locator('.playlist-page .hero-title').innerText()) === 'Ночной драйв', 'Неверное имя плейлиста');
      check((await page.locator('.playlist-page .track-row').count()) === 5, 'В плейлисте должно быть 5 треков');
      check((await page.locator('.hero-description').innerText()).includes('Синтвейв'), 'Описание плейлиста не сохранилось');
      await dismissToasts(page);
      await scrollTop(page);
      await shot(page, '06-playlist.png');

      await page.locator('.sidebar .nav-item[href="#/"]').click();
      await page.waitForSelector('.home-greeting');
      await page.waitForTimeout(600);
      check((await page.locator('.quick-tile').count()) === 6, 'На главной должно быть 6 быстрых плиток');
      check((await page.locator('.playlist-card').count()) === 1, 'Плейлист не появился на главной');
      check((await page.locator('.artist-card').count()) === 5, 'На главной должно быть 5 исполнителей');
      check((await page.locator('.sidebar-liked-meta').innerText()) === '3 трека', 'Счётчик любимых на главной неверен');
      await dismissToasts(page);
      await scrollTop(page);
      await page.waitForFunction(() => {
        const image = document.querySelector('.home-art-card-1 img');
        return image && image.complete && image.naturalWidth > 0;
      });
      await shot(page, '02-home.png');
    });

    await flow('Медиатека, поиск, альбом и исполнитель', async () => {
      await page.locator('.sidebar a[href="#/library/tracks"]').click();
      await page.waitForSelector('.track-row');
      await page.waitForTimeout(500);
      await dismissToasts(page);
      await scrollTop(page);
      await shot(page, '03-library.png');

      await page.locator('.topbar-search-input').fill('After');
      await page.waitForSelector('.search-results');
      check(page.url().includes('#/search'), 'Поиск не открыл страницу результатов');
      const searchTitles = await page.locator('.search-results .track-name').allInnerTexts();
      check(searchTitles.includes('After Midnight'), 'Поиск не нашёл трек «After Midnight»');
      check((await page.locator('.search-results .album-card').count()) >= 1, 'Поиск не показал альбом');
      check((await page.locator('.search-summary').innerText()).includes('результат'), 'Сводка поиска неверна');
      await dismissToasts(page);
      await scrollTop(page);
      await shot(page, '04-search.png');
      await page.locator('.topbar-search-input').fill('');

      await page.locator('.sidebar a[href="#/library/tracks"]').click();
      await page.waitForSelector('.track-row');
      await page.locator('a[href="#/library/albums"]').first().click();
      await page.waitForSelector('.album-card');
      const album = albumCard(page, 'After Midnight');
      await album.locator('.album-card-link').click();
      await page.waitForSelector('.album-page');
      check((await page.locator('.album-page .hero-title').innerText()) === 'After Midnight', 'Неверный заголовок альбома');
      check((await page.locator('.album-page .track-row').count()) === 3, 'В альбоме должно быть 3 трека');
      await dismissToasts(page);
      await scrollTop(page);
      await shot(page, '05-album.png');

      await page.locator('.hero-meta-link').click();
      await page.waitForSelector('.artist-page');
      check((await page.locator('.artist-page .hero-title').innerText()) === 'Vesper', 'Неверный заголовок исполнителя');
      check((await page.locator('.artist-tracks .track-row').count()) === 3, 'У исполнителя должно быть 3 трека');
      check((await page.locator('.artist-page .album-card').count()) === 1, 'У исполнителя должен быть 1 альбом');
      await page.locator('.artist-page .collection-more .album-card-link').click();
      await page.waitForSelector('.album-page');
      check((await page.locator('.album-page .hero-title').innerText()) === 'After Midnight', 'Не удалось вернуться к альбому');
    });

    await flow('Воспроизведение, shuffle, repeat, громкость', async () => {
      await page.locator('.album-page .hero-actions .btn-accent').click();
      await page.waitForSelector('.player-bar [data-testid="play-toggle"][aria-label="Пауза"]', { timeout: 10000 });
      await waitTitle(page, 'After Midnight');
      await page.waitForFunction(
        () => {
          const value = document.querySelector('.player-time')?.textContent?.trim();
          return value && value !== '0:00';
        },
        null,
        { timeout: 8000 },
      );
      const playingTime = await page.locator('.player-time').first().innerText();
      check(playingTime !== '0:00', 'Время воспроизведения не идёт');

      // pause / resume
      await page.locator('.player-bar [data-testid="play-toggle"]').click();
      await page.waitForSelector('.player-bar [data-testid="play-toggle"][aria-label="Играть"]');
      const pausedAt = await page.locator('.player-time').first().innerText();
      await page.waitForTimeout(800);
      check((await page.locator('.player-time').first().innerText()) === pausedAt, 'Время меняется на паузе');
      await page.locator('.player-bar [data-testid="play-toggle"]').click();
      await page.waitForSelector('.player-bar [data-testid="play-toggle"][aria-label="Пауза"]');

      // next / next to the end
      await page.locator('.player-bar .ctrl-next').click();
      await waitTitle(page, 'Chrome Hearts');
      await page.locator('.player-bar .ctrl-next').click();
      await waitTitle(page, 'Crimson Hour');
      check(await page.locator('.player-bar .ctrl-next').isDisabled(), 'Кнопка «Следующий» должна быть недоступна в конце очереди');

      // prev (quickly, before the 3-second restart threshold)
      await page.locator('.player-bar .ctrl-prev').click();
      await waitTitle(page, 'Chrome Hearts');
      await page.locator('.player-bar .ctrl-prev').click();
      await waitTitle(page, 'After Midnight');

      // shuffle
      const shuffleButton = page.locator('.player-bar .ctrl-shuffle');
      check((await shuffleButton.getAttribute('aria-pressed')) === 'false', 'Shuffle должен быть выключен изначально');
      await shuffleButton.click();
      check((await shuffleButton.getAttribute('aria-pressed')) === 'true', 'Shuffle не включился');
      await shuffleButton.click();
      check((await shuffleButton.getAttribute('aria-pressed')) === 'false', 'Shuffle не выключился');

      // repeat cycle
      const repeatButton = page.locator('.player-bar .ctrl-repeat');
      check((await repeatButton.getAttribute('aria-label')) === 'Повтор выключен', 'Repeat должен быть выключен изначально');
      await repeatButton.click();
      check((await repeatButton.getAttribute('aria-label')) === 'Повтор всей очереди', 'Repeat all не включился');
      await repeatButton.click();
      check((await repeatButton.getAttribute('aria-label')) === 'Повтор одного трека', 'Repeat one не включился');
      await repeatButton.click();
      check((await repeatButton.getAttribute('aria-label')) === 'Повтор выключен', 'Repeat не выключился');

      // mute
      const muteButton = page.locator('.player-bar .volume-control button');
      check((await muteButton.getAttribute('aria-label')) === 'Выключить звук', 'Кнопка mute в неверном состоянии');
      await muteButton.click();
      check((await muteButton.getAttribute('aria-label')) === 'Включить звук', 'Mute не сработал');
      await muteButton.click();

      // Web Audio equalizer: 10 biquads, auto genre preset, manual preset, custom band.
      const graph = await audioSpyState(page);
      check(graph.state === 'running', 'AudioContext эквалайзера не запущен');
      check(graph.filters === 10 && graph.sources === 1, 'Web Audio граф эквалайзера построен неверно');

      await page.locator('[data-testid="player-eq-btn"]').click();
      await page.waitForSelector('.eq-modal');
      await page.waitForTimeout(550);
      check((await page.locator('.eq-auto-note').innerText()).includes('Synthwave'), 'Авто-режим не определил жанр Synthwave');
      check((await page.locator('.eq-preset.is-active .eq-preset-name').innerText()).includes('Synthwave'), 'Авто-пресет Synthwave не выбран');
      check((await page.locator('.eq-active-auto').count()) === 1, 'Нет отметки «лучший для жанра»');
      const autoGains = (await audioSpyState(page)).gains;
      check(autoGains.join('|') === '5|4|2.5|1|0|0.5|2|3|4.5|4.5', `Неверные gain-ы пресета Synthwave: ${autoGains.join('|')}`);
      await shot(page, '09-equalizer.png');

      await page.locator('.eq-preset').filter({ hasText: 'Rock' }).first().click();
      await page.waitForTimeout(500);
      check((await page.locator('.eq-preset.is-active .eq-preset-name').innerText()).includes('Rock'), 'Ручной пресет Rock не выбрался');
      check((await page.locator('.eq-switch').getAttribute('aria-checked')) === 'false', 'Ручной выбор пресета не выключил авто-режим');
      const rockGains = (await audioSpyState(page)).gains;
      check(rockGains.join('|') === '4.5|3.5|2|0|-1.5|-0.5|1.5|3|4.5|4', `Gain-ы Rock не применились к Web Audio: ${rockGains.join('|')}`);

      await page.locator('.eq-band-range').first().evaluate((el) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(el, '6');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.waitForTimeout(450);
      check((await page.locator('.eq-active-name').innerText()) === 'Пользовательская настройка', 'Ручная правка полосы не перевела пресет в пользовательский');
      check((await page.locator('.eq-band-range').first().inputValue()) === '6', 'Полоса 31 Гц не изменилась на +6 дБ');
      const customGains = (await audioSpyState(page)).gains;
      check(customGains[0] === 6, `Пользовательская полоса не применилась к Web Audio: ${customGains.join('|')}`);

      await page.locator('.eq-switch').click();
      await page.waitForTimeout(500);
      check((await page.locator('.eq-switch').getAttribute('aria-checked')) === 'true', 'Авто-режим не включился обратно');
      check((await page.locator('.eq-preset.is-active .eq-preset-name').innerText()).includes('Synthwave'), 'Авто-режим не вернул пресет Synthwave');
      await page.locator('.eq-modal .modal-close').click();
      await page.waitForSelector('.eq-modal', { state: 'detached' });
      await page.waitForTimeout(250);

      // like from the player
      await page.locator('.player-bar .player-like').click();
      await page.waitForTimeout(300);
      check((await page.locator('.sidebar-liked-meta').innerText()) === '4 трека', 'Лайк из плеера не попал в любимые');
      await dismissToasts(page);
    });

    await flow('Очередь, «Слушать следующим» и экран «Сейчас играет»', async () => {
      await page.locator('.sidebar-playlist').filter({ hasText: 'Ночной драйв' }).click();
      await page.waitForSelector('.playlist-page');
      await page.locator('.playlist-page .hero-actions .btn-accent').click();
      await page.waitForSelector('.player-bar [data-testid="play-toggle"][aria-label="Пауза"]');
      await waitTitle(page, 'After Midnight');

      // play "Eclipse" next
      const row = trackRow(page, 'Eclipse', '.playlist-page');
      await row.scrollIntoViewIfNeeded();
      await row.hover();
      await row.locator('.more-btn').click();
      await page.waitForSelector('[data-testid="context-menu"]');
      await page.getByRole('menuitem', { name: 'Играть следующим' }).click();
      await page.waitForTimeout(350);
      await dismissToasts(page);

      await page.locator('.player-queue-btn').click();
      await page.waitForSelector('[data-testid="queue-drawer"]');
      check((await page.locator('.queue-item').count()) === 4, 'В очереди должно быть 4 следующих трека');
      check((await page.locator('.queue-item .queue-track-title').first().innerText()) === 'Eclipse', '«Eclipse» не встало следующим');
      await shot(page, '08-queue.png');
      const queueTitles = await page.locator('.queue-item .queue-track-title').allInnerTexts();
      check(queueTitles.join('|') === 'Eclipse|Chrome Hearts|Crimson Hour|Velvet Static', `Неожиданный порядок очереди: ${queueTitles.join('|')}`);

      await page.locator('.queue-item-main').first().click();
      await waitTitle(page, 'Eclipse');
      await page.waitForTimeout(500);
      check((await page.locator('.player-bar [data-testid="play-toggle"]').getAttribute('aria-label')) === 'Пауза', 'Переход по очереди не запустил трек');
      check((await page.locator('.queue-item').count()) === 3, 'После перехода по очереди счётчик следующих треков неверен');
      await page.locator('.queue-remove').first().click();
      await page.waitForTimeout(250);
      check((await page.locator('.queue-item').count()) === 2, 'Удаление из очереди не сработало');
      const remaining = await page.locator('.queue-item .queue-track-title').allInnerTexts();
      check(remaining.join('|') === 'Crimson Hour|Velvet Static', `После удаления осталась неверная очередь: ${remaining.join('|')}`);
      await page.locator('.queue-close').click();
      await page.waitForSelector('[data-testid="queue-drawer"]', { state: 'detached' });

      // Now playing overlay
      await page.locator('[data-testid="player-title"]').click();
      await page.waitForSelector('[data-testid="now-playing"]');
      check((await page.locator('.now-playing .np-title').innerText()) === 'Eclipse', 'Экран «Сейчас играет» показывает не тот трек');
      await page.waitForFunction(() => {
        const image = document.querySelector('.np-cover img');
        return image && image.complete && image.naturalWidth > 0;
      });
      await page.waitForTimeout(500);
      await shot(page, '07-now-playing.png');
      await page.locator('[data-testid="np-playlist-btn"]').click();
      await page.waitForSelector('.picker-list');
      check((await page.locator('.picker-row.is-included').count()) === 1, 'Экран «Сейчас играет» не открыл выбор плейлиста');
      await page.locator('.modal-layer-upper .modal-close').click();
      await page.waitForSelector('.picker-list', { state: 'detached' });
      await page.locator('.now-playing .np-like').click();
      await page.waitForTimeout(250);
      check((await page.locator('.now-playing .np-like').getAttribute('aria-pressed')) === 'true', 'Лайк на экране «Сейчас играет» не сработал');
      await page.locator('.np-round-btn').click();
      await page.waitForSelector('[data-testid="now-playing"]', { state: 'detached' });
      await dismissToasts(page);

      // Add a track from outside the playlist to the queue
      await page.locator('.sidebar a[href="#/library/tracks"]').click();
      await page.waitForSelector('.track-row');
      const balcon = trackRow(page, 'Thorn Crown');
      await balcon.scrollIntoViewIfNeeded();
      await balcon.hover();
      await balcon.locator('.more-btn').click();
      await page.waitForSelector('[data-testid="context-menu"]');
      await page.getByRole('menuitem', { name: 'Добавить в очередь' }).click();
      await page.waitForTimeout(350);
      await dismissToasts(page);
      await page.locator('.player-queue-btn').click();
      await page.waitForSelector('[data-testid="queue-drawer"]');
      const withAdded = await page.locator('.queue-item .queue-track-title').allInnerTexts();
      check(withAdded.at(-1) === 'Thorn Crown', `«Thorn Crown» не добавился в очередь: ${withAdded.join('|')}`);
      check(withAdded.length === 3, 'После добавления в очереди должно быть 3 трека');
      await page.locator('.queue-close').click();
      await page.waitForSelector('[data-testid="queue-drawer"]', { state: 'detached' });
    });

    await flow('Редактирование и удаление плейлиста', async () => {
      await page.locator('.sidebar-playlist').filter({ hasText: 'Ночной драйв' }).click();
      await page.waitForSelector('.playlist-page');
      await page.locator('.hero-more').click();
      await page.waitForSelector('.hero-menu');
      const menuBox = await page.locator('.hero-menu').boundingBox();
      check(!!menuBox && menuBox.y >= 0 && menuBox.y + menuBox.height <= 900, 'Меню плейлиста выходит за пределы экрана');
      await page.getByRole('menuitem', { name: 'Редактировать' }).click();
      await page.waitForSelector('.playlist-form');
      await page.waitForFunction(() => document.activeElement?.matches('.playlist-form input'));
      await page.locator('.playlist-form input').fill('Ночной драйв 2.0');
      await page.locator('.playlist-form textarea').fill('Обновлённое описание для долгой дороги.');
      await page.locator('.playlist-form button[type="submit"]').click();
      await page.waitForTimeout(500);
      check((await page.locator('.playlist-page .hero-title').innerText()) === 'Ночной драйв 2.0', 'Переименование плейлиста не сработало');
      check((await page.locator('.playlist-page .hero-description').innerText()).includes('Обновлённое описание'), 'Новое описание плейлиста не сохранилось');
      check((await page.locator('.sidebar-playlist').innerText()).includes('Ночной драйв 2.0'), 'Новое имя не попало в сайдбар');
      await dismissToasts(page);
      await page.locator('.hero-more').click();
      await page.waitForSelector('.hero-menu');
      await page.getByRole('menuitem', { name: 'Удалить плейлист' }).click();
      await page.waitForSelector('.confirm-title');
      check((await page.locator('.confirm-title').innerText()).includes('Ночной драйв 2.0'), 'Неверный заголовок подтверждения удаления');
      await page.locator('.confirm-actions .btn-danger').click();
      await page.waitForTimeout(700);
      check(page.url().includes('/library/playlists'), 'После удаления плейлиста не открылся список плейлистов');
      check((await page.locator('.sidebar-playlist').count()) === 0, 'Удалённый плейлист остался в сайдбаре');
      await dismissToasts(page);
    });

    await flow('Lossless AIFF 24/96, Hi-Res бейдж и авто-пресет Ambient', async () => {
      await page.locator('.sidebar a[href="#/library/tracks"]').click();
      await page.waitForSelector('.track-row');
      await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 12);
      await page.locator('#file-input').setInputFiles([hiresPath]);
      await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 13, null, { timeout: 30000 });
      await page.waitForTimeout(900);
      await dismissToasts(page);
      const emberRow = trackRow(page, 'Ember');
      check((await emberRow.count()) === 1, 'AIFF-трек Ember не появился в медиатеке');
      check((await emberRow.locator('.track-artist').innerText()) === 'Aurelia', 'ID3-теги AIFF не прочитаны (исполнитель)');
      check((await emberRow.locator('.track-album').innerText()) === 'Hi-Res Sessions', 'ID3-теги AIFF не прочитаны (альбом)');
      const coverSrc = await emberRow.locator('.track-cover img').getAttribute('src');
      check(!!coverSrc && coverSrc.startsWith('blob:'), 'Встроенная обложка AIFF не извлечена');
      await page.waitForFunction(() => {
        const images = Array.from(document.querySelectorAll('.track-row .track-cover img'));
        const image = images[images.length - 1];
        return image && image.complete && image.naturalWidth > 0;
      });
      check((await page.locator('.track-row').count()) === 13, 'После импорта AIFF должно быть 13 треков');

      await emberRow.locator('.track-index-btn').click();
      await page.waitForSelector('.player-bar [data-testid="play-toggle"][aria-label="Пауза"]', { timeout: 15000 });
      await waitTitle(page, 'Ember');
      await page.waitForFunction(
        () => {
          const value = document.querySelector('.player-time')?.textContent?.trim();
          return value && value !== '0:00';
        },
        null,
        { timeout: 10000 },
      );
      const hiresAudio = await audioSpyState(page);
      check(hiresAudio.state === 'running', 'AIFF: AudioContext не запустился');
      check(hiresAudio.filters === 10 && hiresAudio.sources === 1, 'AIFF: Web Audio граф эквалайзера не построен');

      await page.locator('[data-testid="player-title"]').click();
      await page.waitForSelector('[data-testid="now-playing"]');
      await page.waitForTimeout(700);
      check((await page.locator('.now-playing .np-title').innerText()) === 'Ember', 'Hi-Res трек не открылся на экране «Сейчас играет»');
      const npQuality = await page.locator('.np-quality').innerText();
      check(npQuality.includes('HI-RES'), 'Для 24/96 AIFF не показан бейдж Hi-Res');
      check(npQuality.includes('AIFF') && npQuality.includes('24 бит') && npQuality.includes('96 кГц'), `Неверные данные качества AIFF: ${npQuality}`);
      await shot(page, '10-now-playing-hires.png');

      await page.locator('[data-testid="np-eq-btn"]').click();
      await page.waitForSelector('.eq-modal');
      await page.waitForTimeout(600);
      check((await page.locator('.eq-auto-note').innerText()).includes('Ambient'), 'Авто-режим не определил жанр Ambient для AIFF');
      check((await page.locator('.eq-preset.is-active .eq-preset-name').innerText()).includes('Ambient'), 'Авто-пресет Ambient не выбран для AIFF');
      await shot(page, '11-equalizer-hires.png');
      await page.locator('.eq-modal .modal-close').click();
      await page.waitForSelector('.eq-modal', { state: 'detached' });
      await page.locator('.np-round-btn').click();
      await page.waitForSelector('[data-testid="now-playing"]', { state: 'detached' });
      await dismissToasts(page);
      await scrollTop(page);
    });

    await flow('Свои обложки: редактор, весь альбом и «Сейчас играет»', async () => {
      const slowRow = trackRow(page, 'Slow Bloom');
      await slowRow.scrollIntoViewIfNeeded();
      await slowRow.hover();
      await slowRow.locator('.more-btn').click();
      await page.waitForSelector('[data-testid="context-menu"]');
      check((await page.getByRole('menuitem', { name: /^Заменить обложку/ }).count()) === 1, 'В меню трека с обложкой нет пункта «Заменить обложку»');
      await page.getByRole('menuitem', { name: /^Заменить обложку/ }).click();
      await page.waitForSelector('.cover-modal');
      await page.waitForTimeout(350);
      check((await page.locator('#cover-editor-title').innerText()) === 'Обложка трека', 'Не открылся редактор обложки');
      check(await page.locator('[data-testid="cover-save"]').isDisabled(), 'Сохранение должно быть недоступно без нового изображения');
      check((await page.locator('[data-testid="cover-apply-album"]').isChecked()) === false, 'Применение ко всему альбому по умолчанию должно быть выключено');

      await page.locator('[data-testid="cover-file-input"]').setInputFiles(customCoverPath);
      await page.waitForSelector('.cover-editor-preview img');
      await page.waitForFunction(
        () => {
          const image = document.querySelector('.cover-editor-preview img');
          return image instanceof HTMLImageElement && image.complete && image.naturalWidth === 1000 && image.naturalHeight === 1000;
        },
        null,
        { timeout: 15000 },
      );
      await page.waitForFunction(() => {
        const button = document.querySelector('[data-testid="cover-save"]');
        return button instanceof HTMLButtonElement && !button.disabled;
      });
      await page.locator('[data-testid="cover-apply-album"]').check();
      await page.waitForTimeout(300);
      await shot(page, '20-cover-editor.png');
      check((await page.locator('[data-testid="cover-save"]').innerText()).includes('для альбома'), 'Кнопка сохранения не сообщает о применении к альбому');

      await page.locator('[data-testid="cover-save"]').click();
      await page.waitForSelector('.cover-modal', { state: 'detached' });
      await page.waitForTimeout(800);
      await dismissToasts(page);

      const velvetRows = page.locator('.track-row').filter({
        has: page.locator('.track-name', { hasText: /^(Velvet Static|Slow Bloom|Peach Smoke)$/ }),
      });
      check((await velvetRows.count()) === 3, 'Не найдены три трека альбома Velvet Static');
      const velvetCovers = await velvetRows.locator('.track-cover img').evaluateAll((images) =>
        images.map((image) => ({ src: image.getAttribute('src') || '', loaded: image.complete && image.naturalWidth > 0 })),
      );
      check(velvetCovers.length === 3 && velvetCovers.every((cover) => cover.src.startsWith('blob:') && cover.loaded), 'Своя обложка применилась не ко всем трекам альбома');
      await page.waitForTimeout(300);

      await page.locator('a[href="#/library/albums"]').first().click();
      await page.waitForSelector('.album-card');
      const velvetCard = albumCard(page, 'Velvet Static');
      const albumCover = velvetCard.locator('.album-card-cover img');
      check((await albumCover.count()) === 1, 'У карточки альбома нет обложки');
      check((await albumCover.getAttribute('src') || '').startsWith('blob:'), 'Карточка альбома не подхватила свою обложку');
      await page.waitForFunction(() => {
        const cards = Array.from(document.querySelectorAll('.album-card'));
        const card = cards.find((item) => item.querySelector('.card-title')?.textContent?.trim() === 'Velvet Static');
        const image = card?.querySelector('.album-card-cover img');
        return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
      });
      await velvetCard.locator('.album-card-link').click();
      await page.waitForSelector('.album-page');
      check((await page.locator('.album-page .hero-title').innerText()) === 'Velvet Static', 'Не открылся альбом Velvet Static');
      await page.waitForFunction(() => {
        const image = document.querySelector('.album-page .hero-art img');
        return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
      });
      await scrollTop(page);
      await shot(page, '21-custom-cover-album.png');

      await page.locator('.album-page .track-index-btn').first().click();
      await waitTitle(page, 'Velvet Static');
      await page.waitForSelector('.player-bar [data-testid="play-toggle"][aria-label="Пауза"]', { timeout: 10000 });
      await page.locator('[data-testid="player-title"]').click();
      await page.waitForSelector('[data-testid="now-playing"]');
      await page.waitForTimeout(400);
      await page.locator('[data-testid="np-cover-btn"]').click();
      await page.waitForSelector('.cover-modal');
      await page.waitForTimeout(400);
      check((await page.locator('.cover-editor-track-title').innerText()) === 'Velvet Static', 'Экран «Сейчас играет» открыл редактор не того трека');
      check((await page.locator('.cover-editor-badge').count()) === 1, 'В редакторе с экрана «Сейчас играет» нет отметки «своя обложка»');
      check((await page.locator('[data-testid="cover-remove"]').innerText()).includes('Вернуть исходную обложку'), 'Для своей обложки нет действия возврата исходной');
      await page.locator('.cover-modal .modal-close').click();
      await page.waitForSelector('.cover-modal', { state: 'detached' });
      await page.locator('.np-round-btn').click();
      await page.waitForSelector('[data-testid="now-playing"]', { state: 'detached' });
      await dismissToasts(page);
    });

    await context.close();
  });

  await flow('Сохранение папки, IndexedDB и офлайн-запуск', async () => {
    // Copy a tagged MP3 and the coverless MP3 into OPFS through a picker stub.
    await mkdir(join(testDir, 'opfs'), { recursive: true });
    const picked = [fixtureTracks[0], coverlessFixture];
    for (const track of picked) {
      const source = join(__dirname, 'fixtures', track.audio);
      const name = track.audio.split('/').pop();
      await cp(source, join(testDir, 'opfs', name));
    }
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' });
    const page = await context.newPage();
    const errors = [];
    attachErrorCollector(page, errors);
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('.onboarding-actions');
    const info = await page.evaluate(
      async ({ files }) => {
        const root = await navigator.storage.getDirectory();
        try {
          await root.removeEntry('Horizon OPFS Music', { recursive: true });
        } catch {
          // not present yet
        }
        const library = await root.getDirectoryHandle('Horizon OPFS Music', { create: true });
        for (const file of files) {
          const folder = await library.getDirectoryHandle(file.folder, { create: true });
          const response = await fetch(`./__test/opfs/${encodeURIComponent(file.name)}`);
          if (!response.ok) throw new Error(`fixture fetch failed: ${response.status}`);
          const blob = await response.blob();
          const handle = await folder.getFileHandle(file.name, { create: true });
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
        }
        window.showDirectoryPicker = async () => library;
        return { name: library.name, kind: library.kind };
      },
      { files: picked.map((track) => ({ name: track.audio.split('/').pop(), folder: track.album })) },
    );
    check(info.name === 'Horizon OPFS Music', 'OPFS-папка не создалась');

    await page.locator('[data-testid="onboarding-add"]').click();
    await page.waitForSelector('.modal-panel');
    await page.locator('[data-testid="pick-folder"]').click();
    await page.waitForSelector('.track-row', { timeout: 20000 });
    await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 2);
    await page.waitForTimeout(700);
    await dismissToasts(page);
    const titles = await page.locator('.track-row .track-name').allInnerTexts();
    check(titles.includes(picked[0].title) && titles.includes(picked[1].title), 'Треки из папки OPFS не прочитаны');
    const midnightRow = trackRow(page, 'After Midnight');
    const embeddedCover = await midnightRow.locator('.track-cover img').getAttribute('src');
    check(!!embeddedCover && embeddedCover.startsWith('blob:'), 'Обложка из ID3 в папке OPFS не извлечена');
    const blankRow = trackRow(page, 'Blank Canvas');
    check((await blankRow.locator('.cover-fallback').count()) === 1 && (await blankRow.locator('.track-cover img').count()) === 0, 'У трека без обложки не показана сгенерированная обложка');

    await page.locator('.track-row .like-btn').first().click();
    await page.waitForTimeout(300);
    await dismissToasts(page);
    check((await page.locator('.sidebar-liked-meta').innerText()) === '1 трек', 'Лайк перед перезагрузкой не сохранился');

    // Add a custom cover to the coverless track — it must survive a reload.
    await blankRow.scrollIntoViewIfNeeded();
    await blankRow.hover();
    await blankRow.locator('.more-btn').click();
    await page.waitForSelector('[data-testid="context-menu"]');
    check((await page.getByRole('menuitem', { name: /^Добавить обложку/ }).count()) === 1, 'Для трека без обложки нет пункта «Добавить обложку»');
    await page.getByRole('menuitem', { name: /^Добавить обложку/ }).click();
    await page.waitForSelector('.cover-modal');
    await page.waitForTimeout(400);
    check((await page.locator('.cover-editor-preview .cover-fallback').count()) === 1, 'В редакторе не показана сгенерированная обложка трека без картинки');
    check(await page.locator('[data-testid="cover-save"]').isDisabled(), 'Сохранение должно быть недоступно без изображения');
    await page.locator('[data-testid="cover-file-input"]').setInputFiles(customCoverPath);
    await page.waitForSelector('.cover-editor-preview img');
    await page.waitForFunction(() => {
      const image = document.querySelector('.cover-editor-preview img');
      const button = document.querySelector('[data-testid="cover-save"]');
      return image instanceof HTMLImageElement && image.complete && image.naturalWidth === 1000 && button instanceof HTMLButtonElement && !button.disabled;
    }, null, { timeout: 15000 });
    await page.waitForTimeout(300);
    await shot(page, '22-cover-editor-coverless.png');
    await page.locator('[data-testid="cover-save"]').click();
    await page.waitForSelector('.cover-modal', { state: 'detached' });
    await page.waitForTimeout(800);
    await dismissToasts(page);
    check((await blankRow.locator('.track-cover img').count()) === 1 && (await blankRow.locator('.cover-fallback').count()) === 0, 'Добавленная обложка не появилась у трека');
    await page.waitForFunction(() => {
      const rows = Array.from(document.querySelectorAll('.track-row'));
      const row = rows.find((item) => item.querySelector('.track-name')?.textContent?.trim() === 'Blank Canvas');
      const image = row?.querySelector('.track-cover img');
      return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
    });

    await page.locator('.topbar-add-btn').click();
    await page.waitForSelector('.modal-panel');
    await page.waitForSelector('.source-row');
    const sourceText = await page.locator('.source-row').first().innerText();
    check(sourceText.includes('Horizon OPFS Music') && sourceText.includes('2 трека'), 'Источник не появился в списке подключённых');
    await page.waitForTimeout(450);
    await page.screenshot({ path: join(SHOTS, '12-sources.png') });
    await page.locator('.modal-close').first().click();
    await page.waitForTimeout(350);

    // EQ settings must survive a reload as well.
    await page.keyboard.press('e');
    await page.waitForSelector('.eq-modal');
    await page.waitForTimeout(400);
    await page.locator('.eq-preset').filter({ hasText: 'Night Drive' }).first().click();
    await page.waitForTimeout(450);
    check((await page.locator('.eq-preset.is-active .eq-preset-name').innerText()).includes('Night Drive'), 'Пресет Night Drive не выбрался');
    await page.locator('.eq-modal .modal-close').click();
    await page.waitForSelector('.eq-modal', { state: 'detached' });

    const swReady = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      await navigator.serviceWorker.ready;
      return true;
    });
    check(swReady, 'Service worker не зарегистрирован');

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.track-row', { timeout: 20000 });
    await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 2);
    await page.waitForTimeout(800);
    check((await page.locator('.sidebar-liked-meta').innerText()) === '1 трек', 'Лайк не восстановился после перезагрузки');
    check((await page.locator('.track-row .like-btn').first().getAttribute('aria-pressed')) === 'true', 'Состояние лайка не восстановилось');
    const blankAfterReload = trackRow(page, 'Blank Canvas');
    await page.waitForFunction(() => {
      const rows = Array.from(document.querySelectorAll('.track-row'));
      const row = rows.find((item) => item.querySelector('.track-name')?.textContent?.trim() === 'Blank Canvas');
      const image = row?.querySelector('.track-cover img');
      return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
    }, null, { timeout: 10000 });
    check((await blankAfterReload.locator('.track-cover img').count()) === 1 && (await blankAfterReload.locator('.cover-fallback').count()) === 0, 'Пользовательская обложка не восстановилась после перезагрузки');
    const persistedCoverSrc = await blankAfterReload.locator('.track-cover img').getAttribute('src');
    check(!!persistedCoverSrc && persistedCoverSrc.startsWith('blob:'), 'Восстановленная обложка имеет неверный источник');
    await page.keyboard.press('e');
    await page.waitForSelector('.eq-modal');
    await page.waitForTimeout(450);
    check((await page.locator('.eq-preset.is-active .eq-preset-name').innerText()).includes('Night Drive'), 'Пресет Night Drive не восстановился после перезагрузки');
    check((await page.locator('.eq-switch').getAttribute('aria-checked')) === 'false', 'Ручной режим эквалайзера не восстановился после перезагрузки');
    await page.locator('.eq-modal .modal-close').click();
    await page.waitForSelector('.eq-modal', { state: 'detached' });
    await page.waitForTimeout(250);

    // Removing the custom cover must survive a reload too.
    await blankAfterReload.scrollIntoViewIfNeeded();
    await blankAfterReload.hover();
    await blankAfterReload.locator('.more-btn').click();
    await page.waitForSelector('[data-testid="context-menu"]');
    check((await page.getByRole('menuitem', { name: /^Изменить обложку/ }).count()) === 1, 'После сохранения в меню нет пункта «Изменить обложку»');
    await page.getByRole('menuitem', { name: /^Изменить обложку/ }).click();
    await page.waitForSelector('.cover-modal');
    await page.waitForTimeout(400);
    check((await page.locator('.cover-editor-badge').count()) === 1, 'В редакторе нет отметки о своей обложке');
    check((await page.locator('[data-testid="cover-remove"]').innerText()).trim() === 'Убрать обложку', 'Для трека без исходной обложки нет действия «Убрать обложку»');
    await page.locator('[data-testid="cover-remove"]').click();
    await page.waitForSelector('.cover-modal', { state: 'detached' });
    await page.waitForTimeout(700);
    await dismissToasts(page);
    check((await blankAfterReload.locator('.track-cover img').count()) === 0 && (await blankAfterReload.locator('.cover-fallback').count()) === 1, 'После удаления своей обложки не вернулась сгенерированная');

    // Offline: the app shell must come from the service worker, and OPFS files still play.
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 }).catch(() => undefined);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.track-row', { timeout: 20000 });
    await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 2, null, { timeout: 12000 });
    await page.waitForTimeout(700);
    const blankOffline = trackRow(page, 'Blank Canvas');
    check((await blankOffline.locator('.cover-fallback').count()) === 1 && (await blankOffline.locator('.track-cover img').count()) === 0, 'Удаление пользовательской обложки не сохранилось после офлайн-перезагрузки');
    await page.locator('.track-index-btn').first().click();
    await page.waitForSelector('.player-bar [data-testid="play-toggle"][aria-label="Пауза"]', { timeout: 10000 });
    await page.waitForFunction(
      () => {
        const value = document.querySelector('.player-time')?.textContent?.trim();
        return value && value !== '0:00';
      },
      null,
      { timeout: 8000 },
    );
    check((await page.locator('.player-bar [data-testid="play-toggle"]').getAttribute('aria-label')) === 'Пауза', 'Офлайн-воспроизведение не запустилось');
    await context.setOffline(false);
    const significantErrors = errors.filter((message) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(message));
    check(significantErrors.length === 0, `Ошибки в офлайн-сценарии: ${significantErrors.join(' ; ')}`);
    await page.screenshot({ path: join(SHOTS, '13-offline-restored.png') });
    await context.close();
  });

  await flow('Мобильная версия 390×844', async () => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      locale: 'ru-RU',
    });
    const page = await context.newPage();
    const errors = [];
    attachErrorCollector(page, errors);
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('.onboarding-actions');
    await page.evaluate(() => document.fonts.ready);
    check(await page.locator('.topbar-mobile-brand').isVisible(), 'На мобильной версии не виден логотип в шапке');
    check((await page.locator('.onboarding-title, .onboarding-lead').count()) === 0, 'На мобильном остались удалённые заголовок/описание');
    check((await page.locator('.topbar-mobile-brand').innerText()).includes('Horizon'), 'На мобильном логотип не переименован в Horizon');
    check((await page.locator('.topbar-mobile-brand img, .topbar-mobile-brand svg').count()) === 0, 'На мобильном иконка-логотип должна быть убрана');
    await page.waitForFunction(
      () => {
        const images = Array.from(document.querySelectorAll('.onboarding-fan-card img'));
        return images.length >= 4 && images.every((image) => image.complete && image.naturalWidth > 0);
      },
      null,
      { timeout: 15000 },
    );
    check(await page.locator('.onboarding-art').isVisible(), 'На мобильном онбординге не видна тёмная коллекция обложек');
    await shot(page, '14-mobile-onboarding.png');

    await page.locator('#file-input').setInputFiles(fixturePaths);
    await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 12, null, { timeout: 30000 });
    await page.locator('.mobile-nav-item').nth(0).click();
    await page.waitForSelector('.home-greeting', { timeout: 15000 });
    await page.waitForTimeout(700);
    await dismissToasts(page);
    check((await page.locator('.quick-tile').count()) >= 5, 'На мобильной главной нет быстрых плиток');
    const mainOverflow = await page.evaluate(() => {
      const main = document.querySelector('.main');
      return main ? main.scrollWidth - main.clientWidth : 0;
    });
    check(mainOverflow <= 1, `Горизонтальное переполнение главной: ${mainOverflow}px`);
    await shot(page, '15-mobile-home.png');

    await page.locator('.mobile-nav-item').nth(2).click();
    await page.waitForSelector('.track-row');
    await page.waitForFunction(() => document.querySelectorAll('.track-row').length === 12);
    const tabCount = await page.locator('.library-tab').count();
    check(tabCount === 4, 'На мобильной версии должны быть 4 вкладки медиатеки');
    const tabsFit = await page.locator('.library-tabs').evaluate((element) => element.scrollWidth <= element.clientWidth + 1);
    check(tabsFit, 'Вкладки медиатеки не помещаются по ширине на мобильном');
    await dismissToasts(page);
    await scrollTop(page);
    await shot(page, '16-mobile-library.png');

    await page.locator('.track-index-btn').first().click();
    await page.waitForSelector('.player-bar [data-testid="play-toggle"][aria-label="Пауза"]', { timeout: 10000 });
    await page.waitForTimeout(600);
    await page.locator('[data-testid="player-title"]').click();
    await page.waitForSelector('[data-testid="now-playing"]');
    await page.waitForTimeout(600);
    const npOverflow = await page.evaluate(() => {
      const body = document.querySelector('.np-body');
      return body ? body.scrollWidth - body.clientWidth : 0;
    });
    check(npOverflow <= 1, `Горизонтальное переполнение экрана «Сейчас играет»: ${npOverflow}px`);
    await shot(page, '17-mobile-now-playing.png');
    await page.locator('[data-testid="np-cover-btn"]').click();
    await page.waitForSelector('.cover-modal');
    await page.waitForTimeout(500);
    check((await page.locator('#cover-editor-title').innerText()) === 'Обложка трека', 'На мобильном не открылся редактор обложки');
    const coverModalOverflow = await page.locator('.cover-modal').evaluate((element) => element.scrollWidth - element.clientWidth);
    check(coverModalOverflow <= 1, `Горизонтальное переполнение редактора обложки: ${coverModalOverflow}px`);
    await shot(page, '23-mobile-cover-editor.png');
    await page.locator('.cover-modal .modal-close').click();
    await page.waitForSelector('.cover-modal', { state: 'detached' });
    await page.waitForTimeout(250);
    await page.locator('[data-testid="np-eq-btn"]').click();
    await page.waitForSelector('.eq-modal');
    await page.waitForTimeout(600);
    check((await page.locator('.eq-modal .eq-title, .eq-modal #eq-title').first().innerText()).includes('Эквалайзер'), 'На мобильном не открылся эквалайзер');
    check((await page.locator('.eq-auto-note').innerText()).includes('Synthwave'), 'На мобильном авто-режим не определил Synthwave');
    await shot(page, '18-mobile-equalizer.png');
    await page.locator('.eq-modal .modal-close').click();
    await page.waitForSelector('.eq-modal', { state: 'detached' });
    await page.locator('.np-round-btn').click();
    await page.waitForSelector('[data-testid="now-playing"]', { state: 'detached' });

    await page.locator('.mobile-nav-item').nth(1).click();
    await page.waitForSelector('.search-page-input');
    await page.locator('.search-page-input').fill('After');
    await page.waitForSelector('.search-results');
    const mobileSearch = await page.locator('.search-results .track-name').allInnerTexts();
    check(mobileSearch.includes('After Midnight'), 'Мобильный поиск не нашёл трек');
    await shot(page, '19-mobile-search.png');
    check(errors.length === 0, `Ошибки в консоли на мобильной версии: ${errors.join(' ; ')}`);
    await context.close();
  });

  check(desktopErrors.length === 0, `Ошибки в консоли на десктопе: ${desktopErrors.join(' ; ')}`);

  console.log(`\n✓ Все сценарии пройдены. Проверок: ${checks}.`);
  console.log('  Скриншоты: docs/screenshots/');
} catch (error) {
  console.error(`\n✗ Тест упал: ${error.message}\n`);
  if (browser) {
    const pages = browser.contexts().flatMap((context) => context.pages());
    const page = pages[pages.length - 1];
    if (page) {
      await page.screenshot({ path: join(SHOTS, '_failure.png') }).catch(() => undefined);
      console.error('  Последний URL:', page.url());
    }
  }
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => undefined);
  if (server.exitCode === null) {
    server.kill();
  }
  await rm(testDir, { recursive: true, force: true }).catch(() => undefined);
  await delay(100);
}
