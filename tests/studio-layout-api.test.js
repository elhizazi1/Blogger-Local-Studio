import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../packages/dev-server/src/index.js';
import { resolve, join } from 'node:path';
import { mkdtemp, mkdir, copyFile, readFile, writeFile, access, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { existsSync } from 'node:fs';
const root = resolve(import.meta.dirname, '..');
const refSource = existsSync(join(root, 'fixtures/reference/indie.xml')) ? 'fixtures/reference/indie.xml' : 'fixtures/reference/mit-v3-reference.xml';
const hasIndie = true;
async function withServer(run, source=refSource) {
  const isolated = await mkdtemp(join(tmpdir(), 'bls-layout-'));
  try {
    // Pinned reference fixtures are copied in as the active template and data.
    for (const [from, to] of [[source, 'fixtures/templates/example.xml'], ['fixtures/reference/blog.json', 'fixtures/data/blog.json'], ['apps/dashboard/index.html', 'apps/dashboard/index.html']]) {
      await mkdir(join(isolated, to.split('/').slice(0, -1).join('/')), { recursive: true });
      await copyFile(join(root, from), join(isolated, to));
    }
    const { server, close } = await startServer({ port: 0, root: isolated });
    try { await run({ base: `http://127.0.0.1:${server.address().port}`, file: name => join(isolated, 'fixtures/templates', name) }); } finally { close(); }
  } finally { await rm(isolated, { recursive: true, force: true }); }
}
const get = async base => (await fetch(base + '/__studio/api/layout')).json();
const put = (base, body) => fetch(base + '/__studio/api/layout', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const arrange = layout => ({ revision: layout.revision, sections: layout.sections.map(s => ({ id: s.id, widgets: s.widgets.map(w => ({ id: w.id, title: w.title, visible: w.visible })) })) });
const exists = path => access(path).then(() => true, () => false);

test('GET /layout describes the active template and its revision', { skip: !hasIndie }, () => withServer(async ({ base }) => {
  const layout = await get(base);
  assert.equal(layout.editable, true);
  assert.equal(layout.canRestore, false);
  assert.match(layout.revision, /^[0-9a-f]{16}$/);
  assert.equal(layout.sections.length, 8);
}));

test('PUT /layout writes the new arrangement, keeps a layout backup and leaves the import backup alone', { skip: !hasIndie }, () => withServer(async ({ base, file }) => {
  const original = await readFile(file('example.xml'), 'utf8');
  const layout = await get(base);
  const body = arrange(layout);
  const moved = body.sections.find(s => s.id === 'sidebar_bottom').widgets.find(w => w.id === 'Label1');
  body.sections.find(s => s.id === 'sidebar_bottom').widgets = body.sections.find(s => s.id === 'sidebar_bottom').widgets.filter(w => w !== moved);
  body.sections.find(s => s.id === 'sidebar_top').widgets.push({ ...moved, title: 'وسوم' });
  const response = await put(base, body);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.changed, true);
  assert.equal(await readFile(file('example.before-layout.xml'), 'utf8'), original);
  assert.equal(await exists(file('example.before-import.xml')), false);
  const after = await get(base);
  assert.equal(after.revision, result.revision);
  assert.equal(after.canRestore, true);
  assert.deepEqual(after.sections.find(s => s.id === 'sidebar_top').widgets.map(w => [w.id, w.title]), [['Profile1', 'من أنا'], ['Label1', 'وسوم']]);
  // the preview really renders the renamed widget
  assert.ok((await (await fetch(base + '/?bar=0')).text()).includes('وسوم'));
}));

test('an unchanged layout is a no-op: nothing is rewritten and no backup is created', { skip: !hasIndie }, () => withServer(async ({ base, file }) => {
  const layout = await get(base);
  const response = await put(base, arrange(layout));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).changed, false);
  assert.equal(await exists(file('example.before-layout.xml')), false);
}));

test('a stale revision is refused with 409 and never overwrites an outside edit', { skip: !hasIndie }, () => withServer(async ({ base, file }) => {
  const layout = await get(base);
  const edited = (await readFile(file('example.xml'), 'utf8')) + '\n<!-- hand edit -->\n';
  await writeFile(file('example.xml'), edited);
  const body = arrange(layout);
  body.sections.find(s => s.id === 'sidebar_bottom').widgets[0].visible = false;
  const response = await put(base, body);
  assert.equal(response.status, 409);
  assert.equal(await readFile(file('example.xml'), 'utf8'), edited);
}));

