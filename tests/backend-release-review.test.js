import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,stat,chmod,symlink,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {startServer} from '../packages/dev-server/src/index.js';
import {seedProject} from './support.js';
import {loadBloggerAuth,saveBloggerConfig,saveBloggerTokens,clearBloggerTokens,importBlogViaApi,apiDataToDatabase,getBlogCardStats,listBlogLabels,listPosts,BLOGGER_SCOPE} from '../packages/blogger-api/src/index.js';
import {validatePluginPackage} from '../packages/dev-server/src/plugins.js';
import {createPageScope} from '../packages/mock-data/src/index.js';

const engine=resolve(import.meta.dirname,'..');
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const rootTemp=()=>mkdtemp(join(tmpdir(),'bls-backend-audit-'));
const request=(base,path,method='GET',body,headers={})=>fetch(base+'/__studio/api/'+path,{method,redirect:'manual',headers:{...headers,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
const baseOf=studio=>'http://127.0.0.1:'+studio.server.address().port;
async function fixture(run,{lan=false,online=true}={}){
 const root=await rootTemp(),auth=join(root,'.private-auth');let studio;
 try{await seedProject(engine,root);studio=await startServer({root,authDirectory:auth,port:0,host:lan?'0.0.0.0':'127.0.0.1',allowLanApi:lan,offline:!online,warmAssets:false});await run({root,auth,studio,base:baseOf(studio)});}
 finally{studio?.close();await rm(root,{recursive:true,force:true});}
}

test('private auth storage merges settings, repairs file modes, rejects symlinks and preserves external files',async()=>{
 const root=await rootTemp(),dir=join(root,'auth'),outside=join(root,'outside.json');
 try{
  await saveBloggerConfig(dir,{clientId:'custom',clientSecret:'test-secret',apiKey:'key1'});
  await saveBloggerConfig(dir,{apiKey:'key2'});
  assert.deepEqual((await loadBloggerAuth(dir)).config,{clientId:'custom',clientSecret:'test-secret',apiKey:'key2'});
  await chmod(join(dir,'config.json'),0o644);
  await loadBloggerAuth(dir);
  if(process.platform!=='win32')assert.equal((await stat(join(dir,'config.json'))).mode&0o777,0o600);
  await saveBloggerConfig(dir,{clientId:'different'});
  assert.deepEqual((await loadBloggerAuth(dir)).config,{clientId:'different',clientSecret:'',apiKey:'key2'});
  await saveBloggerTokens(dir,{access_token:'good',expires_in:3600,scope:BLOGGER_SCOPE});
  await assert.rejects(saveBloggerTokens(dir,{access_token:'bad',scope:'openid'}),/did not grant Blogger/);
  assert.equal((await loadBloggerAuth(dir)).tokens.access_token,'good');
  await clearBloggerTokens(dir);
  const original='{"private":"outside"}';await writeFile(outside,original);
  await symlink(outside,join(dir,'tokens.json'));
  await assert.rejects(loadBloggerAuth(dir),/unsafe or not private/);
  await assert.rejects(saveBloggerTokens(dir,{access_token:'must-not-overwrite'}),/unsafe or not private/);
  assert.equal(await readFile(outside,'utf8'),original);
  await clearBloggerTokens(dir);
  assert.equal(await readFile(outside,'utf8'),original);
  await symlink(dir,join(root,'auth-link'));
  await assert.rejects(loadBloggerAuth(join(root,'auth-link')),/unsafe or not private/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('OAuth refresh serialized across Studio sessions and logout invalidates earlier PKCE callback',()=>fixture(async({root,auth,base})=>{
 const nativeFetch=globalThis.fetch;let second,refreshes=0,exchanges=0,revokes=0,refreshStarted,releaseRefresh;
 const started=new Promise(resolve=>refreshStarted=resolve),hold=new Promise(resolve=>releaseRefresh=resolve);
 try{
  await saveBloggerTokens(auth,{access_token:'expired',refresh_token:'refresh1',expires_in:0});
  const other=await rootTemp();await seedProject(engine,other);
  try{
   second=await startServer({root:other,authDirectory:auth,port:0,offline:false,warmAssets:false});
   const otherBase=baseOf(second),seen=[];
   globalThis.fetch=async(raw,init)=>{
    const url=new URL(raw);
    if(url.hostname==='127.0.0.1')return nativeFetch(raw,init);
    assert.ok(['oauth2.googleapis.com','www.googleapis.com'].includes(url.hostname));
    if(url.pathname==='/token'){
      const form=new URLSearchParams(init.body);assert.equal(init.redirect,'error');
      if(form.get('grant_type')==='refresh_token'){
        refreshes++;refreshStarted();await hold;
        assert.equal(form.get('refresh_token'),'refresh1');
        return json({access_token:'refreshed',expires_in:3600});
      }
      exchanges++;assert.equal(form.get('grant_type'),'authorization_code');assert.ok(form.get('code_verifier'));seen.push(form.get('code_verifier'));
      return json({access_token:'signed-in',refresh_token:'refresh2',expires_in:3600,scope:BLOGGER_SCOPE});
    }
    if(url.pathname==='/revoke'){revokes++;assert.equal(url.searchParams.has('token'),false);assert.match(init.body,/token=refresh[12]/);return json({});}
    assert.equal(init.headers.Authorization,exchanges?'Bearer signed-in':'Bearer refreshed');
    return json({items:[{id:'123',name:'Mock blog'}]});
   };
   const first=request(base,'blogger/blogs'),parallel=request(otherBase,'blogger/blogs');
   await started;await pause(20);assert.equal(refreshes,1);releaseRefresh();
   const responses=await Promise.all([first,parallel]);
   assert.deepEqual(responses.map(r=>r.status),[200,200]);assert.equal(refreshes,1);
   const begin=await (await request(base,'blogger/auth-url')).json(),startUrl=new URL(begin.url);
   // Server B logs out while server A has a pending browser sign-in.
   assert.equal((await request(otherBase,'blogger/logout','POST',{})).status,200);
   assert.equal((await loadBloggerAuth(auth)).tokens,null);
   const stale=await request(base,'blogger/callback?code=old&state='+startUrl.searchParams.get('state'),'GET',undefined,{'Sec-Fetch-Site':'cross-site'});
   assert.equal(stale.status,409);assert.equal(exchanges,0);assert.equal(revokes,1);
   const renew=new URL((await (await request(base,'blogger/auth-url')).json()).url);
   const codePath='blogger/callback?code=mock&state='+renew.searchParams.get('state');
   assert.equal((await request(base,codePath,'GET',undefined,{'Sec-Fetch-Site':'cross-site'})).status,302);
   assert.equal(exchanges,1);assert.equal(createHash('sha256').update(seen[0]).digest('base64url'),renew.searchParams.get('code_challenge'));
   assert.equal((await request(base,codePath)).status,400,'OAuth state consumed once');
   assert.equal((await loadBloggerAuth(auth)).tokens.access_token,'signed-in');
   assert.equal((await request(base,'blogger/config','POST',{apiKey:'newkey'})).status,200);
   assert.equal((await (await request(base,'blogger/status')).json()).connected,true);
   assert.equal((await request(base,'blogger/config','POST',{clientId:'changed-client'})).status,200);
   assert.equal((await loadBloggerAuth(auth)).tokens,null);
   assert.equal((await (await request(base,'blogger/status')).json()).connected,false);
  }finally{second?.close();await rm(other,{recursive:true,force:true});}
 }finally{globalThis.fetch=nativeFetch;releaseRefresh?.();}
}));

test('expired token without refresh and invalid_grant never remain falsely connected',()=>fixture(async({auth,base})=>{
 await saveBloggerTokens(auth,{access_token:'expired',expires_in:0});
 assert.equal((await (await request(base,'blogger/status')).json()).connected,false);
 assert.equal((await request(base,'blogger/blogs')).status,401);
 await saveBloggerTokens(auth,{access_token:'expired',refresh_token:'rejected',expires_in:0});
 const nativeFetch=globalThis.fetch;
 try{globalThis.fetch=async(raw,init)=>new URL(raw).hostname==='127.0.0.1'?nativeFetch(raw,init):json({error:'invalid_grant'},400);
  assert.equal((await request(base,'blogger/blogs')).status,401);
  assert.equal((await loadBloggerAuth(auth)).tokens,null);
 }finally{globalThis.fetch=nativeFetch;}
}));

test('authenticated import preserves previous local database on malformed, incomplete and cyclic API input',()=>fixture(async({root,auth,base})=>{
 await saveBloggerTokens(auth,{access_token:'mock-import',expires_in:3600});
 const file=join(root,'fixtures/data/blog.json'),before=await readFile(file),nativeFetch=globalThis.fetch;
 const themeFile=join(root,'fixtures/templates/example.xml'),initialTheme=await readFile(themeFile);
 let mode='failed-pages',googleCalls=0;
 const posts=[1,2,3,4].map(n=>({id:String(n),title:'Post '+n,content:'<p>Body</p>',url:'https://example.blogspot.com/p'+n+'.html',status:'LIVE'}));
 const pages=[5,6,7].map(n=>({id:String(n),title:'Page '+n,content:'<p>Page</p>',url:'https://example.blogspot.com/p/'+n+'.html',status:'LIVE'}));
 try{
  globalThis.fetch=async(raw,init)=>{
   const url=new URL(raw);if(url.hostname==='127.0.0.1')return nativeFetch(raw,init);
   assert.equal(url.hostname,'www.googleapis.com');assert.equal(init.method,'GET');googleCalls++;
   if(url.pathname.endsWith('/blogs/123'))return json({id:'123',name:'Mock blog',url:'https://example.blogspot.com'});
   if(url.pathname.endsWith('/posts'))return mode==='loop'?json({items:[],nextPageToken:'same'}):json({items:posts});
   if(url.pathname.endsWith('/pages'))return mode==='failed-pages'?json({error:{message:'permission denied'}},403):json({items:pages});
   if(url.pathname.endsWith('/comments'))return json({items:[{id:'8',post:{id:'1'},content:'Comment'}]});
   throw new Error('Unexpected Google route');
  };
  const bad=await nativeFetch(base+'/__studio/api/blogger/blogs/123/import',{method:'POST',headers:{'Content-Type':'application/json'},body:'{broken'});
  assert.equal(bad.status,400);assert.equal(googleCalls,0);
  const malformed=await request(base,'blogger/blogs/123/import/9/publish','POST',{images:false});assert.equal(malformed.status,404);assert.equal(googleCalls,0);
  const failed=await request(base,'blogger/blogs/123/import','POST',{images:false});
  assert.equal(failed.status,403);assert.match((await failed.json()).error,/current local content was not replaced/);
  assert.deepEqual(await readFile(file),before);
  mode='loop';const loop=await request(base,'blogger/blogs/123/import','POST',{images:false});assert.equal(loop.status,409);
  assert.deepEqual(await readFile(file),before);
  mode='complete';const ok=await request(base,'blogger/blogs/123/import','POST',{images:false});
  assert.equal(ok.status,200);const counts=await ok.json();assert.deepEqual([counts.posts,counts.pages,counts.comments],[4,3,1]);
  const db=JSON.parse(await readFile(file,'utf8'));assert.equal(db.blog.title,'Mock blog');assert.equal(db.posts.length,4);
  assert.deepEqual(await readFile(themeFile),initialTheme);
  // Import an explicitly authorized local XML once; refreshing Blogger content
  // must neither replace the active template nor require a second XML import.
  const customTheme=initialTheme.toString('utf8').replace('</body>','<!-- local XML retained across imports --></body>');
  const templateImport=await request(base,'template/import','POST',{xml:customTheme,allowPartial:true});
  assert.equal(templateImport.status,200,await templateImport.clone().text());
  const second=await request(base,'blogger/blogs/123/import','POST',{images:false});
  assert.equal(second.status,200);assert.equal(await readFile(themeFile,'utf8'),customTheme);
  const retained=JSON.parse(await readFile(file,'utf8'));assert.equal(retained.posts.length,4);
 }finally{globalThis.fetch=nativeFetch;}
}));

test('API import item limits and draft/scheduled/trashed state are conservative',async()=>{
 const mock=async raw=>{
  const url=new URL(raw);
  return url.pathname.endsWith('/blogs/123')?json({id:'123',name:'Mock'}):json({items:[{id:'1'}],nextPageToken:'more'});
 };
 await assert.rejects(importBlogViaApi({blogId:'123',accessToken:'mock',images:false,maxItems:1,fetchImpl:mock}),e=>e.status===413&&/not replaced/.test(e.message));
 const db=apiDataToDatabase({blog:{id:'123',name:'Mock'},posts:['LIVE','DRAFT','SCHEDULED','SOFT_TRASHED'].map((status,i)=>({id:String(i+1),title:status,content:'',status})),pages:[{id:'5',title:'DRAFT',status:'DRAFT'}]});
 assert.equal(db.posts[0].draft,undefined);assert.equal(db.posts[1].draft,true);assert.equal(db.posts[2].status,'scheduled');assert.equal(db.posts[3].isPrivate,true);assert.equal(db.pages[0].draft,true);
 const scope=createPageScope(db,'/');assert.equal(scope.posts.length,1);
});

test('malformed Google count responses cannot invent an exact zero; oversized JSON read is refused',async()=>{
 const stats=await getBlogCardStats({blogId:'123',blog:{posts:{totalItems:4},pages:{totalItems:3}},fetchImpl:async()=>json(null)});
 assert.deepEqual(stats,{posts:4,pages:3,comments:null,commentsExact:false});
 await assert.rejects(listBlogLabels({blogId:'123',accessToken:'mock',fetchImpl:async()=>json(null)}),/Invalid Blogger label response/);
 await assert.rejects(listPosts({blogId:'123',accessToken:'mock',fetchImpl:async()=>new Response('{}',{headers:{'Content-Length':String(33*1024*1024)}})}),e=>e.status===413&&/safety limit/.test(e.message));
});

test('private API rejects cross-site fetch metadata, LAN account access and browser top-level plugin execution',()=>fixture(async({base,studio})=>{
 assert.equal((await request(base,'data','GET',undefined,{'Sec-Fetch-Site':'cross-site'})).status,403);
 assert.equal((await request(base,'data','GET',undefined,{'Sec-Fetch-Site':'same-site'})).status,403);
 assert.equal((await request(base,'data','GET',undefined,{'Sec-Fetch-Site':'same-origin'})).status,200);
 const lanStatus=await new Promise((resolve,reject)=>http.get(base+'/__studio/api/blogger/status',{headers:{Host:'192.168.1.10:'+studio.server.address().port}},res=>{res.resume();resolve(res.statusCode);}).on('error',reject));
 assert.equal(lanStatus,403);
 const manifest={id:'audit-plugin',name:'Audit plugin',apiVersion:1,version:'1.0.0',ui:'ui.js',permissions:[]};
 const encode=data=>Buffer.from(data).toString('base64');
 const input={kind:'folder',files:[{path:'plugin.json',data:encode(JSON.stringify(manifest))},{path:'ui.js',data:encode('export function mount(root){root.textContent="ok";}')} ]};
 const installed=await request(base,'plugins/import','POST',input);assert.equal(installed.status,201);const p=(await installed.json()).plugin;
 assert.equal((await request(base,'plugins/'+p.id+'/state','PUT',{enabled:true,digest:p.digest,permissions:[]})).status,200);
 assert.equal((await request(base,'plugins/'+p.id+'/frame','GET',undefined,{'Sec-Fetch-Dest':'document'})).status,403);
 const iframe=await request(base,'plugins/'+p.id+'/frame','GET',undefined,{'Sec-Fetch-Site':'same-origin','Sec-Fetch-Dest':'iframe'});
 assert.equal(iframe.status,200);assert.match(iframe.headers.get('content-security-policy'),/frame-ancestors 'self'/);
 assert.match(await iframe.text(),/parent===window/);
 const dashboard=await fetch(base+'/__studio');assert.match(dashboard.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 const collision={kind:'folder',files:[...input.files,{path:'ui.js/other.js',data:encode('text')}]};
 assert.throws(()=>validatePluginPackage(collision),/paths collide/);
}, {lan:true}));

test('offline Studio works without private account storage and does not create fallback credentials',async()=>{
 const root=await rootTemp();let studio;
 try{
  await seedProject(engine,root);
  studio=await startServer({root,authDirectory:null,offline:true,port:0,warmAssets:false});
  const base=baseOf(studio),status=await (await request(base,'blogger/status')).json();
  assert.equal(status.offline,true);assert.equal(status.connected,false);assert.equal(status.storageAvailable,false);
  assert.equal((await request(base,'data')).status,200);
  assert.equal((await request(base,'blogger/config','POST',{apiKey:'never-stored'})).status,403);
  await assert.rejects(stat(join(root,'.bls-auth')),e=>e.code==='ENOENT');
 }finally{studio?.close();await rm(root,{recursive:true,force:true});}
});
