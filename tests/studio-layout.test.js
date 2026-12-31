import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { analyzeLayout, applyLayout, LayoutError } from '../packages/dev-server/src/layout.js';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
import { createPageScope } from '../packages/mock-data/src/index.js';

const dir = new URL('../fixtures/templates/', import.meta.url);
const refFile = existsSync(new URL('../fixtures/reference/indie.xml', import.meta.url)) ? 'indie.xml' : 'mit-v3-reference.xml';
const hasIndie = true;
// Pinned reference template: fixtures/templates/example.xml is the user's active template and changes.
const read = name => readFile(new URL(name, dir), 'utf8');
const readReference = name => readFile(new URL(name === 'indie.xml' ? refFile : name, new URL('../fixtures/reference/', import.meta.url)), 'utf8');
const request = layout => ({ sections: layout.sections.map(s => ({ id: s.id, widgets: s.widgets.map(w => ({ id: w.id, title: w.title, visible: w.visible })) })) });
const section = (req, id) => req.sections.find(s => s.id === id);
const ids = (layout, id) => layout.sections.find(s => s.id === id).widgets.map(w => w.id);
const SAMPLE = `<?xml version="1.0"?>
<html>
  <body>
    <b:section id='a' name='A'>
      <b:widget id='W1' title='One' type='Text' visible='true'><b:includable id='main'><p>1</p></b:includable></b:widget>
      <b:widget id='W2' title='Two' type='Text'><b:includable id='main'><p>2</p></b:includable></b:widget>
    </b:section>
    <div>
      <b:section id='b' name='B' showaddelement='false' maxwidgets='1'/>
      <b:section id='c' name='C'>
        <!-- keep me -->
      </b:section>
    </div>
  </body>
</html>`;

test('every fixture template round-trips byte-for-byte when the layout is unchanged', async () => {
  const folders = ['../fixtures/defaults/', '../fixtures/reference/', '../fixtures/templates/'].map(p => new URL(p, import.meta.url));
  const files = [];
  for (const folder of folders) { try { for (const name of await readdir(folder)) if (name.endsWith('.xml')) files.push(new URL(name, folder)); } catch { /* folder may not exist */ } }
  assert.ok(files.length >= 2);
  for (const file of files) {
    const name = file.pathname.split('/').slice(-2).join('/');
    const xml = await readFile(file, 'utf8');
    const result = applyLayout(xml, request(analyzeLayout(xml)));
    assert.equal(result.changed, false, name);
    assert.equal(result.xml, xml, name);
  }
});

test('analyzeLayout lists sections and widgets with their Blogger flags', { skip: !hasIndie }, async () => {
  const layout = analyzeLayout(await readReference('indie.xml'));
  assert.equal(layout.editable, true);
  assert.equal(layout.sections.length, 8);
  const sidebar = layout.sections.find(s => s.id === 'sidebar_bottom');
  assert.equal(sidebar.showAddElement, true);
  assert.equal(layout.sections.find(s => s.id === 'header').showAddElement, false);
  const header = layout.sections.find(s => s.id === 'header').widgets[0];
  assert.deepEqual({ id: header.id, type: header.type, locked: header.locked, visible: header.visible }, { id: 'Header1', type: 'Header', locked: true, visible: true });
  assert.equal(layout.sections.flatMap(s => s.widgets).find(w => w.id === 'Label1').locked, false);
  assert.equal(layout.sections.flatMap(s => s.widgets).find(w => w.id === 'PageList1').conditional, true);
});

