import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../packages/dev-server/src/index.js';
import { resolve, join } from 'node:path';
import { mkdtemp, mkdir, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
const root = resolve(import.meta.dirname, '..');
async function withServer(run) {
  const isolated = await mkdtemp(join(tmpdir(), 'bls-bar-'));
  try {
    for (const [from, to] of [
      ['fixtures/reference/test-reference.xml', 'fixtures/templates/example.xml'],
      ['fixtures/reference/studio-regression-blog.json', 'fixtures/data/blog.json'],
      ['apps/dashboard/index.html', 'apps/dashboard/index.html']
    ]) {
      await mkdir(join(isolated, to.split('/').slice(0, -1).join('/')), { recursive: true });
      await copyFile(join(root, from), join(isolated, to));
    }
    const { server, close } = await startServer({ port: 0, root: isolated });
    try { await run(`http://127.0.0.1:${server.address().port}`); } finally { close(); }
  } finally { await rm(isolated, { recursive: true, force: true }); }
}
test('previews carry the Studio admin bar with links into the dashboard', () => withServer(async base => {
  for (const path of ['/', '/posts/hello', '/missing']) {
    const html = await (await fetch(base + path)).text();
    assert.ok(html.includes('bls-adminbar-host'), path);
    assert.ok(html.includes('/__studio#settings') && html.includes('/__studio#posts/new') && html.includes('/__studio#layout'), path);
    assert.equal((html.match(/bls-adminbar-host/g) || []).length >= 1, true);
  }
}));
test('the admin bar can be switched off with ?bar=0', () => withServer(async base => {
  const html = await (await fetch(base + '/?bar=0')).text();
  assert.ok(!html.includes('bls-adminbar-host'));
}));
test('the admin bar is not injected into the Studio dashboard itself', () => withServer(async base => {
  const html = await (await fetch(base + '/__studio')).text();
  assert.ok(!html.includes('bls-adminbar-host'));
}));
test('the injected bar script is valid JavaScript and stays out of framed previews', () => withServer(async base => {
  const html = await (await fetch(base + '/')).text();
  const match = /<script>\((function adminBarClient[\s\S]*?)\)\("[a-f0-9-]{36}"\)<\/script>/.exec(html);
  assert.ok(match, 'bar script found');
  assert.doesNotThrow(() => new Function('return (' + match[1] + ')'));
  assert.match(match[1], /window\.top !== window/);
}));
