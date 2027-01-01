import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,symlink,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {buildTheme} from '../packages/theme-builder/src/index.js';
import {localizeImages,importBlog} from '../packages/importer/src/index.js';
import {startServer} from '../packages/dev-server/src/index.js';
import {seedProject} from './support.js';

test('theme builder rejects includes resolved by symlinks outside the selected root and leaves existing output untouched',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bls-include-link-'));
 try {
  const root=join(dir,'theme');await mkdir(root);
  await writeFile(join(dir,'private.txt'),'PRIVATE_SENTINEL');
  await symlink(join(dir,'private.txt'),join(root,'partial.xml'));
  await writeFile(join(root,'entry.xml'),'<!-- @include partial.xml -->');
  await writeFile(join(root,'output.xml'),'EXISTING');
  await assert.rejects(buildTheme({entry:join(root,'entry.xml'),outFile:join(root,'output.xml')}),/escapes theme root|symbolic link/);
  assert.equal(await readFile(join(root,'output.xml'),'utf8'),'EXISTING');
 }finally{await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});

test('theme builder rejects an oversized expansion before replacing existing output',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bls-expand-'));
 try {
  await writeFile(join(dir,'partial.xml'),'x'.repeat(1024*1024));
  await writeFile(join(dir,'entry.xml'),'<!-- @include partial.xml -->'.repeat(6));
  await writeFile(join(dir,'output.xml'),'EXISTING');
  await assert.rejects(buildTheme({entry:join(dir,'entry.xml'),outFile:join(dir,'output.xml')}),/5 MiB|size limit/);
  assert.equal(await readFile(join(dir,'output.xml'),'utf8'),'EXISTING');
 }finally{await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});

const imageUrl='https://example.test/picture.png';
const db=()=>({posts:[{body:'<img src="'+imageUrl+'">',featuredImage:imageUrl}],pages:[]});
const imageResponse=bytes=>({ok:true,headers:new Headers({'content-type':'image/png'}),arrayBuffer:async()=>Buffer.from(bytes)});
const assetPath=(database,dir)=>join(dir,database.posts[0].featuredImage.split('/').at(-1));
test('re-importing a changed image at the same URL does not mutate backups or previous workspaces',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bls-img-history-'));
 try {
  const first=db(),second=db(),same=db();
  await localizeImages(first,{assetsDir:dir,fetchImpl:async()=>imageResponse('OLD_IMAGE_BYTES')});
  await localizeImages(second,{assetsDir:dir,fetchImpl:async()=>imageResponse('NEW_IMAGE_BYTES')});
  await localizeImages(same,{assetsDir:dir,fetchImpl:async()=>imageResponse('NEW_IMAGE_BYTES')});
  assert.notEqual(first.posts[0].featuredImage,second.posts[0].featuredImage);
  assert.equal(same.posts[0].featuredImage,second.posts[0].featuredImage);
  assert.equal(await readFile(assetPath(first,dir),'utf8'),'OLD_IMAGE_BYTES');
  assert.equal(await readFile(assetPath(second,dir),'utf8'),'NEW_IMAGE_BYTES');
  assert.equal((await readdir(dir)).length,2);
 }finally{await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});

function feedEntry(id){return {id:{$t:'tag:blogger.com,1999:blog-1.post-'+id},title:{$t:'Post '+id},content:{$t:'<p>Body</p>'},link:[{rel:'alternate',href:'https://demo.blogspot.com/posts/'+id}],published:{$t:'2026-01-01T10:00:00Z'}};}
const jsonResponse=feed=>({ok:true,json:async()=>({feed})});
test('public import rejects repeated pagination and preserves existing content when a subsequent fetch fails',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bls-feed-failure-'));
 try {
  const outFile=join(dir,'blog.json');await writeFile(outFile,'EXISTING\n');
  const repeated=async url=>{const kind=new URL(url).pathname;
   return kind.includes('/posts/')?jsonResponse({'openSearch$totalResults':{$t:'3'},entry:[feedEntry(1)]}):jsonResponse({'openSearch$totalResults':{$t:'0'}});
  };
  await assert.rejects(importBlog({blog:'demo.blogspot.com',outFile,fetchImpl:repeated,images:false}),/repeated|incomplete/i);
  assert.equal(await readFile(outFile,'utf8'),'EXISTING\n');
  const failure=async url=>{const kind=new URL(url).pathname;
    if(kind.includes('/pages/'))return {ok:false,status:503};
    return kind.includes('/posts/')?jsonResponse({'openSearch$totalResults':{$t:'1'},entry:[feedEntry(1)]}):jsonResponse({'openSearch$totalResults':{$t:'0'}});
  };
  await assert.rejects(importBlog({blog:'demo.blogspot.com',outFile,fetchImpl:failure,images:false}),/503/);
  assert.equal(await readFile(outFile,'utf8'),'EXISTING\n');
 }finally{await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});

