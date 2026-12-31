import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../packages/dev-server/src/index.js';
import { resolve, join } from 'node:path';
import { mkdtemp, mkdir, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
const root=resolve(import.meta.dirname,'..');
async function withServer(run){
  // Use an isolated immutable reference: users may have imported a different active theme.
  const isolated = await mkdtemp(join(tmpdir(), 'bls-http-'));
  try {
    for (const [from,to] of [
      ['fixtures/reference/test-reference.xml','fixtures/templates/example.xml'],
      ['fixtures/reference/studio-regression-blog.json','fixtures/data/blog.json'],
      ['apps/dashboard/index.html','apps/dashboard/index.html']
    ]) {
      await mkdir(join(isolated,to.split('/').slice(0,-1).join('/')),{recursive:true});
      await copyFile(join(root,from),join(isolated,to));
    }
    const {server,close}=await startServer({port:0,root:isolated});
    try { await run(`http://127.0.0.1:${server.address().port}`); }
    finally { close(); }
  } finally { await rm(isolated,{recursive:true,force:true}); }
}
test('dashboard serves a local page inspector',async()=>withServer(async base=>{const r=await fetch(base+'/__studio');assert.equal(r.status,200);assert.match(await r.text(),/فحص سياق الصفحة/);}));
test('HTTP preview routes render expected page headings',async()=>withServer(async base=>{for(const [path,heading] of [['/','Latest posts'],['/posts/hello','Post page'],['/search/label/Development','Label page'],['/2026/11','Archive page'],['/missing','404 — Page not found']]){const r=await fetch(base+path);assert.equal(r.status,path==='/missing'?404:200,path);assert.ok((await r.text()).includes(heading),path);}}));
test('context API reports page type and filtered posts',async()=>withServer(async base=>{for(const [path,type,count] of [['/','homepage',2],['/posts/hello','item',1],['/search/label/Development','label',1],['/2026/11','archive',1],['/missing','error',0]]){const r=await fetch(base+'/__studio/context?path='+encodeURIComponent(path));assert.equal(r.status,200);const json=await r.json();assert.equal(json.view.type,type);assert.equal(json.postCount,count);}}));
test('context API rejects invalid paths',async()=>withServer(async base=>{const r=await fetch(base+'/__studio/context?path='+encodeURIComponent('//evil'));assert.equal(r.status,400);}));

test('local mock images survive Blogger size-token rewriting',async()=>withServer(async base=>{
 for(const path of ['1','1.svg','s0-e360-rw/1.svg','w640-h360/1.svg']){
  const res=await fetch(base+'/__studio/placeholder/'+path);
  assert.equal(res.status,200,path);
  assert.equal(res.headers.get('content-type'),'image/svg+xml');
  assert.match(await res.text(),/<svg /);
 }
 const unknown=await fetch(base+'/__studio/placeholder/other/1.svg');
 assert.equal(unknown.status,404);
}));
