import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve, join } from 'node:path';
import { mkdtemp, mkdir, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import http from 'node:http';
import { startServer } from '../packages/dev-server/src/index.js';
import { createPageScope } from '../packages/mock-data/src/index.js';

const root = resolve(import.meta.dirname, '..');
const get = (port, host) => new Promise((ok, fail) => http.get({ host: '127.0.0.1', port, path: '/', headers: { Host: host } }, res => { let body = ''; res.on('data', c => body += c); res.on('end', () => ok(body)); }).on('error', fail));

test('mock scope uses the request origin for blog.url and homepageUrl', () => {
  const scope = createPageScope({ blog: { title: 'T', url: 'http://localhost:4173' }, posts: [] }, '/', { origin: 'http://127.0.0.1:4180' });
  assert.equal(scope.blog.homepageUrl, 'http://127.0.0.1:4180/');
  assert.equal(scope.blog.url, 'http://127.0.0.1:4180/');
});

test('home link follows the host and port the page was opened with, and ignores foreign hosts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bls-origin-'));
  try {
    for (const [from, to] of [['fixtures/reference/test-reference.xml', 'fixtures/templates/example.xml'], ['fixtures/reference/studio-regression-blog.json', 'fixtures/data/blog.json'], ['apps/dashboard/index.html', 'apps/dashboard/index.html']]) {
      await mkdir(join(dir, to.split('/').slice(0, -1).join('/')), { recursive: true });
      await copyFile(join(root, from), join(dir, to));
    }
    const { server, close } = await startServer({ port: 0, root: dir });
    try {
      const port = server.address().port;
      assert.match(await get(port, `127.0.0.1:${port}`), new RegExp(`href="http://127\\.0\\.0\\.1:${port}/"`));
      assert.match(await get(port, `localhost:${port}`), new RegExp(`href="http://localhost:${port}/"`));
      assert.doesNotMatch(await get(port, 'evil.example:80'), /evil\.example/);
    } finally { close(); }
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('preview pages never send a Referer to remote image/font hosts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bls-referrer-'));
  try {
    for (const [from, to] of [['fixtures/reference/test-reference.xml', 'fixtures/templates/example.xml'], ['fixtures/reference/studio-regression-blog.json', 'fixtures/data/blog.json'], ['apps/dashboard/index.html', 'apps/dashboard/index.html']]) {
      await mkdir(join(dir, to.split('/').slice(0, -1).join('/')), { recursive: true });
      await copyFile(join(root, from), join(dir, to));
    }
    const { server, close } = await startServer({ port: 0, root: dir });
    try {
      for (const path of ['/', '/missing']) {
        const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`);
        assert.equal(response.headers.get('referrer-policy'), 'no-referrer', path);
      }
    } finally { close(); }
  } finally { await rm(dir, { recursive: true, force: true }); }
});
