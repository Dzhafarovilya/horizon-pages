#!/usr/bin/env node
/**
 * Regression check for start.cmd.
 *
 * The first version of the launcher was a UTF-8 file with LF-only line endings.
 * cmd.exe corrupted its multi-line blocks and treated fragments of Russian text
 * as commands. This check makes sure the launcher stays ASCII-only, uses CRLF,
 * and actually boots the local server when invoked through cmd.exe.
 */
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const launcher = join(ROOT, 'start.cmd');
const bytes = readFileSync(launcher);
const text = bytes.toString('utf8');
let checks = 0;
const check = (condition, message) => {
  checks += 1;
  if (!condition) throw new Error(message);
};

check(bytes.every((byte) => byte <= 0x7f), 'start.cmd должен быть ASCII-only: cmd.exe ломает UTF-8 в batch-файлах');
check(bytes.includes(Buffer.from('\r\n')), 'start.cmd должен использовать CRLF');
check(!/(^|[^\r])\n/.test(text), 'В start.cmd не должно быть одиночных LF');
check(/node\s+tools\\serve\.mjs/.test(text), 'start.cmd должен запускать node tools\\serve.mjs');

if (process.platform !== 'win32') {
  console.log(`✓ start.cmd: ${checks} статических проверок пройдено (запуск проверяется только на Windows).`);
  process.exit(0);
}

const child = spawn('cmd.exe', ['/c', 'start.cmd'], {
  cwd: ROOT,
  env: { ...process.env, NO_OPEN: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
child.stdout.setEncoding('utf8');
child.stderr.setEncoding('utf8');
child.stdout.on('data', (chunk) => {
  output += chunk;
});
child.stderr.on('data', (chunk) => {
  output += chunk;
});

let url = null;
const deadline = Date.now() + 20000;
while (Date.now() < deadline) {
  const match = output.match(/https?:\/\/127\.0\.0\.1:\d+/);
  if (match) {
    url = match[0];
    break;
  }
  if (child.exitCode !== null) break;
  await delay(200);
}

try {
  check(!!url, `start.cmd не напечатал адрес сервера. Вывод:\n${output || '(пусто)'}`);
  check(!/is not recognized|не является внутренней|не распознано/i.test(output), `cmd.exe не смог разобрать start.cmd:\n${output}`);
  const response = await fetch(url);
  const html = await response.text();
  check(response.ok, `Сервер, запущенный start.cmd, ответил HTTP ${response.status}`);
  check(html.includes('Horizon') && html.includes('index-'), 'Сервер отдал не index.html приложения Horizon');
  console.log(`✓ start.cmd: ${checks} проверок пройдено; сервер запущен на ${url}.`);
} catch (error) {
  console.error(`✗ Проверка start.cmd провалилась: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (child.pid) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  }
  await delay(150);
  if (child.exitCode === null) child.kill();
}
