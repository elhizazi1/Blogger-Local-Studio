import test from 'node:test';
import { seedProject } from './support.js';
import assert from 'node:assert/strict';
import { evaluate } from '../packages/expression-engine/src/index.js';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
import { createPageScope } from '../packages/mock-data/src/index.js';

test('none/all and unparenthesised lambdas (official default theme pattern)', () => {
  const scope = { widgets: [{ sectionId: 'sidebar_top' }, { sectionId: 'footer' }] };
  assert.equal(evaluate('data:widgets none w => w.sectionId == "sidebar_top"', scope), false);
  assert.equal(evaluate('data:widgets none w => w.sectionId == "missing"', scope), true);
  assert.equal(evaluate('data:widgets none (w => w.sectionId == "missing")', scope), true);
  assert.equal(evaluate('data:widgets all w => w.sectionId != null', scope), true);
  assert.equal(evaluate('data:widgets.first.sectionId', scope), 'sidebar_top');
  assert.equal(evaluate('data:widgets any w => w.sectionId == "footer" and data:widgets.size == 2', scope), true);
});
test('data:widgets is built from the template layout', () => {
  const xml = '<b:section id="sidebar_top"><b:widget id="Label1" type="Label"><b:includable id="main">L</b:includable></b:widget></b:section><b:if cond=\'data:widgets none w => w.sectionId == "sidebar_top"\'>EMPTY<b:else/>HAS</b:if>|<b:if cond=\'data:widgets.Label any (w => w.id == "Label1")\'>by-type</b:if>';
  assert.equal(renderTemplate(xml, createPageScope({ blog: { title: 'x' }, posts: [] }, '/')).replace(/<[^>]+>/g, ''), 'LHAS|by-type');
});
test('b:message supports b:param placeholders', () => {
  const html = renderTemplate('<b:message name="messages.hello"><b:param name="name" value="Ali"/></b:message>', { messages: { hello: 'Hi {name}!' } });
  assert.equal(html, 'Hi Ali!');
});
test('lenient mode skips broken parts and reports diagnostics; strict mode still throws', () => {
  const xml = '<div><b:include name="nope"/><p><b:if cond="data:a ~~ 1">x</b:if>kept</p><b:unknown/></div>';
  assert.throws(() => renderTemplate(xml, {}), /Missing b:includable/);
  const diagnostics = [];
  const html = renderTemplate(xml, {}, { lenient: true, diagnostics });
  assert.equal(html, '<div><p>kept</p></div>');
  assert.equal(diagnostics.length, 3);
  assert.ok(diagnostics.every(item => item.location?.line === 1));
});

import { mkdtemp, mkdir, copyFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { startServer } from '../packages/dev-server/src/index.js';
test('themes that only partly render can be imported explicitly and show warnings', async () => {
  const source = resolve(import.meta.dirname, '..');
  const dir = await mkdtemp(join(tmpdir(), 'bls-partial-'));
  await seedProject(source, dir);
  const { server, close } = await startServer({ port: 0, root: dir });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const xml = '<!DOCTYPE html><html><body><h1>Partial</h1><b:include name="missing"/></body></html>';
    const analysis = await (await post('/__studio/api/template/analyze', { xml })).json();
    assert.equal(analysis.preview.ok, false);
    assert.equal(analysis.partial.ok, true);
    assert.equal(analysis.partial.diagnosticCount, 1);
    assert.equal((await post('/__studio/api/template/import', { xml })).status, 422);
    assert.equal((await post('/__studio/api/template/import', { xml, allowPartial: true })).status, 200);
    const page = await (await fetch(base + '/')).text();
    assert.match(page, /<h1>Partial<\/h1>/);
    assert.match(page, /1 template warning/);
  } finally { close(); await rm(dir, { recursive: true, force: true }); }
});

test('platform-provided includable urlParamsAsFormInput renders as an empty fallback', () => {
  assert.equal(renderTemplate('<form><b:include name="urlParamsAsFormInput"/></form>', {}), '<form></form>');
});

test('protocol-relative URLs in skins and attributes are upgraded to https', () => {
  const html = renderTemplate('<html><b:skin><![CDATA[body{background:url(//resources.blogblog.com/a.png)}]]></b:skin><img src="//example.com/x.png"/></html>', {});
  assert.match(html, /url\(https:\/\/resources\.blogblog\.com\/a\.png\)/);
  assert.match(html, /src="https:\/\/example\.com\/x\.png"/);
});
test('?m=1 marks the request as mobile', () => {
  assert.equal(createPageScope({ blog: {} }, '/', { mobile: true }).blog.isMobileRequest, true);
});
