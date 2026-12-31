import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,cp,symlink,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {startServer} from '../packages/dev-server/src/index.js';
import {createZip} from '../packages/dev-server/src/plugin-archive.js';
const engine=resolve('.');
const theme=await readFile(join(engine,'fixtures/defaults/theme.xml'),'utf8');
const sample=await readFile(join(engine,'examples/plugins/studio-theme-stats.zip'));
const addMarker=(xml,text)=>xml.replace('</body>','<p>'+text+'</p></body>');
async function build(folder,label){
 await mkdir(folder,{recursive:true});
 const root=join(folder,'.bls'),active=join(folder,'theme.xml');
 await mkdir(root);await writeFile(active,addMarker(theme,label));
 const server=await startServer({projectDirectory:folder,root,engineRoot:engine,templateFile:active,libraryPath:'.bls/plugin-library/',authDirectory:join(root,'.test-auth'),offline:true,warmAssets:false,port:0});
 const base='http://127.0.0.1:'+server.server.address().port;
 const call=(path,method='GET',body,headers)=>fetch(base+'/__studio/api/'+path,{method,headers:{...headers,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 const list=async()=>(await (await call('project-files')).json());
 const from=async(name,mode)=>{const state=await list(),f=state.files.find(x=>x.path===name);assert.ok(f,name);return call('project-files/import','POST',{path:f.path,stamp:f.stamp,revision:state.themeRevision,mode});};
 const exp=async kind=>{const result=await call('project-files/export','POST',{kind});assert.equal(result.status,201,await result.clone().text());return result.json();};
 return {folder,root,active,server,base,call,list,from,exp};
}
const data=async s=>(await (await s.call('data')).json());

test('CLI project file imports and exports round-trip XML, posts, pages, images and content backups in isolated folders',{timeout:20000},async()=>{
 const tmp=await mkdtemp(join(tmpdir(),'bls-project-io-'));let a,b;
 try{
  a=await build(join(tmp,'project A'),'ACTIVE_A');b=await build(join(tmp,'project B'),'ACTIVE_B');
  const initial=await readFile(a.active,'utf8'),alt=addMarker(theme,'IMPORTED_XML');
  await mkdir(join(a.folder,'imports'));await writeFile(join(a.folder,'imports','قالب جديد.xml'),alt);
  await writeFile(join(a.folder,'package.json'),'{"private":true}');await writeFile(join(a.folder,'.env'),'private data');
  await symlink(b.active,join(a.folder,'outside.xml'));
  const state=await a.list();
  assert.equal(state.enabled,true);assert.equal(state.theme,'theme.xml');assert.equal(state.projectName,'project A');
  assert.ok(state.files.some(f=>f.path==='theme.xml'&&f.active));
  assert.ok(state.files.some(f=>f.path==='imports/قالب جديد.xml'&&f.kind==='theme'));
  assert.ok(!state.files.some(f=>['.env','package.json','outside.xml'].includes(f.path)));
  assert.equal((await a.call('project-files','GET',undefined,{Origin:'null'})).status,403);
  assert.ok(!(await a.call('project-files/import','POST',{path:'../project B/theme.xml',stamp:'fake',mode:'theme'})).ok);
  const item=state.files.find(f=>f.path==='imports/قالب جديد.xml');
  await writeFile(join(a.folder,'imports','قالب جديد.xml'),alt+'\n');
  assert.equal((await a.call('project-files/import','POST',{path:item.path,stamp:item.stamp,revision:state.themeRevision,mode:'theme'})).status,409);
  await writeFile(join(a.folder,'imports','قالب جديد.xml'),alt);
  const imported=await a.from(item.path,'theme');assert.ok(imported.ok,await imported.clone().text());
  assert.equal(await readFile(a.active,'utf8'),alt);assert.equal(await readFile(join(a.folder,'imports','قالب جديد.xml'),'utf8'),alt);
  assert.equal(await readFile(join(a.root,'fixtures/templates/example.before-import.xml'),'utf8'),initial);
  assert.match(await (await fetch(a.base+'/?__bls_preview=1')).text(),/IMPORTED_XML/);
  assert.match(await readFile(b.active,'utf8'),/ACTIVE_B/);
  const [one,two]=await Promise.all([a.exp('theme'),a.exp('theme')]);assert.notEqual(one.path,two.path);
  for(const exportResult of [one,two])assert.equal(await readFile(join(a.folder,exportResult.path),'utf8'),alt);
  // A local image accompanies exported content, and import preserves actual bytes.
  const newAsset='12345678901234567890.svg',assetBytes=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="teal"/></svg>');
  await writeFile(join(a.root,'fixtures/data/assets',newAsset),assetBytes);
  const post={id:'custom-post',title:'Article from local file',url:'/posts/custom',body:'<p>Local article</p><img src="/__studio/assets/'+newAsset+'">',labels:['Termux'],published:'2026-12-31'};
  const page={id:'custom-page',title:'Page from local file',url:'/p/custom.html',body:'<p>Local page</p>'};
  await writeFile(join(a.folder,'posts.json'),JSON.stringify([post]));
  await writeFile(join(a.folder,'pages.json'),JSON.stringify({pages:[page]}));
  assert.equal((await (await a.from('posts.json','merge')).json()).added,1);
  assert.equal((await (await a.from('pages.json','merge')).json()).added,1);
  assert.equal((await (await a.from('posts.json','merge')).json()).skipped,1);
  assert.ok((await data(a)).posts.find(p=>p.id===post.id));assert.ok(!(await data(b)).posts.find(p=>p.id===post.id));
  const posts=await a.exp('posts'),pages=await a.exp('pages'),blog=await a.exp('blog');
  assert.ok(posts.assets>0);assert.ok(blog.assets>0);
  assert.deepEqual(await readFile(join(a.folder,'exports/assets',newAsset)),assetBytes);
  const exportedPosts=JSON.parse(await readFile(join(a.folder,posts.path),'utf8'));
  assert.equal(exportedPosts.format,'bls-content');assert.deepEqual(exportedPosts.data.find(p=>p.id===post.id),post);
  await cp(join(a.folder,'exports'),join(b.folder,'imports'),{recursive:true});
  const pImport=await b.from('imports/'+posts.path.split('/').at(-1),'merge');
  assert.equal(pImport.status,200,await pImport.clone().text());assert.equal((await pImport.json()).added,1);
  assert.deepEqual(await readFile(join(b.root,'fixtures/data/assets',newAsset)),assetBytes);
  const pgImport=await b.from('imports/'+pages.path.split('/').at(-1),'merge');assert.equal((await pgImport.json()).added,1);
  const beforeRestore=await data(b),blogFile='imports/'+blog.path.split('/').at(-1);
  assert.equal((await b.from(blogFile,'merge')).status,400);
  assert.equal((await b.from(blogFile,'replace')).status,200);
  assert.deepEqual(await data(b),await data(a));
  const backups=(await b.list()).contentBackups;
  assert.ok(backups.length>=3);const latest=backups[0];
  assert.equal((await b.call('project-files/restore-content','POST',{id:latest.id,stamp:'bad'})).status,409);
  const restore=await b.call('project-files/restore-content','POST',{id:latest.id,stamp:latest.stamp});assert.equal(restore.status,200,await restore.clone().text());
  assert.deepEqual(await data(b),beforeRestore);
  // Malformed content cannot mutate a local database.
  await writeFile(join(a.folder,'posts-bad.json'),'{"posts":[{"id":"x","title":"X","url":"//example.org","body":"bad"}]}');
  assert.equal((await a.from('posts-bad.json','merge')).status,400);
  assert.ok(!(await data(a)).posts.some(p=>p.id==='x'));
  await writeFile(join(a.folder,'blog-bad.json'),'{"__proto__":{},"blog":{"title":"X"},"posts":[]}');
  assert.equal((await a.from('blog-bad.json','replace')).status,400);
 }finally{a?.server.close();b?.server.close();await rm(tmp,{recursive:true,force:true});}
});

test('plugin ZIP and folder import from selected project, separate archive/install and filesystem export safety',{timeout:12000},async()=>{
 const tmp=await mkdtemp(join(tmpdir(),'bls-project-plugins-'));let s;
 try{
  s=await build(join(tmp,'blog'),'PROJECT');
  await writeFile(join(s.folder,'extension.zip'),sample);
  const first=await s.from('extension.zip','archive');assert.equal(first.status,201,await first.clone().text());
  let snapshot=await (await s.call('plugins/snapshot')).json();assert.equal(snapshot.plugins.length,5);assert.equal(snapshot.archives.length,1);
  const direct=await s.from('extension.zip','install');assert.equal(direct.status,201,await direct.clone().text());const plugin=(await direct.json()).plugin;assert.equal(plugin.enabled,false);
  assert.equal((await s.call('plugins/'+plugin.id+'/frame')).status,403);
  await mkdir(join(s.folder,'my plugin'));
  await writeFile(join(s.folder,'my plugin','plugin.json'),JSON.stringify({id:'folder-plugin',name:'Folder plugin',version:'1.0.0',apiVersion:1,ui:'ui.js',permissions:[]}));
  await writeFile(join(s.folder,'my plugin','ui.js'),'export function mount(root){root.textContent="Local";}');
  const folder=await s.from('my plugin','install');assert.equal(folder.status,201,await folder.clone().text());
  snapshot=await (await s.call('plugins/snapshot')).json();assert.equal(snapshot.archives.length,2);assert.equal(snapshot.plugins.length,7);assert.ok(snapshot.plugins.filter(p=>p.type==='local').every(p=>!p.enabled));
  await s.call('plugins/'+plugin.id,'DELETE');assert.equal((await (await s.call('plugins/snapshot')).json()).archives.length,2);
  assert.deepEqual(await readFile(join(s.folder,'extension.zip')),sample);
  const backup=await s.exp('plugin-library'),zip=await readFile(join(s.folder,backup.path));assert.ok(zip.includes(sample));
  assert.ok((await s.list()).files.find(f=>f.path===backup.path&&f.kind==='plugin-backup'));
  await writeFile(join(s.folder,'invalid.zip'),'not a zip');assert.equal((await s.from('invalid.zip','archive')).status,400);
  await rm(join(s.folder,'exports'),{recursive:true});await mkdir(join(tmp,'outside'));await symlink(join(tmp,'outside'),join(s.folder,'exports'));
  assert.equal((await s.call('project-files/export','POST',{kind:'theme'})).status,400);
  assert.deepEqual(await readdir(join(tmp,'outside')),[]);
 }finally{s?.server.close();await rm(tmp,{recursive:true,force:true});}
});
