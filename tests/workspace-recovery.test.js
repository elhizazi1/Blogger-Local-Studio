import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,symlink,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {startServer} from '../packages/dev-server/src/index.js';
import {seedProject} from './support.js';

const engine=resolve(import.meta.dirname,'..');
const marker=(xml,key)=>xml.replace('</body>','<!-- '+key+' --></body>');

test('saved workspace restores, histories and content backups belong only to their own project across restart',async()=>{
 const project=await mkdtemp(join(tmpdir(),'bls-workspace-recovery-')),root=join(project,'.bls');
 let studio;
 try{
  await mkdir(root);await seedProject(engine,root);
  const activeFile=join(root,'fixtures/templates/example.xml');
  const initial=await readFile(activeFile,'utf8');
  let base;
  const start=async()=>{studio=await startServer({root,engineRoot:engine,projectDirectory:project,authDirectory:null,port:0,offline:true,warmAssets:false});base='http://127.0.0.1:'+studio.server.address().port+'/__studio/api/';};
  await start();
  const call=(path,method='GET',body)=>fetch(base+path,{method,...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  const api=async(path,method='GET',body)=>{const r=await call(path,method,body);assert.ok(r.ok,await r.clone().text());return r.json();};
  const getXml=async()=> (await api('template')).xml;
  const raw=async xml=>api('template/raw','PUT',{xml,revision:(await api('template')).revision});
  const switchTo=async id=>api('workspaces/switch','POST',{id});
  const blog=async title=>api('blog','PUT',{title,description:'Workspace test',url:'https://example.test',language:'en'});
  const setLayoutTitle=async title=>{
   const l=await api('layout');const sections=l.sections.map(s=>({id:s.id,widgets:s.widgets.map(w=>({id:w.id,title:w.title,visible:w.visible}))}));
   sections.find(s=>s.widgets.length).widgets[0].title=title;
   const result=await api('layout','PUT',{revision:l.revision,sections});assert.equal(result.changed,true);
  };
  const customize=async color=>{
   const t=await api('theme'),variable=t.variables.find(v=>v.type==='color');
   assert.ok(variable);await api('theme','PUT',{revision:t.revision,changes:{[variable.name]:color}});
  };
  const importPosts=async id=>{
   const filename='posts-'+id+'.json';
   await writeFile(join(project,filename),JSON.stringify([{id,title:id,url:'/posts/'+id,body:'<p>'+id+'</p>',labels:[],published:'2026-12-31'}]));
   const list=await api('project-files'),f=list.files.find(x=>x.path===filename);assert.ok(f);
   assert.equal((await api('project-files/import','POST',{path:f.path,stamp:f.stamp,mode:'merge'})).added,1);
  };
  // Original unsaved workspaces keep the pre-existing recovery file paths.
  await raw(marker(initial,'initial-alpha'));
  assert.equal(await readFile(join(root,'fixtures/templates/example.before-import.xml'),'utf8'),initial);
  assert.equal((await api('template/presets')).canRestore,true);
  await blog('Alpha');await api('workspaces','POST',{id:'alpha'});
  const alphaInitial=await getXml();
  await raw(marker(initial,'initial-beta'));
  await blog('Beta');await api('workspaces','POST',{id:'beta'});
  const betaInitial=await getXml();
  const legacyBackup=await readFile(join(root,'fixtures/templates/example.before-import.xml'),'utf8');
  await switchTo('alpha');
  assert.equal(await getXml(),alphaInitial);
  // Legacy shared backup may have originated from another saved workspace;
  // never auto-import it into alpha's separate recovery namespace.
  assert.equal((await api('template/presets')).canRestore,false);
  await setLayoutTitle('ALPHA_LAYOUT');const alphaLayout=await getXml();
  await customize('#123456');const alphaCustom=await getXml();
  await raw(marker(alphaCustom,'ALPHA_RAW'));
  await importPosts('alpha-post');
  const aBackup=(await api('project-files')).contentBackups[0];
  assert.ok(aBackup);const aHistory=(await api('history')).snapshots;
  assert.ok(aHistory.length>=3);
  assert.equal((await api('layout')).canRestore,true);assert.equal((await api('theme')).canRestore,true);
  const staleTheme=await api('theme/recovery');assert.equal(staleTheme.restoreStatus,'stale');
  const alphaRaw=await getXml();
  assert.equal((await call('theme/restore','POST',{revision:staleTheme.revision,backupRevision:staleTheme.backupRevision})).status,409);
  assert.equal(await getXml(),alphaRaw);
  await switchTo('beta');
  assert.equal(await getXml(),betaInitial);
  assert.equal((await api('layout')).canRestore,false);assert.equal((await api('theme')).canRestore,false);
  assert.equal((await api('template/presets')).canRestore,false);
  assert.deepEqual((await api('history')).snapshots,[]);
  assert.deepEqual((await api('project-files')).contentBackups,[]);
  for(const path of ['layout/restore','theme/restore','template/restore'])assert.equal((await call(path,'POST',{})).status,404,path);
  assert.equal((await call('history/restore','POST',{id:aHistory[0].id})).status,404);
  assert.equal((await call('template/diff?id='+aHistory[0].id)).status,404);
  assert.equal((await call('project-files/restore-content','POST',{id:aBackup.id,stamp:aBackup.stamp})).status,409);
  assert.equal(await getXml(),betaInitial);
  assert.equal((await api('data')).blog.title,'Beta');
  await setLayoutTitle('BETA_LAYOUT');const betaLayout=await getXml();
  await customize('#654321');const betaCustom=await getXml();
  await raw(marker(betaCustom,'BETA_RAW'));const betaLast=await getXml();
  await importPosts('beta-post');
  const bBackup=(await api('project-files')).contentBackups[0],bHistory=(await api('history')).snapshots;
  assert.ok(bBackup);assert.ok(bHistory.length>=3);
  await switchTo('alpha');await studio.close();await start();
  assert.deepEqual((await api('history')).snapshots,aHistory);
  assert.deepEqual((await api('project-files')).contentBackups,[aBackup]);
  const alphaLast=await getXml();
  for(const path of ['layout/restore','theme/restore']){
   assert.equal((await call(path,'POST',{revision:'stale'})).status,409);
   assert.equal((await call(path,'POST',{revision:123})).status,400);
  }
  assert.equal(await getXml(),alphaLast);
  assert.equal((await call('history/restore','POST',{id:bHistory[0].id})).status,404);
  assert.equal((await call('project-files/restore-content','POST',{id:bBackup.id,stamp:bBackup.stamp})).status,409);
  await api('template/restore','POST',{});assert.equal(await getXml(),alphaCustom);
  const alphaTheme=await api('theme/recovery');assert.equal(alphaTheme.restoreStatus,'ready');
  await api('theme/restore','POST',{revision:alphaTheme.revision,backupRevision:alphaTheme.backupRevision});assert.equal(await getXml(),alphaLayout);
  await api('layout/restore','POST',{});assert.equal(await getXml(),alphaInitial);
  await api('project-files/restore-content','POST',{id:aBackup.id,stamp:aBackup.stamp});
  assert.equal((await api('data')).blog.title,'Alpha');
  assert.ok(!(await api('data')).posts.some(p=>p.id==='alpha-post'));
  await switchTo('beta');assert.equal(await getXml(),betaLast);
  assert.deepEqual((await api('history')).snapshots,bHistory);
  assert.equal((await api('data')).blog.title,'Beta');
  assert.ok((await api('data')).posts.some(p=>p.id==='beta-post'));
  await api('template/restore','POST',{});assert.equal(await getXml(),betaCustom);
  const betaTheme=await api('theme/recovery');assert.equal(betaTheme.restoreStatus,'ready');
  await api('theme/restore','POST',{revision:betaTheme.revision,backupRevision:betaTheme.backupRevision});assert.equal(await getXml(),betaLayout);
  await api('layout/restore','POST',{});assert.equal(await getXml(),betaInitial);
  // Deleting the saved project detaches its files, not another project's
  // backups and not the old original unsaved project's legacy history.
  await api('workspaces/beta','DELETE');
  assert.equal(await getXml(),betaInitial);
  assert.equal((await api('template/presets')).canRestore,false);
  assert.deepEqual((await api('history')).snapshots,[]);
  assert.deepEqual((await api('project-files')).contentBackups,[]);
  assert.equal(await readFile(join(root,'fixtures/templates/example.before-import.xml'),'utf8'),legacyBackup);
 }finally{await studio?.close();await rm(project,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});


test('linked recovery files and directories are never read or overwritten',async()=>{
 const root=await mkdtemp(join(tmpdir(),'bls-workspace-links-'));let studio;
 try{
  await seedProject(engine,root);studio=await startServer({root,engineRoot:engine,authDirectory:null,port:0,offline:true,warmAssets:false});
  const base='http://127.0.0.1:'+studio.server.address().port+'/__studio/api/';
  const call=(path,method='GET',body)=>fetch(base+path,{method,...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  const api=async(path,method='GET',body)=>{const r=await call(path,method,body);assert.ok(r.ok,await r.clone().text());return r.json();};
  await api('workspaces','POST',{id:'linked'});await api('workspaces/switch','POST',{id:'linked'});
  const recovery=join(root,'.bls-workspaces/linked/.recovery');
  const outside=join(root,'outside.xml'),original=await readFile(join(root,'fixtures/templates/example.xml'),'utf8');
  await writeFile(outside,marker(original,'UNRELATED_FILE'));
  const initial=await api('layout');assert.equal(initial.canRestore,false);
  await symlink(outside,join(recovery,'example.before-layout.xml'));
  const id='1234567890123-edit-aaaaaaaaaa';
  await symlink(outside,join(recovery,id+'.xml'));
  assert.equal((await api('layout')).canRestore,false);
  assert.equal((await call('layout/restore','POST',{})).status,409);
  assert.deepEqual((await api('history')).snapshots,[]);
  assert.equal((await call('template/diff?id='+id)).status,404);
  const sections=initial.sections.map(s=>({id:s.id,widgets:s.widgets.map(w=>({id:w.id,title:w.title,visible:w.visible}))}));
  sections.find(s=>s.widgets.length).widgets[0].title='Local edit';
  assert.equal((await api('layout','PUT',{revision:initial.revision,sections})).changed,true);
  assert.equal(await readFile(outside,'utf8'),marker(original,'UNRELATED_FILE'));
  assert.equal(await readFile(join(recovery,'example.before-layout.xml'),'utf8'),original);
  await rm(recovery,{recursive:true});
  const otherDir=join(root,'unrelated-dir');await mkdir(otherDir);
  await symlink(otherDir,recovery);
  assert.equal((await call('layout')).status,400);
  assert.equal((await call('history')).status,400);
 }finally{await studio?.close();await rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});


test('content import refuses to replace local data when the previous content cannot be recovered',async()=>{
 const project=await mkdtemp(join(tmpdir(),'bls-unrecoverable-content-')),root=join(project,'.bls');let studio;
 try{
  await mkdir(root);await seedProject(engine,root);
  studio=await startServer({root,engineRoot:engine,projectDirectory:project,authDirectory:null,port:0,offline:true,warmAssets:false});
  const base='http://127.0.0.1:'+studio.server.address().port+'/__studio/api/';
  const call=(path,method='GET',body)=>fetch(base+path,{method,...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  const file=join(root,'fixtures/data/blog.json'),valid=JSON.parse(await readFile(file,'utf8'));
  await writeFile(join(project,'blog-new.json'),JSON.stringify({...valid,blog:{...valid.blog,title:'New blog'}}));
  const before=JSON.stringify({...valid,posts:[...valid.posts,valid.posts[0]]});
  await writeFile(file,before);
  const list=await (await call('project-files')).json(),item=list.files.find(f=>f.path==='blog-new.json');
  const r=await call('project-files/import','POST',{path:item.path,stamp:item.stamp,mode:'replace'});
  assert.equal(r.status,409,await r.clone().text());
  assert.match((await r.json()).error,/content was not replaced/);
  assert.equal(await readFile(file,'utf8'),before);
  assert.deepEqual((await (await call('project-files')).json()).contentBackups,[]);
 }finally{await studio?.close();await rm(project,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});
