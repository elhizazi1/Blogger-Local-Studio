import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const html = await readFile(new URL('../apps/dashboard/index.html', import.meta.url), 'utf8');
test('dashboard exposes four separate tabs', () => {
  for (const name of ['preview','layout','posts','settings','inspector']) {
    assert.match(html, new RegExp('data-tab="' + name + '"'));
    assert.match(html, new RegExp('data-section="' + name + '"'));
  }
});
test('dashboard uses adaptive theme tokens', () => {
  assert.match(html, /prefers-color-scheme:dark/);
  assert.match(html, /background:var\(--field\)/);
});
test('dashboard protects unsaved post edits', () => {
  assert.match(html, /function allowDiscard\(\)/);
  assert.match(html, /beforeunload/);
});
test('dashboard understands deep links from the preview Studio bar', () => {
  assert.match(html, /function parseHash\(\)/);
  for (const name of ['preview','layout','posts','settings','inspector','templates']) assert.match(html, new RegExp(name));
  assert.match(html, /deepLink/);
});
test('layout editor renders template data as text and never as markup', () => {
  assert.match(html, /function h\(tag,attrs/);
  assert.match(html, /textContent/);
  const layoutScript = html.slice(html.indexOf('Layout editor:'), html.indexOf('Colour the status messages'));
  assert.ok(layoutScript.length > 1000);
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(layoutScript), 'no HTML string injection in the layout editor');
  for (const id of ['layout-board','layout-save','layout-discard','layout-restore','layout-unlock','layout-state']) assert.match(html, new RegExp('id="' + id + '"'));
});
