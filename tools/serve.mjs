#!/usr/bin/env node
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');
const distDir = join(projectRoot, 'dist');
const args = process.argv.slice(2);
const openBrowser = !args.includes('--no-open') && process.env.NO_OPEN !== '1';
const baseArgIndex = args.findIndex((arg) => arg === '--base');
const basePath = (() => {
  const raw = baseArgIndex >= 0 ? args[baseArgIndex + 1] : process.env.HORIZON_BASE || '/';
  if (!raw) return '/';
  return `/${raw.replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/$/, '/');
})();
const basePrefix = basePath.replace(/\/$/, '');
const requestedPort = Number(
  (() => {
    const index = args.findIndex((arg) => arg === '--port' || arg === '-p');
    return index >= 0 ? args[index + 1] : process.env.PORT;
  })() || 4173,
);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.webm': 'audio/webm',
  '.weba': 'audio/webm',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

if (!existsSync(join(distDir, 'index.html'))) {
  console.error('\n  Сборка не найдена: нет папки dist.');
  console.error('  Выполните в папке проекта:  npm install  &&  npm run build\n');
  process.exit(1);
}

function resolveFile(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const clean = normalize(decoded).replace(/^([/\\])+/, '');
  const target = resolve(distDir, clean || 'index.html');
  if (target !== distDir && !target.startsWith(distDir + sep)) return null;
  let finalPath = target;
  try {
    const info = statSync(finalPath);
    if (info.isDirectory()) finalPath = join(finalPath, 'index.html');
  } catch {
    return null;
  }
  try {
    return statSync(finalPath).isFile() ? finalPath : null;
  } catch {
    return null;
  }
}

function sendFile(request, response, filePath) {
  const ext = extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';
  const stats = statSync(filePath);
  const total = stats.size;
  const relative = filePath.slice(distDir.length).replace(/\\/g, '/');
  let cacheControl = 'no-cache';
  if (relative.startsWith('/assets/')) cacheControl = 'public, max-age=31536000, immutable';
  else if (relative.startsWith('/demo/')) cacheControl = 'public, max-age=3600';
  else if (relative === '/index.html' || relative === '/sw.js' || relative === '/manifest.webmanifest') {
    cacheControl = 'no-cache';
  }

  const baseHeaders = {
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };

  const rangeHeader = request.headers.range;
  if (rangeHeader && /^bytes=/.test(rangeHeader)) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match) {
      let start;
      let end;
      if (match[1] === '' && match[2] !== '') {
        const suffix = Number(match[2]);
        start = Math.max(0, total - suffix);
        end = total - 1;
      } else {
        start = match[1] === '' ? 0 : Number(match[1]);
        end = match[2] === '' ? total - 1 : Number(match[2]);
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
        response.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` });
        response.end();
        return;
      }
      end = Math.min(end, total - 1);
      response.writeHead(206, {
        ...baseHeaders,
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': end - start + 1,
      });
      if (request.method === 'HEAD') {
        response.end();
        return;
      }
      createReadStream(filePath, { start, end }).pipe(response);
      return;
    }
  }

  response.writeHead(200, { ...baseHeaders, 'Content-Length': total });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  createReadStream(filePath).pipe(response);
}

const server = createServer((request, response) => {
  try {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Method Not Allowed');
      return;
    }
    const url = new URL(request.url || '/', 'http://127.0.0.1');
    let pathname = url.pathname;
    if (basePrefix) {
      if (pathname === basePrefix) {
        response.writeHead(302, { Location: `${basePath}${url.search}` });
        response.end();
        return;
      }
      if (!pathname.startsWith(basePath)) {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('404 — Не найдено');
        return;
      }
      pathname = pathname.slice(basePrefix.length) || '/';
    }
    const filePath = resolveFile(pathname === '/' ? '/index.html' : pathname);
    if (!filePath) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('404 — Не найдено');
      return;
    }
    sendFile(request, response, filePath);
  } catch (error) {
    console.error('Ошибка при обработке запроса:', error);
    if (!response.headersSent) response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('500 — Внутренняя ошибка');
  }
});

function openInBrowser(url) {
  if (!openBrowser) return;
  try {
    let child;
    if (process.platform === 'win32') {
      child = spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true });
    } else if (process.platform === 'darwin') {
      child = spawn('open', [url], { detached: true, stdio: 'ignore' });
    } else {
      child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
    }
    child.on('error', () => {
      console.warn(`  Не удалось открыть браузер автоматически. Откройте вручную: ${url}`);
    });
    child.unref();
  } catch {
    // Opening the browser is a convenience; the URL is printed below.
  }
}

let port = requestedPort;
let attempts = 0;

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE' && attempts < 20 && !args.includes('--strict-port')) {
    attempts += 1;
    port += 1;
    setTimeout(() => server.listen(port, '127.0.0.1'), 80);
    return;
  }
  if (error.code === 'EADDRINUSE') {
    console.error(`\n  Порт ${port} уже занят. Запустите с другим портом: npm start -- --port 4180\n`);
  } else {
    console.error('\n  Не удалось запустить сервер:', error.message, '\n');
  }
  process.exit(1);
});

server.on('listening', () => {
  const url = `http://127.0.0.1:${port}${basePath}`;
  console.log('');
  console.log('  ██  HORIZON — тёмная сторона звука');
  console.log(`  ${url}`);
  console.log('');
  console.log('  Локальный плеер запущен. Файлы никуда не загружаются.');
  console.log('  Если браузер не открылся, скопируйте ссылку выше в адресную строку.');
  console.log('  Для остановки нажмите Ctrl+C.');
  console.log('');
  openInBrowser(url);
});

server.listen(port, '127.0.0.1');
