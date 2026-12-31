import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {startServer} from '../packages/dev-server/src/index.js';
import {seedProject} from './support.js';

const source=resolve(import.meta.dirname,'..');
const label=(name,extra='')=>`<!doctype html><html b:layoutsVersion="3" b:defaultwidgetversion="2"><head><title>Preset</title></head><body><h1>${name}</h1>${extra}</body></html>`;
const home='/__studio/api/template/presets';
const install=home+'/switch';
const blog={
  blog:{title:'Offline',language:'ar',url:'http://localhost:4173'},
  posts:[{id:'sample',title:'Synthetic first article',url:'/posts/synthetic',body:'<p>Body.</p>',labels:['Demo'],published:'2026-12-01'}],
  pages:[]
};
async function fixture(run){
  const root=await mkdtemp(join(tmpdir(),'bls-switch-'));
  let server;
  try{
    await seedProject(source,root);
    await mkdir(join(root,'fixtures/gallery'),{recursive:true});
    const themes={white:label('White clean workspace'),contempo:label('Contempo-like test'),
      emporio:label('Grid test'),essential:label('Broken on mobile',`<b:if cond="data:view.isPost and data:blog.isMobile"><b:include name="missing"/></b:if>`)};
    for(const [name,content] of Object.entries(themes))await writeFile(join(root,'fixtures/gallery',name+'.xml'),content);
    const active=join(root,'fixtures/templates/example.xml'),data=join(root,'fixtures/data/blog.json');
    await writeFile(active,themes.white);await writeFile(data,JSON.stringify(blog));
    server=await startServer({root,port:0,offline:true,warmAssets:false,fetchAsset:()=>assert.fail('Offline preview attempted an outbound asset fetch')});
    const origin=`http://127.0.0.1:${server.server.address().port}`;
    const call=(route,body)=>fetch(origin+route,{...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    await run({call,active,data,themes,backup:join(root,'fixtures/templates/example.before-import.xml')});
  }finally{
    server?.close();
    await rm(root,{recursive:true,force:true});
  }
}
test('one request switches the preset, preserves article and content, and publishes one change',()=>fixture(async({call,active,data,themes,backup})=>{
  const first=await (await call(home)).json(), before=await readFile(data);
  assert.equal(first.presets.find(row=>row.active)?.id,'white');
  assert.ok(first.presets.every(row=>row.provenance==='studio-original'));
  const path='/posts/synthetic?m=1';
  const applied=await call(install,{id:'contempo',revision:first.revision,path});
  assert.equal(applied.status,200,await applied.clone().text());
  const change=await applied.json();
  assert.equal(change.changed,true);
  assert.equal(await readFile(active,'utf8'),themes.contempo);
  assert.equal(await readFile(backup,'utf8'),themes.white);
  assert.deepEqual(await readFile(data),before);
  assert.match(await (await call(path+'&studioFrame=1&__bls_ui=27')).text(),/Contempo-like test/);
  const detail=await (await call('/__studio/context?path='+encodeURIComponent(path))).json();
  assert.equal(detail.device,'mobile');assert.equal(detail.direction,'rtl');
  assert.equal(detail.selectedPost.title,blog.posts[0].title);
  assert.equal(detail.templateRevision,change.revision);
  const same=await (await call(install,{id:'contempo',revision:change.revision,path})).json();
  assert.equal(same.changed,false);
  assert.equal(await readFile(backup,'utf8'),themes.white);
  await delay(160);
  const after=await (await call('/health')).json();
  assert.equal(after.version,change.version);
  const undo=await call('/__studio/api/template/restore',{revision:change.revision});
  assert.equal(undo.status,200,await undo.clone().text());
  assert.equal(await readFile(active,'utf8'),themes.white);
}));
test('rejected or stale preset switch cannot replace active XML',()=>fixture(async({call,active,themes})=>{
  const initial=await (await call(home)).json();
  const failed=await call(install,{id:'essential',revision:initial.revision,path:'/posts/synthetic?m=1'});
  assert.equal(failed.status,422);
  assert.equal((await failed.json()).issue.category,'missing-includable');
  assert.equal(await readFile(active,'utf8'),themes.white);
  const missing=await call(install,{id:'notable',revision:initial.revision});
  assert.equal(missing.status,404);
  const ok=await call(install,{id:'emporio',revision:initial.revision});
  assert.equal(ok.status,200);
  const stale=await call(install,{id:'contempo',revision:initial.revision});
  assert.equal(stale.status,409);
  assert.equal(await readFile(active,'utf8'),themes.emporio);
}));
test('compatibility check shows the actual path/device issue before import',()=>fixture(async({call,themes,active})=>{
  const path='/posts/synthetic?m=1';
  const analysis=await call('/__studio/api/template/analyze',{xml:themes.essential,path});
  assert.equal(analysis.status,200,await analysis.clone().text());
  const result=await analysis.json();
  assert.equal(result.preview.ok,true);
  assert.equal(result.current.mode,'mobile');
  assert.equal(result.current.path,path);
  assert.equal(result.current.issue.category,'missing-includable');
  assert.equal(result.current.issue.location.element,'b:include');
  assert.equal(await readFile(active,'utf8'),themes.white);
}));