test('invalid payloads are rejected without touching the template', { skip: !hasIndie }, () => withServer(async ({ base, file }) => {
  const original = await readFile(file('example.xml'), 'utf8');
  const layout = await get(base);
  const missing = arrange(layout); missing.sections[0].widgets.pop(); missing.sections[1].widgets.pop();
  assert.equal((await put(base, missing)).status, 400);
  assert.equal((await put(base, { sections: [] })).status, 400);
  assert.equal((await put(base, { revision: layout.revision, sections: 'x' })).status, 400);
  const badTitle = arrange(layout); badTitle.sections.find(s => s.widgets.length).widgets[0].title = 'a\nb';
  assert.equal((await put(base, badTitle)).status, 400);
  assert.equal(await readFile(file('example.xml'), 'utf8'), original);
}));

test('POST /layout/restore brings back the template from before the last layout save', { skip: !hasIndie }, () => withServer(async ({ base, file }) => {
  const original = await readFile(file('example.xml'), 'utf8');
  const restoreWithoutBackup = await fetch(base + '/__studio/api/layout/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(restoreWithoutBackup.status, 404);
  const body = arrange(await get(base));
  body.sections.find(s => s.id === 'sidebar_bottom').widgets[0].visible = false;
  assert.equal((await put(base, body)).status, 200);
  assert.notEqual(await readFile(file('example.xml'), 'utf8'), original);
  const restored = await fetch(base + '/__studio/api/layout/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(restored.status, 200);
  assert.equal(await readFile(file('example.xml'), 'utf8'), original);
}));

test('layout routes only answer local requests', { skip: !hasIndie }, () => withServer(async ({ base }) => {
  const response = await fetch(base + '/__studio/api/layout', { headers: { Origin: 'http://evil.example' } });
  assert.equal(response.status, 403);
}));

test('local layout rejects invalid settings without changing fixture or creating backup', () => withServer(async ({base,file})=>{
  const template=file('example.xml');
  const before=await readFile(template);
  const layout=await get(base);
  const body=arrange(layout);
  const widget=body.sections.flatMap(section=>section.widgets)[0];
  assert.ok(widget);
  widget.settings={valid:7};
  const response=await put(base,body);
  assert.equal(response.status,400);
  assert.match((await response.json()).error,/Invalid widget setting/);
  assert.deepEqual(await readFile(template),before);
  assert.equal(await exists(file('example.before-layout.xml')),false);
}, 'fixtures/defaults/theme.xml'));

test('layout frame is opaque-origin, CSP nonce restricted, localized and does not execute templates', async()=>{
  const isolated=await mkdtemp(join(tmpdir(),'bls-layout-frame-'));
  const xml='<html><head><b:skin/><script>window.templateExecuted=true</script></head><body><b:section id="s"><b:widget id="HTML1" type="HTML" title="Sample"/></b:section></body></html>';
  let app;
  try{
    await mkdir(join(isolated,'fixtures/templates'),{recursive:true});
    await writeFile(join(isolated,'fixtures/templates/example.xml'),xml);
    app=await startServer({port:0,root:isolated,engineRoot:root,offline:true,warmAssets:false});
    const base='http://127.0.0.1:'+app.server.address().port+'/__studio/layout-preview';
    const direct=await fetch(base),directHTML=await direct.text();
    assert.match(direct.headers.get('content-security-policy'),/sandbox$/);
    assert.doesNotMatch(directHTML,/<script\b/);
    const interactive=await fetch(base+'?n=0123456789abcdef0123456789abcdef&lang=ar&theme=dark'),html=await interactive.text(),csp=interactive.headers.get('content-security-policy');
    assert.match(csp,/sandbox allow-scripts; script-src 'nonce-/);
    assert.doesNotMatch(csp,/allow-same-origin|script-src[^;]*unsafe-inline/);
    const nonce=/<script nonce="([^"]+)"/.exec(html)?.[1];assert.ok(nonce);assert.ok(csp.includes("'nonce-"+nonce+"'"));
    assert.equal((html.match(/<script\b/g)||[]).length,1);
    assert.doesNotMatch(html,/window\.templateExecuted/);
    assert.match(html,/lang="ar"[^>]*data-theme="dark"/);
    assert.match(html,/إضافة أداة/);
    assert.match(html,/data-bls-action="edit"/);
    assert.equal(await readFile(join(isolated,'fixtures/templates/example.xml'),'utf8'),xml);
  }finally{app?.close();await rm(isolated,{recursive:true,force:true});}
});

test('raw editor and tools layout selectors can revalidate without resending unchanged source',()=>withServer(async({base,file})=>{
 const raw=async suffix=>(await (await fetch(base+'/__studio/api/template'+suffix)).json());
 const full=await raw(''),light=await raw('?report=0');
 assert.equal(typeof full.xml,'string');assert.ok(full.report);
 assert.deepEqual(light,{xml:full.xml,revision:full.revision});
 assert.deepEqual(await raw('?report=0&revision='+light.revision),{revision:light.revision,unchanged:true});
 const layout=await get(base),choices=async revision=>(await (await fetch(base+'/__studio/api/layout?choicesRevision='+revision)).json());
 assert.deepEqual(await choices(layout.revision),{revision:layout.revision,unchanged:true});
 const edited=full.xml+'\n<!-- outside editor -->\n';
 await writeFile(file('example.xml'),edited);
 const changed=await raw('?report=0&revision='+full.revision);
 assert.equal(changed.xml,edited);assert.notEqual(changed.revision,full.revision);
 const changedChoices=await choices(layout.revision);assert.ok(Array.isArray(changedChoices.sections));assert.equal(changedChoices.revision,changed.revision);
 assert.equal((await fetch(base+'/__studio/api/template?report=0',{headers:{Origin:'http://evil.example'}})).status,403);
},'fixtures/defaults/theme.xml'));

test('duplicate widget honors layout constraints, revision, stored settings and recovery backup',()=>withServer(async({base,file})=>{
  const original='<html><head><b:skin/></head><body><b:section id="open" maxwidgets="2"><b:widget id="Text1" type="Text" title="Original" locked="true"><b:widget-settings><b:widget-setting name="text">hello &amp; more</b:widget-setting></b:widget-settings></b:widget></b:section><b:section id="closed" showaddelement="false"><b:widget id="Text2" type="Text"/></b:section></body></html>';
  const template=file('example.xml');await writeFile(template,original);
  const post=(route,body)=>fetch(base+'/__studio/api/layout/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const before=await get(base);
  assert.equal((await post('widget/duplicate',{id:'Text2',revision:before.revision,respectConstraints:true})).status,400);
  assert.equal(await readFile(template,'utf8'),original);
  assert.equal(await exists(file('example.before-layout.xml')),false);
  const response=await post('widget/duplicate',{id:'Text1',revision:before.revision,respectConstraints:true});
  assert.equal(response.status,200);
  const result=await response.json();assert.equal(result.id,'Text3');
  const after=await get(base);assert.equal(after.revision,result.revision);
  assert.deepEqual(after.sections[0].widgets.map(w=>w.id),['Text1','Text3']);
  assert.equal(after.sections[0].widgets[1].title,after.sections[0].widgets[0].title);
  assert.deepEqual(after.sections[0].widgets[1].settings,after.sections[0].widgets[0].settings);
  assert.equal(after.sections[0].widgets[1].locked,false);
  assert.equal(await readFile(file('example.before-layout.xml'),'utf8'),original);
  const copied=await readFile(template,'utf8');
  assert.equal((await post('widget/duplicate',{id:'Text1',revision:before.revision,respectConstraints:false})).status,409);
  assert.equal((await post('widget/duplicate',{id:'Text1',revision:after.revision,respectConstraints:true})).status,400);
  assert.equal(await readFile(template,'utf8'),copied);
  const override=await post('widget/duplicate',{id:'Text1',revision:after.revision,respectConstraints:false});
  assert.equal(override.status,200);
  const restored=await post('restore',{revision:(await override.json()).revision});
  assert.equal(restored.status,200);
  assert.equal(await readFile(template,'utf8'),copied);
},'fixtures/defaults/theme.xml'));
