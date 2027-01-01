import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { startServer } from '../packages/dev-server/src/index.js';
import { validateForBlogger } from '../packages/dev-server/src/blogger-validator.js';
import { seedProject } from './support.js';

const source = resolve(import.meta.dirname, '..');
const api = '/__studio/api/';
async function fixture(fn) {
  const root = await mkdtemp(join(tmpdir(), 'bls-maintenance-'));
  let studio;
  try {
    await seedProject(source, root);
    for (const path of ['fixtures/gallery', 'fixtures/utilities'])
      await cp(join(source, path), join(root, path), {recursive:true});
    studio = await startServer({root, port:0, offline:true, warmAssets:false});
    const url = 'http://127.0.0.1:' + studio.server.address().port;
    const call = (path, method='GET', body) => fetch(url+path, {
      method, ...(body ? {headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)} : {})
    });
    await fn({root,call});
  } finally {
    await studio?.close();
    await rm(root, {recursive:true, force:true, maxRetries:5, retryDelay:100});
  }
}

test('cleaning XML downloads independently, has one empty section, and does not modify current theme', () => fixture(async ({root, call}) => {
  const original = await readFile(join(root,'fixtures/templates/example.xml'),'utf8');
  const store = join(root,'fixtures/data/blog.json');
  const dataBefore = await readFile(store);
  const response = await call(api+'template/cleaning.xml');
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-disposition'), /attachment; filename="blogger-cleaning.xml"/);
  const cleaning = await response.text();
  const validation = validateForBlogger(cleaning);
  assert.equal(validation.readyForBlogger,true);
  assert.equal(validation.summary.widgets,0);
  assert.equal(validation.summary.sections,1);
  assert.doesNotMatch(cleaning, /<script|<link|<b:widget\b/);
  assert.equal(cleaning, await readFile(join(source,'fixtures/utilities/cleaning.xml'),'utf8'));
  assert.equal(await readFile(join(root,'fixtures/templates/example.xml'),'utf8'),original);
  assert.deepEqual(await readFile(store),dataBefore);
  const presets = await (await call(api+'template/presets')).json();
  assert.equal(presets.presets.length,6);
  assert.deepEqual(presets.cleaning,{available:true,active:false});
}));

test('applying cleaning and reset retain blog data and active workspace; restore reinstates original XML',()=>fixture(async({root,call})=>{
  const original = await readFile(join(root,'fixtures/templates/example.xml'),'utf8');
  const cleaner = await readFile(join(root,'fixtures/utilities/cleaning.xml'),'utf8');
  const white = await readFile(join(root,'fixtures/gallery/white.xml'),'utf8');
  const database = join(root,'fixtures/data/blog.json');
  const active = join(root,'fixtures/templates/example.xml');
  const backup = join(root,'.bls-workspaces/kept/.recovery/example.before-import.xml');
  assert.equal((await call(api+'workspaces','POST',{id:'kept',name:'Kept'})).status,201);
  assert.equal((await call(api+'workspaces/switch','POST',{id:'kept'})).status,200);
  const before = await readFile(database);
  const wsDb = join(root,'.bls-workspaces/kept/blog.json');
  const wsBefore = await readFile(wsDb);
  const presets = await (await call(api+'template/presets')).json();
  const apply = await call(api+'template/presets/switch','POST',{id:'cleaning',revision:presets.revision,path:'/posts/hello?m=1'});
  assert.equal(apply.status,200,await apply.clone().text());
  const clean = await apply.json();
  assert.equal(await readFile(active,'utf8'),cleaner);
  assert.equal(await readFile(backup,'utf8'),original);
  assert.equal(await readFile(join(root,'.bls-workspaces/kept/theme.xml'),'utf8'),cleaner);
  assert.deepEqual(await readFile(database),before);
  assert.deepEqual(await readFile(wsDb),wsBefore);
  assert.equal((await (await call(api+'template/presets')).json()).cleaning.active,true);
  for (const path of ['/','/posts/hello?m=1','/p/about','/search?q=Hello']) {
    const preview = await call(path);
    assert.equal(preview.status,200);
    const html = await preview.text();
    assert.doesNotMatch(html, /<b:section|<b:widget|<article\b/);
    assert.match(html, /<div id="main" class="section"><\/div>/);
  }
  const restore = await call(api+'template/restore','POST',{revision:clean.revision});
  assert.equal(restore.status,200);
  assert.equal(await readFile(active,'utf8'),original);
  assert.deepEqual(await readFile(database),before);
  const stale = await call(api+'template/presets/switch','POST',{id:'white',revision:clean.revision});
  assert.equal(stale.status,409);
  assert.equal(await readFile(active,'utf8'),original);
  const reset = await call(api+'template/presets/switch','POST',{id:'white',revision:(await restore.json()).revision});
  assert.equal(reset.status,200);
  assert.equal(await readFile(active,'utf8'),white);
  assert.equal(await readFile(backup,'utf8'),original);
  assert.deepEqual(await readFile(database),before);
  assert.deepEqual(await readFile(wsDb),wsBefore);
  assert.equal(await readFile(join(root,'.bls-workspaces/kept/theme.xml'),'utf8'),white);
  assert.equal((await (await call(api+'template/presets')).json()).presets.find(p=>p.active)?.id,'white');
}));

test('deleting a saved project affects only that project and detaches an active working copy',()=>fixture(async({root,call})=>{
  const make = (id) => call(api+'workspaces','POST',{id,name:id});
  assert.equal((await make('active-copy')).status,201);
  assert.equal((await make('other-copy')).status,201);
  assert.equal((await make('third-copy')).status,201);
  assert.equal((await call(api+'workspaces/switch','POST',{id:'active-copy'})).status,200);
  const currentTheme = await readFile(join(root,'fixtures/templates/example.xml'));
  const currentData = await readFile(join(root,'fixtures/data/blog.json'));
  const otherTheme = await readFile(join(root,'.bls-workspaces/other-copy/theme.xml'));
  const otherData = await readFile(join(root,'.bls-workspaces/other-copy/blog.json'));
  const third = await call(api+'workspaces/third-copy','DELETE');
  assert.equal(third.status,200);
  assert.equal((await third.json()).activeDetached,false);
  assert.equal((await (await call(api+'workspaces')).json()).workspaces.find(w=>w.active)?.id,'active-copy');
  const deleted = await call(api+'workspaces/active-copy','DELETE');
  assert.equal(deleted.status,200);
  assert.equal((await deleted.json()).activeDetached,true);
  const list = (await (await call(api+'workspaces')).json()).workspaces;
  assert.deepEqual(list.map(w=>w.id),['other-copy']);
  assert.equal(list[0].active,false);
  assert.deepEqual(await readFile(join(root,'fixtures/templates/example.xml')),currentTheme);
  assert.deepEqual(await readFile(join(root,'fixtures/data/blog.json')),currentData);
  assert.deepEqual(await readFile(join(root,'.bls-workspaces/other-copy/theme.xml')),otherTheme);
  assert.deepEqual(await readFile(join(root,'.bls-workspaces/other-copy/blog.json')),otherData);
  assert.equal((await call(api+'workspaces/active-copy','DELETE')).status,404);
  assert.equal((await call(api+'workspaces/%2e%2e%2fother-copy','DELETE')).status,400);
  assert.equal((await call(api+'workspaces/switch','POST',{id:'other-copy'})).status,200);
}));