test('moving, reordering, hiding and renaming only touches the edited sections', { skip: !hasIndie }, async () => {
  const xml = await readReference('indie.xml');
  const req = request(analyzeLayout(xml));
  const bottom = section(req, 'sidebar_bottom');
  const archive = bottom.widgets.splice(0, 1)[0];
  section(req, 'sidebar_top').widgets.unshift(archive);
  const label = bottom.widgets.find(w => w.id === 'Label1');
  label.visible = false;
  label.title = `Tags & "More" <b>'x'`;
  const { xml: next, changed } = applyLayout(xml, req);
  assert.equal(changed, true);
  const result = analyzeLayout(next);
  assert.deepEqual(ids(result, 'sidebar_top'), ['BlogArchive1', 'Profile1']);
  assert.deepEqual(ids(result, 'sidebar_bottom'), ['Label1', 'ReportAbuse1']);
  const edited = result.sections.find(s => s.id === 'sidebar_bottom').widgets[0];
  assert.equal(edited.visible, false);
  assert.equal(edited.title, `Tags & "More" <b>'x'`);
  const without = text => text.replace(/<b:section class='sidebar_top'[\s\S]*?<\/b:section>/, '').replace(/<b:section class='sidebar_bottom'[\s\S]*?<\/b:section>/, '');
  assert.equal(without(next), without(xml));
  // the widget keeps its own settings and markup when it moves
  assert.ok(next.includes("<b:widget-setting name='showStyle'>FLAT</b:widget-setting>"));
  // and the result is still a template that renders
  const db = JSON.parse(await readFile(new URL('../fixtures/reference/blog.json', import.meta.url), 'utf8'));
  assert.ok(renderTemplate(next, createPageScope(db, '/')).length > 1000);
});

test('empty sections can be filled, emptied and self-closing sections are handled', () => {
  const layout = analyzeLayout(SAMPLE);
  assert.deepEqual(layout.sections.map(s => s.id), ['a', 'b', 'c']);
  assert.equal(layout.sections[1].showAddElement, false);
  assert.equal(layout.sections[1].maxWidgets, 1);
  // fill the self-closing section B and the comment-only section C
  let req = request(layout);
  section(req, 'b').widgets.push(section(req, 'a').widgets.shift());
  section(req, 'c').widgets.push(section(req, 'a').widgets.shift());
  let result = applyLayout(SAMPLE, req).xml;
  let next = analyzeLayout(result);
  assert.deepEqual([ids(next, 'a'), ids(next, 'b'), ids(next, 'c')], [[], ['W1'], ['W2']]);
  assert.ok(result.includes('<!-- keep me -->'), 'comments stay in the section');
  assert.ok(result.includes('</b:section>') && !/<b:section id='b'[^>]*\/>/.test(result), 'self-closing section became a normal element');
  // empty it again: no stray blank lines left behind
  req = request(next);
  section(req, 'a').widgets.push(...section(req, 'b').widgets.splice(0), ...section(req, 'c').widgets.splice(0));
  result = applyLayout(result, req).xml;
  assert.deepEqual(ids(analyzeLayout(result), 'a'), ['W1', 'W2']);
  assert.ok(!/\n[ \t]*\n[ \t]*\n/.test(result), 'no runs of blank lines');
});

test('invalid layout requests are rejected with a 400 and never produce output', { skip: !hasIndie }, async () => {
  const xml = await readReference('indie.xml');
  const base = () => request(analyzeLayout(xml));
  const cases = {
    'a missing widget': q => { q.sections.find(s => s.widgets.length).widgets.pop(); },
    'an unknown section': q => { q.sections[0].id = 'nope'; },
    'a duplicated widget': q => { q.sections.at(-1).widgets.push({ ...q.sections.find(s => s.widgets.length).widgets[0] }); },
    'an unknown widget': q => { q.sections[0].widgets.push({ id: 'Ghost1' }); },
    'a title with a line break': q => { q.sections.find(s => s.widgets.length).widgets[0].title = 'a\nb'; },
    'a title that is too long': q => { q.sections.find(s => s.widgets.length).widgets[0].title = 'x'.repeat(201); },
    'a non-boolean visibility': q => { q.sections.find(s => s.widgets.length).widgets[0].visible = 'no'; },
    'a missing section': q => { q.sections.pop(); }
  };
  for (const [label, mutate] of Object.entries(cases)) {
    const q = base(); mutate(q);
    assert.throws(() => applyLayout(xml, q), error => error instanceof LayoutError && error.status === 400, label);
  }
  assert.throws(() => applyLayout(xml, null), LayoutError);
  assert.throws(() => applyLayout(xml, { sections: 'x' }), LayoutError);
});

