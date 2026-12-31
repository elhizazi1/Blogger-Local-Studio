import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { inspectTheme } from '../packages/dev-server/src/theme-designer.js';
const html = await readFile(new URL('../apps/dashboard/index.html', import.meta.url), 'utf8');
test('mobile workspace keeps secondary tabs reachable and theme search separate', () => {
  assert.match(html, /id="mobile-more"/);
  assert.match(html, /\.tabs\.more-open/);
  assert.match(html, /id="customize-search"/);
  assert.match(html, /function filterCustomize\(/);
  assert.match(html, /data-section="layout"/);
  assert.match(html, /data-section="customize"/);
});
test('theme groups are detected generically from b:skin', () => {
  const xml = `<b:skin><![CDATA[<Group description="Colors"><Variable name="x" type="color" value="#ffffff"/></Group><Variable name="y" type="string" value="ok"/>]]></b:skin>`;
  const result = inspectTheme(xml);
  assert.equal(result.variables[0].group, 'Colors');
  assert.equal(result.variables[1].group, 'General');
});

test('mobile developer tool categories stay in one horizontally scrolling row', () => {
  assert.match(html, /\.tools-filter\{flex-wrap:nowrap;overflow-x:auto;overscroll-behavior-x:contain;/);
  assert.doesNotMatch(html, /\.tools-filter\{[^}]*flex-wrap:wrap/);
});
