import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,writeFile,mkdir,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {startTranslationPreview,canTranslatePublishedBlog} from '../packages/dev-server/src/translation-preview.js';
import {startServer} from '../packages/dev-server/src/index.js';
import {seedProject} from './support.js';
const XML='<html xmlns:b="http://www.google.com/2005/gml/b" lang="en"><head><b:skin><![CDATA[body{}]]></b:skin><title><data:blog.title/></title></head><body><b:loop values="data:posts" var="p"><article><data:p.title/><data:p.body/></article></b:loop><p>Synthetic translation test, no external assets.</p></body></html>';
const HASH='aaaaaaaaaaaaaaaaaaaa.svg',PRIVATE='bbbbbbbbbbbbbbbbbbbb.svg',LINK='cccccccccccccccccccc.svg',BAD='dddddddddddddddddddd.svg';
const DB={blog:{title:'Synthetic public',language:'en'},posts:[{id:'1',title:'Local public post',url:'/posts/public',body:'Public paragraph',featuredImage:'/__studio/assets/'+HASH,status:'published',summary:'/__studio/assets/'+LINK+' /__studio/assets/'+BAD},{id:'2',title:'PRIVATE-DRAFT-SECRET',url:'/posts/draft',body:'DRAFT BODY',draft:true,featuredImage:'/__studio/assets/'+PRIVATE},{id:'3',title:'PRIVATE-STATUS-SECRET',url:'/posts/private',status:'TRASHED'},{id:'4',title:'UNVERIFIED-SECRET',url:'/posts/unverified',status:'unknown'},{id:'5',title:'FUTURE-SECRET',url:'/posts/future',published:'2099-01-01'}],pages:[{id:'21',title:'Private page',url:'/p/private.html',isPrivate:true},{id:'22',title:'Future page',url:'/p/future.html',published:'2099-01-01'},{id:'23',title:'Scheduled page',url:'/p/scheduled.html',status:'scheduled'}],comments:[{id:'11',postId:'2',body:'Private comment'},{id:'12',postId:'1',status:'pending',body:'Moderated comment'},{id:'13',postId:'1',published:'2099-01-01',body:'Future comment'}]};
const SVG='<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8"/></svg>';
const raw=async(base,path='/',options={})=>{
 const u=new URL(base);
 return new Promise((ready,fail)=>{
  const req=http.request({hostname:'127.0.0.1',port:u.port,path,method:options.method||'GET',headers:{Host:u.host,...options.headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>ready({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString()}));});req.on('error',fail);req.end(options.body);
 });
};
test('isolated published translation snapshot has bounded public routes, no private data/assets, no writes, exact host/origin and no CORS',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bls-trans-test-')),assetDirectory=join(dir,'assets');
 await mkdir(assetDirectory);await writeFile(join(assetDirectory,HASH),SVG);await writeFile(join(assetDirectory,PRIVATE),SVG);await writeFile(join(assetDirectory,BAD),'not an image');await symlink(join(assetDirectory,PRIVATE),join(assetDirectory,LINK));
 const preview=await startTranslationPreview({template:XML,database:DB,projectRoot:dir,assetDirectory});
 try{
  const base=preview.origin,home=await raw(base);assert.equal(home.status,200);assert.match(home.body,/Synthetic translation test|Local public post/);
  assert.doesNotMatch(home.body,/PRIVATE-DRAFT-SECRET|PRIVATE-STATUS-SECRET|UNVERIFIED-SECRET/);
  assert.match(home.headers['content-security-policy'],/frame-src 'self'; frame-ancestors 'self'; form-action 'none'/);assert.match(home.headers['content-security-policy'],/sandbox allow-scripts allow-same-origin/);
  assert.doesNotMatch(home.headers['content-security-policy'],/allow-popups|allow-forms|cdn\.jsdelivr|code\.jquery/);
  assert.equal(home.headers['cross-origin-resource-policy'],'same-origin');assert.equal(home.headers['cross-origin-opener-policy'],'same-origin');assert.equal(home.headers['access-control-allow-origin'],undefined);
  const feed=await raw(base,'/feeds/posts/default?alt=json');assert.equal(feed.status,200);assert.match(feed.body,/Local public post/);assert.doesNotMatch(feed.body,/PRIVATE|UNVERIFIED|FUTURE/);
  const comments=await raw(base,'/feeds/comments/default?alt=json');assert.equal(comments.status,200);assert.doesNotMatch(comments.body,/Private comment|Moderated comment|Future comment/);
  for(const p of ['/__studio','/__studio/api/data','/__studio/api/blogger/status','/__studio/api/blogger/callback?code=x','/.bls-auth/tokens.json','/fixtures/data/blog.json','/posts/draft','/posts/private','/posts/unverified','/posts/future','/p/private.html','/p/future.html','/p/scheduled.html','/feeds/pages/default/21?alt=json','/__studio/assets/'+PRIVATE,'/__studio/assets/'+LINK,'/__studio/assets/'+BAD,'/__studio/cache/xxx']){
   assert.ok((await raw(base,p)).status>=400,p);
  }
  assert.equal((await raw(base,'/__studio/assets/'+HASH)).status,200);
  assert.equal((await raw(base,'/__studio/vendor/jquery-3.7.0.min.js')).status,200);
  await writeFile(join(assetDirectory,HASH),SVG.replace('width="8"','width="9"'));assert.ok((await raw(base,'/__studio/assets/'+HASH)).status>=400,'changed referenced asset refused');
  assert.ok((await raw(base,'/feeds/posts/default?alt=json-in-script')).status>=400);
  for(const [method,headers,status]of [['POST',{},405],['GET',{Host:'untrusted.example'},403],['GET',{Origin:'http://evil.example'},403],['GET',{'Sec-Fetch-Site':'cross-site'},403],['HEAD',{},200]]){
   const r=await raw(base,'/',{method,headers});assert.equal(r.status,status);assert.equal(r.headers['access-control-allow-origin'],undefined);if(method==='HEAD')assert.equal(r.body,'');
  }
  assert.ok((await raw(base,'/?preview=1')).status>=400);
  await assert.rejects(startTranslationPreview({template:XML,database:DB,projectRoot:dir,assetDirectory,initialPath:'/posts/draft'}),/published page/);
  for(const blog of [{isPrivateBlog:true,title:'Private'},{isPrivate:true},{blogId:'1'},{blogId:''},{visibility:'private'},{privacy:'private'}]){
    assert.equal(canTranslatePublishedBlog(blog),false);
    await assert.rejects(startTranslationPreview({template:XML,database:{...DB,blog},projectRoot:dir,assetDirectory}),/demo content/);
  }
 }finally{preview.close();await rm(dir,{recursive:true,force:true})}
});
test('translation listener expires and admin lifecycle is explicit consent only; original dashboard preview remains opaque',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bls-trans-admin-'));await seedProject(resolve(import.meta.dirname,'..'),dir);
 const file=join(dir,'fixtures','templates','example.xml');await writeFile(file,XML);
 const app=await startServer({root:dir,engineRoot:resolve(import.meta.dirname,'..'),templateFile:file,port:0,offline:false,warmAssets:false});
 const base='http://127.0.0.1:'+app.server.address().port;const post=body=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 let isolated;
 try{
  const main=await raw(base,'/?m=1');assert.match(main.headers['content-security-policy'],/sandbox allow-scripts allow-forms allow-popups/);assert.doesNotMatch(main.headers['content-security-policy'],/allow-same-origin/);
  assert.equal((await raw(base,'/__studio/api/translation-preview/start',post({confirmed:false,path:'/'}))).status,400);
  const foreign=await raw(base,'/__studio/api/translation-preview/start',{...post({confirmed:true,path:'/'}),headers:{'Content-Type':'application/json',Origin:'http://evil.example'}});assert.equal(foreign.status,403);
  const started=await raw(base,'/__studio/api/translation-preview/start',post({confirmed:true,path:'/'}));assert.equal(started.status,200);
  isolated=new URL(JSON.parse(started.body).url).origin;assert.notEqual(isolated,base);
  assert.equal((await raw(isolated)).status,200);
  const crossover=await raw(base,'/__studio/api/data',{headers:{Origin:isolated,'Sec-Fetch-Site':'cross-site'}});assert.equal(crossover.status,403);assert.equal(crossover.headers['access-control-allow-origin'],undefined);
  const stopped=await raw(base,'/__studio/api/translation-preview/stop',post({}));assert.equal(stopped.status,200);await assert.rejects(raw(isolated));
  for(const id of ['translation-a','translation-b'])assert.equal((await raw(base,'/__studio/api/workspaces',post({id,name:id}))).status,201);
  assert.equal((await raw(base,'/__studio/api/workspaces/switch',post({id:'translation-a'}))).status,200);
  const first=await raw(base,'/__studio/api/translation-preview/start',post({confirmed:true,path:'/'}));assert.equal(first.status,200);
  const firstOrigin=new URL(JSON.parse(first.body).url).origin;
  assert.equal((await raw(base,'/__studio/api/workspaces/switch',post({id:'translation-b'}))).status,200);
  await assert.rejects(raw(firstOrigin));
  const second=await raw(base,'/__studio/api/translation-preview/start',post({confirmed:true,path:'/'}));assert.equal(second.status,200);
  const secondOrigin=new URL(JSON.parse(second.body).url).origin;
  const deleted=await raw(base,'/__studio/api/workspaces/translation-b',{method:'DELETE'});assert.equal(deleted.status,200);assert.equal(JSON.parse(deleted.body).activeDetached,true);
  await assert.rejects(raw(secondOrigin));

  await writeFile(join(dir,'fixtures/data/blog.json'),JSON.stringify({...DB,blog:{blogId:'123',title:'Private API import'}}));
  const restricted=await raw(base,'/__studio/api/translation-preview/start',post({confirmed:true,path:'/'}));assert.equal(restricted.status,403);
  const demo=await raw(base,'/__studio/api/translation-preview/start',post({confirmed:true,path:'/',useDemo:true}));assert.equal(demo.status,200);isolated=new URL(JSON.parse(demo.body).url).origin;assert.equal((await raw(isolated)).status,200);assert.doesNotMatch((await raw(isolated)).body,/Private API import/);
  app.close();await assert.rejects(raw(isolated));
  const short=await startTranslationPreview({template:XML,database:DB,projectRoot:dir,assetDirectory:join(dir,'fixtures/data/assets'),ttlMs:20});
  await new Promise(r=>setTimeout(r,60));assert.equal(short.active,false);await assert.rejects(raw(short.origin));
 }finally{app.close();await rm(dir,{recursive:true,force:true})}
});