test('templates the editor cannot safely edit are reported, not mangled', () => {
  const nested = "<r><b:section id='a'><b:section id='b'/></b:section></r>";
  assert.equal(analyzeLayout(nested).editable, false);
  assert.throws(() => applyLayout(nested, { sections: [] }), error => error.status === 422);
  const dup = "<r><b:section id='a'><b:widget id='W' type='T'/></b:section><b:section id='b'><b:widget id='W' type='T'/></b:section></r>";
  assert.match(analyzeLayout(dup).problems.join(), /Duplicate widget id/);
  assert.match(analyzeLayout("<r><b:section name='x'/></r>").problems.join(), /no id/);
});

test('attributes are edited in the tag\'s own quote style without matching look-alikes in other values', () => {
  const xml = `<r><b:section id='s'><b:widget cond='data:x == " title=1 "' id='W' title="Old" type='T' visible='true'/></b:section></r>`;
  const req = { sections: [{ id: 's', widgets: [{ id: 'W', title: 'New "q"', visible: false }] }] };
  const out = applyLayout(xml, req).xml;
  assert.ok(out.includes(`title="New &quot;q&quot;"`), out);
  assert.ok(out.includes(`cond='data:x == " title=1 "'`), 'cond value untouched');
  assert.ok(out.includes(`visible='false'`));
  const w = analyzeLayout(out).sections[0].widgets[0];
  assert.deepEqual([w.title, w.visible], ['New "q"', false]);
});

test('layout editor reads and rewrites widget settings in place', () => {
  const xml = `<x><b:section id='a'><b:widget id='W' type='Label' title='T'>
  <b:widget-settings>
    <b:widget-setting name='display'>LIST</b:widget-setting>
    <b:widget-setting name='html'><![CDATA[<i>z</i>]]></b:widget-setting>
    <b:widget-setting name='empty'/>
  </b:widget-settings>
  <b:includable id='main'>x</b:includable></b:widget></b:section></x>`;
  assert.deepEqual(analyzeLayout(xml).sections[0].widgets[0].settings.map(s => [s.name, s.value]), [['display', 'LIST'], ['html', '<i>z</i>'], ['empty', '']]);
  const result = applyLayout(xml, { sections: [{ id: 'a', widgets: [{ id: 'W', settings: { display: 'CLOUD', html: '<b>]]>q</b>', empty: 'a&b', added: '1<2' } }] }] });
  const after = analyzeLayout(result.xml).sections[0].widgets[0].settings;
  assert.deepEqual(Object.fromEntries(after.map(s => [s.name, s.value])), { display: 'CLOUD', html: '<b>]]>q</b>', empty: 'a&b', added: '1<2' });
  assert.equal(applyLayout(xml, { sections: [{ id: 'a', widgets: [{ id: 'W' }] }] }).changed, false);
  assert.throws(() => applyLayout(xml, { sections: [{ id: 'a', widgets: [{ id: 'W', settings: { 'bad name': 'x' } }] }] }), /Invalid widget setting/);
});

test('invalid layout shapes and setting values fail with a validation error before settings are applied', () => {
  const mustReject=payload=>assert.throws(()=>applyLayout(SAMPLE,payload),error=>error instanceof LayoutError && error.status===400);
  for(const value of [null,{},[],{sections:null},{sections:'bad'},{sections:[null]},{sections:[{id:'a',widgets:[null]}]}])mustReject(value);
  for(const settings of [null,[],{valid:5},{valid:'bad\x00value'},{'bad name':'v'}]){
    const payload=request(analyzeLayout(SAMPLE));
    payload.sections[0].widgets[0].settings=settings;
    mustReject(payload);
  }
});