test('concurrent workspace switching must not cross-contaminate saved content or XML',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bls-switch-race-'));let studio;
 try {
  await seedProject(resolve('.'),dir);studio=await startServer({root:dir,port:0,offline:true,warmAssets:false});
  const base='http://127.0.0.1:'+studio.server.address().port+'/__studio/api/';
  const api=async(path,method='GET',body)=>{const response=await fetch(base+path,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});assert.ok(response.ok,await response.clone().text());return response.json();};
  const current=await api('template');const theme=current.xml;
  const aTheme=theme.replace('</body>','<p>WORKSPACE_A</p></body>'),bTheme=theme.replace('</body>','<p>WORKSPACE_B</p></body>');
  await api('template/import','POST',{xml:aTheme,allowPartial:true});
  await api('blog','PUT',{title:'Alpha data',description:'A',url:'http://localhost:4173',language:'en'});
  await api('workspaces','POST',{id:'alpha',name:'Alpha'});
  await api('template/import','POST',{xml:bTheme,allowPartial:true});
  await api('blog','PUT',{title:'Beta data',description:'B',url:'http://localhost:4173',language:'en'});
  await api('workspaces','POST',{id:'beta',name:'Beta'});
  for(let i=0;i<4;i++){
   await Promise.all([api('workspaces/switch','POST',{id:'alpha'}),api('workspaces/switch','POST',{id:'beta'})]);
   assert.equal(await readFile(join(dir,'.bls-workspaces/alpha/theme.xml'),'utf8'),aTheme);
   assert.equal(await readFile(join(dir,'.bls-workspaces/beta/theme.xml'),'utf8'),bTheme);
   assert.equal(JSON.parse(await readFile(join(dir,'.bls-workspaces/alpha/blog.json'),'utf8')).blog.title,'Alpha data');
   assert.equal(JSON.parse(await readFile(join(dir,'.bls-workspaces/beta/blog.json'),'utf8')).blog.title,'Beta data');
  }
  await api('workspaces/switch','POST',{id:'alpha'});
  const external=aTheme.replace('WORKSPACE_A','EXTERNAL_EDITOR_A');
  await writeFile(join(dir,'fixtures/templates/example.xml'),external);
  await api('workspaces/switch','POST',{id:'beta'});
  await api('workspaces/switch','POST',{id:'alpha'});
  assert.equal((await api('template')).xml,external);
 }finally{await studio?.close();await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});

test('Blogger infix resizeImage uses the same local-only semantics as the function form',async()=>{
 const {evaluate}=await import('../packages/expression-engine/src/index.js');
 const scope={view:{featuredImage:'https://images.example/test.jpg'},size:1600};
 assert.equal(evaluate('data:view.featuredImage resizeImage data:size',scope),'https://images.example/test.jpg');
 assert.equal(evaluate('(data:view.featuredImage resizeImage 1600) == resizeImage(data:view.featuredImage, 1600)',scope),true);
 assert.equal(evaluate("data:missing resizeImage 1600",scope),'');
});

