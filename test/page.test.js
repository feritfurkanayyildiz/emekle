import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url), read = (name) => readFile(new URL(name, root), 'utf8');

test('the built page is one file, up to date and asks nobody for anything', async () => {
  const before = await read('dist/index.html').catch(() => '');
  await promisify(execFile)(process.execPath, [fileURLToPath(new URL('tools/build.mjs', root))]);
  const page = await read('dist/index.html');
  assert.equal(before, page, 'dist/index.html was older than the sources; it is new now');
  assert.ok(!/^\s*import\s/m.test(page) && !/\bimport\(/.test(page));
  for (const [, url] of page.matchAll(/(?:src|href)="([^"]+)"/g)) assert.ok(url.startsWith('data:'), url);
  assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon/.test(page));
  for (const [, code] of page.matchAll(/<script[^>]*>\n([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(`return async () => {${code}}`));
});

test('every element the code asks for is on the page', async () => {
  const html = await read('src/index.html'), code = await read('src/app.js') + await read('src/book.js');
  for (const [, id] of code.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), `#${id} is missing`);
});
