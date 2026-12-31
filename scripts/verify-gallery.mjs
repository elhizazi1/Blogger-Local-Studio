import assert from 'node:assert/strict';
import {cp,mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {startServer} from '../packages/dev-server/src/index.js';

const root=fileURLToPath(new URL('..',import.meta.url));
const project=await mkdtemp(join(tmpdir(),'bls-gallery-'));
const ids=['white','contempo','soho','emporio','notable','essential'];
const active='fixtures/templates/example.xml';
const sourceBlog='fixtures/defaults/blog.json';
const activeBlog='fixtures/data/blog.json';
let app;
try{
 await cp(join(root,'fixtures/defaults'),join(project,'fixtures/defaults'),{recursive:true});
 await cp(join(root,'fixtures/gallery'),join(project,'fixtures/gallery'),{recursive:true});
 await cp(join(root,'fixtures/defaults/assets'),join(project,'fixtures/data/assets'),{recursive:true});
 assert.deepEqual((await readdir(join(root,'fixtures/gallery'))).sort(),ids.map(x=>x+'.xml').sort());
 const originals=new Map(await Promise.all(ids.map(async id=>[id,await readFile(join(project,'fixtures/gallery',id+'.xml'))])));
 const seed=await readFile(join(project,sourceBlog));
 const db=JSON.parse(seed);
 assert.equal(db.posts.length,10);
 assert.equal(new Set(db.posts.map(post=>post.title)).size,10);
 assert.equal(new Set(db.posts.map(post=>post.url)).size,10);
 assert.equal(new Set(db.posts.map(post=>post.featuredImage)).size,10);
 assert.ok(db.pages.length>0);
 assert.ok(db.comments.length>0);
 app=await startServer({root:project,port:0,offline:true,warmAssets:false,fetchAsset:async()=>assert.fail('offline gallery used a remote asset')});
 const base='http://127.0.0.1:'+app.server.address().port;
 const send=(path,data)=>fetch(base+'/__studio/api/template/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const checkedJson=async response=>{const raw=await response.text();assert.equal(response.status,200,raw.slice(0,1000));return JSON.parse(raw)};
 const safe=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const presetList=()=>fetch(base+'/__studio/api/template/presets').then(checkedJson);
 const inspect=(path,revision)=>fetch(base+'/__studio/context?'+new URLSearchParams({path,revision})).then(checkedJson);
 let {revision,presets}=await presetList(), htmlCases=0;
 assert.deepEqual(presets.map(x=>x.id).sort(),[...ids].sort());
 assert.equal(presets.filter(x=>x.active).map(x=>x.id).join(),'white');
 assert.ok(presets.every(preset=>preset.provenance==='studio-original'));
 assert.deepEqual(await readFile(join(project,active)),originals.get('white'));
 const first=db.posts[0], term=first.title.split(/\s+/)[0];
 const label=first.labels[0], archive='/'+first.published.slice(0,7).replace('-','/');
 const nav=first.url+'?m=1';
 const routes=[['/',200],['/search?q='+encodeURIComponent(term),200],['/search/label/'+encodeURIComponent(label),200],
   [archive,200],[db.pages[0].url,200],['/not-present',404]];
 for(const post of db.posts){
   const image=post.featuredImage;
   assert.match(image,/^\/__studio\/assets\/[0-9a-f]{20}\.svg$/);
   assert.ok(post.body.includes(image),post.title+' includes its original inline image');
   assert.match(post.body,/<h2\b/i,post.title);
   assert.match(post.body,/<(?:figure|figcaption)\b/i,post.title);
   const reply=await fetch(base+image);
   assert.equal(reply.status,200,image);
   assert.equal(reply.headers.get('content-type'),'image/svg+xml',image);
   assert.match(await reply.text(),/<svg\b/,basename(image));
 }
 for(const id of [...ids.slice(1),'white']){
   const xml=originals.get(id).toString('utf8');
   const before=await readFile(join(project,active));
   const analysis=await checkedJson(await send('analyze',{xml,path:nav}));
   assert.equal(analysis.preview.ok,true,id);
   assert.equal(analysis.current.ok,true,id);
   assert.equal(analysis.current.mode,'mobile',id);
   assert.equal(analysis.coverage.counts.rendered,14,id);
   assert.deepEqual(await readFile(join(project,active)),before,'analysis never installs');
   const result=await checkedJson(await send('presets/switch',{id,revision,path:nav}));
   assert.equal(result.changed,true,id);
   revision=result.revision;
   assert.deepEqual(await readFile(join(project,active)),originals.get(id));
   const context=await inspect(nav,revision);
   assert.equal(context.templateRevision,revision);
   assert.equal(context.selectedPost.title,first.title);
   assert.equal(context.device,'mobile');
   assert.equal(context.direction,'rtl');
   const results=await presetList();
   assert.equal(results.presets.filter(p=>p.active).map(p=>p.id).join(),id);
   for(const [path,code,post] of [...routes,...db.posts.map(p=>[p.url,200,p])]){
    for(const mobile of ['0','1']){
     const url=new URL(path,base);
     url.searchParams.set('m',mobile);
     url.searchParams.set('bar','0');
     const response=await fetch(url);
     assert.equal(response.status,code,id+' '+path);
     const html=await response.text();
     assert.match(html,new RegExp('data-studio-preset="'+id+'"'),path);
     assert.doesNotMatch(html,/id="bls-diagnostics"/,path);
     if(post){
      assert.ok(html.includes(safe(post.title)),post.title);
      assert.ok(html.includes(post.featuredImage),post.title+' embeds its image');
      assert.match(html,/class="story-body"/,post.title);
     }
     htmlCases++;
    }
   }
 }
 assert.deepEqual(await readFile(join(project,activeBlog)),seed,'switching never alters blog content');
 const end=await checkedJson(await send('presets/switch',{id:'white',revision,path:nav}));
 assert.equal(end.changed,false);
 assert.equal(end.revision,revision);
 const incompatible=await send('import',{xml:'<html><body><b:include name="missing"/></body></html>',path:nav,revision});
 assert.equal(incompatible.status,422);
 assert.deepEqual(await readFile(join(project,active)),originals.get('white'));
 const stale=await send('presets/switch',{id:'soho',revision:'0000000000000000',path:nav});
 assert.equal(stale.status,409);
 assert.deepEqual(await readFile(join(project,active)),originals.get('white'));
 console.log('PASS '+htmlCases+' offline HTTP previews across 6 presets; 10 local images; 6 one-request switches; context, analysis, invalid import and unchanged data verified.');
} finally {
 if(app)app.close();
 await rm(project,{recursive:true,force:true});
}