test('initial unavailable optional public feed is explicit; unavailable later page rejects import',async()=>{
 const base=async url=>{
  const kind=new URL(url).pathname;
  if(kind.includes('/posts/'))return jsonResponse({'openSearch$totalResults':{$t:'1'},entry:[feedEntry(1)]});
  if(kind.includes('/comments/'))return jsonResponse({'openSearch$totalResults':{$t:'0'}});
  return {ok:false,status:404};
 };
 const result=await importBlog({blog:'demo.blogspot.com',fetchImpl:base,images:false});
 assert.equal(result.database.posts.length,1);assert.equal(result.database.pages.length,0);
 assert.equal(result.warnings.length,1);assert.match(result.warnings[0],/pages.*404/);
 const late=async url=>{
  const u=new URL(url);
  if(u.pathname.includes('/pages/')&&u.searchParams.get('start-index')==='1')return jsonResponse({'openSearch$totalResults':{$t:'2'},entry:[{...feedEntry(5),link:[{rel:'alternate',href:'https://demo.blogspot.com/p/about.html'}]}]});
  return base(url);
 };
 await assert.rejects(importBlog({blog:'demo.blogspot.com',fetchImpl:late,images:false}),/404/);
});

test('legacy CLI keeps old credentials untouched, uses private HOME, and can start offline without available HOME',{timeout:15000},async()=>{
 const {spawn}=await import('node:child_process');const {once}=await import('node:events');
 const dir=await mkdtemp(join(tmpdir(),'bls-legacy-auth-')),root=join(dir,'project'),home=join(dir,'private-home');
 const running=[];
 const exe=resolve('packages/cli/src/index.js');
 const start=(thisHome,...flags)=>{
   const child=spawn(process.execPath,[exe,'start',...flags],{cwd:root,env:{...process.env,PORT:'0',HOME:thisHome,USERPROFILE:thisHome,BLS_OFFLINE:'1'},stdio:['ignore','pipe','pipe']});
   const closed=once(child,'close');let output='';
   const ready=new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>reject(new Error('Startup timeout '+output)),5000);
     const append=chunk=>{output+=String(chunk);const m=output.match(/Studio\s*:\s*(http:\/\/127\.0\.0\.1:\d+)\/__studio/);if(m){clearTimeout(timer);resolve({base:m[1],output});}};
     child.stdout.on('data',append);child.stderr.on('data',append);
     child.once('exit',code=>{clearTimeout(timer);reject(new Error('CLI exit '+code+': '+output));});
   });
   const processState={ready,stop:async()=>{if(child.exitCode===null)child.kill();await closed;}};
   running.push(processState);return processState;
 };
 try{
  await mkdir(root);await mkdir(home);await seedProject(resolve('.'),root);
  await mkdir(join(root,'.bls-auth'));const oldConfig=join(root,'.bls-auth/config.json');
  await writeFile(oldConfig,'{"clientId":"old-private-config"}',{mode:0o600});
  const state=start(home),{base,output}=await state.ready;
  assert.match(output,/Legacy \.bls-auth was left untouched/);
  const status=await fetch(base+'/__studio/api/blogger/status').then(r=>r.json());assert.equal(status.usingDefaultClientId,true);
  const config=await fetch(base+'/__studio/api/blogger/config',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({clientId:'new-private.apps.googleusercontent.com'})});assert.ok(config.ok,await config.clone().text());
  assert.equal(await readFile(oldConfig,'utf8'),'{"clientId":"old-private-config"}');
  assert.equal(JSON.parse(await readFile(join(home,'.bls-studio/auth/config.json'),'utf8')).clientId,'new-private.apps.googleusercontent.com');
  await state.stop();
  const missingHome=join(dir,'not-created'),offline=start(missingHome);
  const noHome=await offline.ready;
  assert.match(noHome.output,/Private account storage is unavailable/);
  assert.equal((await fetch(noHome.base+'/__studio')).status,200);
  const noHomeStatus=await fetch(noHome.base+'/__studio/api/blogger/status');assert.equal(noHomeStatus.status,200);
  assert.equal((await noHomeStatus.json()).connected,false);
  const rejected=await fetch(noHome.base+'/__studio/api/blogger/config',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({clientId:'not-saved'})});assert.equal(rejected.status,403);
  assert.equal(await readFile(oldConfig,'utf8'),'{"clientId":"old-private-config"}');
  const online=start(missingHome,'--online');
  await assert.rejects(online.ready,/writable private home/);
 }finally{await Promise.all(running.map(s=>s.stop().catch(()=>{})));await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});
