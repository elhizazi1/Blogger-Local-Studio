import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {startServer} from '../packages/dev-server/src/index.js';
import {seedProject} from './support.js';
const engine=resolve(import.meta.dirname,'..');

async function fixture(fn){
 const root=await mkdtemp(join(tmpdir(),'bls-appearance-recovery-'));let app;
 try{
  await seedProject(engine,root);const file=join(root,'fixtures/templates/example.xml');
  app=await startServer({root,engineRoot:engine,port:0,offline:true,warmAssets:false});
  const base='http://127.0.0.1:'+app.server.address().port+'/__studio/api/';
  const request=(path,method='GET',body)=>fetch(base+path,{method,...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  const api=async(...args)=>{const r=await request(...args);assert.ok(r.ok,await r.clone().text());return r.json();};
  const xml=()=>readFile(file,'utf8');
  const saveAppearance=async color=>{const theme=await api('theme');const variable=theme.variables.find(v=>v.type==='color');assert.ok(variable);return api('theme','PUT',{revision:theme.revision,changes:{[variable.name]:color}});};
  const restore=async state=>request('theme/restore','POST',{revision:state.revision,backupRevision:state.backupRevision});
  await fn({root,file,xml,api,request,saveAppearance,restore});
 }finally{await app?.close();await rm(root,{recursive:true,force:true});}
}
test('quick appearance restore refuses unseen or later XML edits and keeps exact pre-restore history',()=>fixture(async({xml,api,request,saveAppearance,restore})=>{
 const initial=await xml();assert.equal((await api('theme/recovery')).restoreStatus,'none');
 await saveAppearance('#123456');
 const after=await xml();assert.notEqual(after,initial);
 const state=await api('theme/recovery');assert.equal(state.restoreStatus,'ready');
 assert.equal((await restore({...state,backupRevision:'wrong'})).status,409);
 assert.equal((await request('theme/restore','POST',{})).status,409);
 const raw=after.replace('</body>','<!-- later edit --></body>');
 await api('template/raw','PUT',{revision:state.revision,xml:raw});
 assert.equal((await restore(state)).status,409);
 const stale=await api('theme/recovery');assert.equal(stale.restoreStatus,'stale');
 assert.equal((await restore(stale)).status,409);assert.equal(await xml(),raw);
 await api('template/restore','POST',{revision:stale.revision});assert.equal(await xml(),after);
 const exact=await api('theme/recovery');assert.equal(exact.restoreStatus,'ready');
 assert.equal((await restore(exact)).status,200);assert.equal(await xml(),initial);
 assert.equal((await api('theme/recovery')).restoreStatus,'restored');
 const history=(await api('history')).snapshots;
 const snap=history.find(x=>x.reason==='theme'&&x.hash!==history.at(-1).hash);assert.ok(snap);
 await api('history/restore','POST',{id:snap.id,revision:(await api('theme')).revision});assert.equal(await xml(),after);
}));
test('legacy full-file recovery requires bound explicit consent; damaged metadata disables restore',()=>fixture(async({root,xml,api,request,restore})=>{
 const original=await xml(),backup=original.replace('</body>','<!-- legacy backup --></body>');
 const backupPath=join(root,'fixtures/templates/example.before-customize.xml');
 await writeFile(backupPath,backup);
 let state=await api('theme/recovery');assert.equal(state.restoreStatus,'legacy');
 assert.equal((await restore(state)).status,409);assert.equal(await xml(),original);
 await writeFile(backupPath+'.json','{}');
 state=await api('theme/recovery');assert.equal(state.restoreStatus,'invalid');
 assert.equal((await request('theme/restore','POST',{revision:state.revision,backupRevision:state.backupRevision,allowLegacy:true})).status,409);
 assert.equal(await xml(),original);await rm(backupPath+'.json');
 const legacy=await api('theme/recovery');
 const result=await request('theme/restore','POST',{revision:legacy.revision,backupRevision:legacy.backupRevision,allowLegacy:true});
 assert.equal(result.status,200);assert.equal(await xml(),backup);
 const history=(await api('history')).snapshots;assert.ok(history.length);
 await api('history/restore','POST',{id:history[0].id,revision:(await api('theme')).revision});assert.equal(await xml(),original);
}));
test('appearance restore token is scoped even when two saved projects have identical XML',()=>fixture(async({api,xml,restore,saveAppearance})=>{
 await api('workspaces','POST',{id:'alpha'});
 await api('workspaces','POST',{id:'beta'});
 await api('workspaces/switch','POST',{id:'alpha'});
 await saveAppearance('#123456');
 const alpha=await api('theme/recovery'),alphaXml=await xml();
 await api('workspaces/switch','POST',{id:'beta'});
 await saveAppearance('#123456');
 const beta=await api('theme/recovery');
 assert.equal(await xml(),alphaXml);
 assert.equal(alpha.revision,beta.revision);
 assert.notEqual(alpha.backupRevision,beta.backupRevision);
 assert.equal((await restore(alpha)).status,409);assert.equal(await xml(),alphaXml);
 assert.equal((await restore(beta)).status,200);
}));
test('restore fails closed if an exact history snapshot cannot be made',()=>fixture(async({root,api,xml,request})=>{
 const original=await xml(),backup=original.replace('</body>','<!-- legacy backup --></body>');
 await writeFile(join(root,'fixtures/templates/example.before-customize.xml'),backup);
 await writeFile(join(root,'.bls-history'),'not a directory');
 const state=await api('theme/recovery');
 const blocked=await request('theme/restore','POST',{revision:state.revision,backupRevision:state.backupRevision,allowLegacy:true});
 assert.equal(blocked.status,409);assert.equal((await blocked.json()).error,'Current template could not be backed up');
 assert.equal(await xml(),original);
}));
