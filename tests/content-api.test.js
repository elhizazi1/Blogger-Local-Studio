import test from 'node:test';
import { seedProject } from './support.js';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import http from 'node:http';
import { startServer } from '../packages/dev-server/src/index.js';
const source = resolve(import.meta.dirname, '..');
async function fixture(fn) {
 const root=await mkdtemp(join(tmpdir(),'bls-api-'));
 await seedProject(source,root);
 const {server,close}=await startServer({root,port:0});
 const base=`http://127.0.0.1:${server.address().port}`;
 const call=async(path,method='GET',body,headers={})=>fetch(base+path,{method,headers:{...headers,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 try {await fn({call,root,base});} finally {close();await rm(root,{recursive:true,force:true});}
}
test('blog settings persist and preserve other data',()=>fixture(async({call,root})=>{
 const r=await call('/__studio/api/blog','PUT',{title:'Updated',description:'New description',url:'http://localhost:4173',language:'ar'});
 assert.equal(r.status,200);
 const db=JSON.parse(await readFile(join(root,'fixtures/data/blog.json'),'utf8'));
 assert.equal(db.blog.title,'Updated');assert.equal(db.posts.length,2);
}));
test('post create update delete persists and changes preview',()=>fixture(async({call})=>{
 const post={title:'New article',summary:'Sample',url:'/posts/new-article',published:'2026-11-07',labels:['News']};
 const created=await call('/__studio/api/posts','POST',post);assert.equal(created.status,201);
 const {id}=await created.json();
 let preview=await call('/posts/new-article');assert.match(await preview.text(),/New article/);
 const updated=await call('/__studio/api/posts/'+id,'PUT',{...post,title:'Updated article'});assert.equal(updated.status,200);
 preview=await call('/posts/new-article');assert.match(await preview.text(),/Updated article/);
 const deleted=await call('/__studio/api/posts/'+id,'DELETE');assert.equal(deleted.status,200);
 const db=await (await call('/__studio/api/data')).json();assert.equal(db.posts.length,2);
}));
test('invalid and duplicate URLs do not alter database',()=>fixture(async({call,root})=>{
 const path=join(root,'fixtures/data/blog.json'), before=await readFile(path,'utf8');
 const post={title:'Bad',summary:'x',url:'/posts/hello',published:'2026-11-07',labels:[]};
 assert.equal((await call('/__studio/api/posts','POST',post)).status,400);
 assert.equal(await readFile(path,'utf8'),before);
}));
test('API rejects foreign origins and hosts',()=>fixture(async({call,base})=>{
 assert.equal((await call('/__studio/api/data','GET',undefined,{Origin:'https://attacker.example'})).status,403);
 const status=await new Promise((done,reject)=>{const req=http.get(base+'/__studio/api/data',{headers:{Host:'attacker.example'}},res=>{res.resume();res.on('end',()=>done(res.statusCode));});req.on('error',reject);});
 assert.equal(status,403);
}));

test('editing a Blogger post preserves its permalink and timestamp unless its day is changed',()=>fixture(async({call,root})=>{
  const file=join(root,'fixtures/data/blog.json'),db=JSON.parse(await readFile(file,'utf8'));
  db.posts[0]={...db.posts[0],url:'/2026/12/real-post.html',published:'2026-12-02T20:36:05+01:00',snippet:'Old snippet'};
  await writeFile(file,JSON.stringify(db));
  const old=db.posts[0], path='/__studio/api/posts/'+old.id;
  const payload={title:'Edited',summary:'New snippet',url:old.url,published:'2026-12-02',labels:[],body:'<p>Edited body</p>'};
  assert.equal((await call(path,'PUT',payload)).status,200);
  const edited=(await (await call('/__studio/api/data')).json()).posts[0];
  assert.equal(edited.published,old.published);
  assert.equal(edited.url,old.url);
  assert.equal(edited.snippet,'New snippet');
  assert.equal((await call(path,'PUT',{...payload,published:'2026-02-30'})).status,400);
  assert.equal((await call(path,'PUT',{...payload,url:'/2026/12/other.html'})).status,400);
  assert.equal((await call(path,'PUT',{...payload,published:'2026-12-03'})).status,200);
  assert.equal((await (await call('/__studio/api/data')).json()).posts[0].published,'2026-12-03');
}));

test('saved projects keep draft content private in ordinary routes, retain explicit preview and resist duplicate IDs',()=>fixture(async({call})=>{
 const post={title:'Unique draft secret',summary:'Private draft summary',url:'/posts/draft-secret',published:'2026-12-01',labels:['HiddenDraftLabel'],status:'draft',draft:true,body:'<p>UniqueDraftBody</p>'};
 assert.equal((await call('/__studio/api/workspaces','POST',{id:'first',name:'First'})).status,201);
 assert.equal((await call('/__studio/api/workspaces/switch','POST',{id:'first'})).status,200);
 assert.equal((await call('/__studio/api/posts','POST',post)).status,201);
 assert.equal((await call('/posts/draft-secret')).status,404);
 let preview=await call('/posts/draft-secret?preview=1');assert.equal(preview.status,200);assert.match(await preview.text(),/UniqueDraftBody/);
 for(const path of ['/','/search?q=draft','/search/label/HiddenDraftLabel','/2026/12','/feeds/posts/default?alt=json']){
  const r=await call(path);assert.doesNotMatch(await r.text(),/UniqueDraftBody|Unique draft secret/);
 }
 assert.equal((await call('/__studio/api/workspaces','POST',{id:'second',name:'Second'})).status,201);
 assert.equal((await call('/__studio/api/workspaces/switch','POST',{id:'second'})).status,200);
 const db=await (await call('/__studio/api/data')).json();const draft=db.posts.find(p=>p.url===post.url);
 assert.ok(draft);assert.equal((await call('/__studio/api/posts/'+draft.id,'DELETE')).status,200);
 assert.equal((await call('/__studio/api/workspaces','POST',{id:'first',name:'Overwrite'})).status,409);
 assert.equal((await call('/__studio/api/workspaces/switch','POST',{id:'first'})).status,200);
 assert.match(await (await call('/posts/draft-secret?preview=1')).text(),/UniqueDraftBody/);
 assert.equal((await call('/posts/draft-secret')).status,404);
}));

test('changing post status clears obsolete draft/private flags and editing page content preserves its draft',()=>fixture(async({call})=>{
 const post={title:'Status test',summary:'Status',url:'/posts/status-test',published:'2026-12-01',labels:[],body:'<p>Status test body</p>',status:'draft'};
 const created=await call('/__studio/api/posts','POST',post);assert.equal(created.status,201);
 const {id,draft}=await created.json();assert.equal(draft,true);
 assert.equal((await call('/posts/status-test')).status,404);
 assert.equal((await call('/__studio/api/posts/'+id,'PUT',{...post,status:'published'})).status,200);
 assert.equal((await call('/posts/status-test')).status,200);
 const page={title:'Draft page',url:'/p/draft-page.html',body:'<p>Draft page body</p>',draft:true};
 const createdPage=await call('/__studio/api/pages','POST',page);assert.equal(createdPage.status,201);
 const {id:pageId}=await createdPage.json();
 const updated=await call('/__studio/api/pages/'+pageId,'PUT',{title:page.title,url:page.url,body:'<p>Changed draft page body</p>'});
 assert.equal(updated.status,200);assert.equal((await updated.json()).draft,true);
 assert.equal((await call(page.url)).status,404);
 assert.match(await (await call(page.url+'?preview=1')).text(),/Changed draft page body/);
}));

test('advanced blog settings survive reload and optional post count can be reset',()=>fixture(async({call})=>{
 const base={title:'Settings journal',description:'Local description',url:'http://localhost:4173',language:'en'};
 const extra={metaDescription:'Search text',authorName:'Field author',postsPerPage:7,jumpLinkMessage:'Continue reading'};
 const r=await call('/__studio/api/blog','PUT',{...base,...extra});assert.equal(r.status,200);
 const blog=(await (await call('/__studio/api/data')).json()).blog;
 for(const [key,value] of Object.entries(extra))assert.equal(blog[key],value);
 assert.equal((await call('/__studio/api/blog','PUT',{...base,postsPerPage:''})).status,200);
 const reset=(await (await call('/__studio/api/data')).json()).blog;
 assert.equal(reset.postsPerPage,undefined);assert.equal(reset.metaDescription,extra.metaDescription);
}));


test('numeric IDs supported by local content imports remain editable and deletable by URL string',()=>fixture(async({call,root})=>{
 const file=join(root,'fixtures/data/blog.json'),db=JSON.parse(await readFile(file,'utf8'));
 db.posts[0].id=12345;await writeFile(file,JSON.stringify(db));
 const previous=db.posts[0],payload={title:'Numeric ID post',summary:previous.summary||'',url:previous.url,published:String(previous.published).slice(0,10),labels:previous.labels||[],body:'<p>Numeric body</p>'};
 const updated=await call('/__studio/api/posts/12345','PUT',payload);
 assert.equal(updated.status,200,await updated.clone().text());
 assert.equal((await updated.json()).id,12345,'do not rewrite existing identifiers');
 assert.match(await (await call(previous.url)).text(),/Numeric ID post/);
 const latest=JSON.parse(await readFile(file,'utf8')),ambiguous=JSON.stringify({...latest,posts:[...latest.posts,{...latest.posts[0],id:'12345',url:'/posts/another-id'}]});
 await writeFile(file,ambiguous);
 for(const method of ['PUT','DELETE']){
  const conflict=await call('/__studio/api/posts/12345',method,method==='PUT'?payload:undefined);
  assert.equal(conflict.status,409);assert.match((await conflict.json()).error,/Ambiguous post ID/);
  assert.equal(await readFile(file,'utf8'),ambiguous);
 }
 await writeFile(file,JSON.stringify(latest));
 const removed=await call('/__studio/api/posts/12345','DELETE');
 assert.equal(removed.status,200);assert.equal((await removed.json()).id,12345);
 assert.ok(!(await (await call('/__studio/api/data')).json()).posts.some(p=>p.id===12345));
}));

test('unsaved post and page preview renders the active theme without saving or altering draft visibility',()=>fixture(async({call,root})=>{
 const file=join(root,'fixtures/data/blog.json'),theme=join(root,'fixtures/theme.xml');
 const before=await readFile(file,'utf8');
 const post={title:'Uncommitted article',summary:'Preview only',url:'/2027/01/uncommitted.html',published:'2027-01-01',labels:['Private label'],status:'draft',draft:true,body:'<p>Only in the private editor preview</p>'};
 const page={title:'Uncommitted page',url:'/p/uncommitted.html',draft:true,body:'<p>Page only in the private editor preview</p>'};
 for(const [kind,content] of [['post',post],['page',page]]){
  const result=await call('/__studio/api/content/preview','POST',{kind,id:null,content,mobile:true,language:'en'});
  assert.equal(result.status,200,await result.clone().text());
  assert.match((await result.json()).html,/private editor preview/);
  assert.equal(await readFile(file,'utf8'),before);
  assert.equal((await call(content.url)).status,404);
  assert.equal((await call(content.url+'?preview=1')).status,404);
 }
 const existing=JSON.parse(before).posts[0];
 const preview=await call('/__studio/api/content/preview','POST',{kind:'post',id:String(existing.id),content:{...post,url:existing.url,title:'Edited but not saved'}});
 assert.equal(preview.status,200);assert.match((await preview.json()).html,/Edited but not saved/);
 assert.equal(await readFile(file,'utf8'),before);
 assert.doesNotMatch(await (await call(existing.url)).text(),/Edited but not saved/);
 assert.equal((await call('/__studio/api/content/preview','POST',{kind:'post',id:'unknown',content:post})).status,409);
 assert.equal((await call('/__studio/api/content/preview','POST',{kind:'post',id:null,content:{...post,url:existing.url}})).status,400);
 assert.equal((await call('/__studio/api/content/preview','POST',{kind:'page',content:page},{Origin:'https://attacker.example'})).status,403);
 assert.equal(await readFile(file,'utf8'),before);
}));

test('local page edits reject oversized bodies, preserve existing metadata and handle imported numeric IDs',()=>fixture(async({call,root})=>{
 const file=join(root,'fixtures/data/blog.json'),db=JSON.parse(await readFile(file,'utf8'));
 const page={id:987,title:'Imported page',url:'/p/imported.html',body:'<p>Original</p>',draft:true,published:'2020-01-02',author:{name:'Imported'},other:'untouched'};
 db.pages=[page];await writeFile(file,JSON.stringify(db));
 const before=await readFile(file,'utf8'),path='/__studio/api/pages/987';
 assert.equal((await call(path,'PUT',{title:'Edit',url:page.url,body:'x'.repeat(100001)})).status,400);
 assert.equal(await readFile(file,'utf8'),before);
 const updated=await call(path,'PUT',{title:'Edit',url:page.url,body:'<p>Changed</p>'});
 assert.equal(updated.status,200);assert.deepEqual(await updated.json(),{...page,title:'Edit',body:'<p>Changed</p>'});
 const dup=JSON.parse(await readFile(file,'utf8'));dup.pages.push({...page,id:'987',url:'/p/second.html'});
 const duplicate=JSON.stringify(dup);await writeFile(file,duplicate);
 assert.equal((await call(path,'DELETE')).status,409);assert.equal(await readFile(file,'utf8'),duplicate);
}));

test('explicit local publication clock and search description persist without changing an unchanged imported timestamp',()=>fixture(async({call,root})=>{
 const file=join(root,'fixtures/data/blog.json'),db=JSON.parse(await readFile(file,'utf8'));
 const old={...db.posts[0],published:'2026-11-07T16:27:51+01:00',metaDescription:'Old description',location:{name:'Preserve location'}};
 db.posts[0]=old;await writeFile(file,JSON.stringify(db));
 const post={title:old.title,url:old.url,summary:old.summary||'',labels:old.labels||[],body:old.body||'',published:'2026-11-07'};
 const path='/__studio/api/posts/'+encodeURIComponent(old.id);
 assert.equal((await call(path,'PUT',post)).status,200);
 let item=(await (await call('/__studio/api/data')).json()).posts[0];assert.equal(item.published,old.published);assert.equal(item.metaDescription,old.metaDescription);assert.deepEqual(item.location,old.location);
 assert.equal((await call(path,'PUT',{...post,publishedAt:'2026-11-08T18:45:00+01:00'})).status,400);
 assert.equal((await call(path,'PUT',{...post,publishedAt:'2026-11-07T18:45:00+01:00',metaDescription:'New local description'})).status,200);
 item=(await (await call('/__studio/api/data')).json()).posts[0];assert.equal(item.published,'2026-11-07T18:45:00+01:00');assert.equal(item.metaDescription,'New local description');assert.deepEqual(item.location,old.location);
 assert.equal((await call(path,'PUT',{...post,publishedAt:''})).status,200);
 assert.equal((await (await call('/__studio/api/data')).json()).posts[0].published,'2026-11-07');
 const created=await call('/__studio/api/pages','POST',{title:'Description page',url:'/p/description-page.html',body:'<p>Test</p>',draft:true,metaDescription:'Local page search description'});
 assert.equal(created.status,201);assert.equal((await created.json()).metaDescription,'Local page search description');
}));
