import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';

test('super resolves parent definition instead of recursively invoking override', () => {
  const xml = `<b:defaultmarkups><b:defaultmarkup type="Common"><b:includable id="part">BASE</b:includable></b:defaultmarkup><b:defaultmarkup type="Header"><b:includable id="part">TYPE(<b:include name="super.part"/>)</b:includable></b:defaultmarkup></b:defaultmarkups><b:widget id="Header1" type="Header"><b:includable id="main"><b:include name="part"/></b:includable><b:includable id="part">LOCAL(<b:include name="super.part"/>)</b:includable></b:widget>`;
  assert.equal(renderTemplate(xml, {}), 'LOCAL(TYPE(BASE))');
});
test('known platform super fallback works when parent definition is absent', () => {
  const xml = `<b:defaultmarkups><b:defaultmarkup type="Header"><b:includable id="image"><b:include name="super.image"/></b:includable></b:defaultmarkup></b:defaultmarkups><b:widget type="Header" id="Header1"><b:includable id="main"><b:include name="image"/></b:includable></b:widget>`;
  assert.equal(renderTemplate(xml, {}), '');
});
test('widget default main is used when local main absent', () => {
  const xml = `<b:defaultmarkups><b:defaultmarkup type="Header"><b:includable id="main">DEFAULT MAIN</b:includable></b:defaultmarkup></b:defaultmarkups><b:widget type="Header" id="Header1"/>`;
  assert.equal(renderTemplate(xml, {}), 'DEFAULT MAIN');
});

test('unknown platform super still reports a missing definition', () => {
 const xml = `<b:widget type="Header" id="Header1"><b:includable id="main"><b:include name="super.unknownPart"/></b:includable></b:widget>`;
 assert.throws(() => renderTemplate(xml, {}), /Missing inherited Blogger includable: super.unknownPart/);
});
