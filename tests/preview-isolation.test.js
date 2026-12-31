import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {seedProject} from './support.js';
import {startServer} from '../packages/dev-server/src/index.js';
test('public previews enforce opaque sandbox; private APIs reject opaque origins even in optional LAN mode', async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bls-isolation-'));
 try {
  await seedProject(resolve(import.meta.dirname,'..'),dir);
  const {server,close}=await startServer({root:dir,port:0,host:'0.0.0.0',allowLanApi:true,offline:true,warmAssets:false});
  const base='http://127.0.0.1:'+server.address().port;
  try{
   const preview=await fetch(base+'/?__bls_preview=1');
   assert.match(preview.headers.get('content-security-policy'),/sandbox allow-scripts allow-forms allow-popups/);
   assert.doesNotMatch(preview.headers.get('content-security-policy'),/allow-same-origin/);
   const token=(await preview.text()).match(/__bls_read='\+"([a-f0-9-]{36})"/)?.[1];
   assert.ok(token,'read-only preview token');
   const publicCtx=await fetch(base+'/__studio/context?path=/&__bls_read='+token,{headers:{Origin:'null'}});
   assert.equal(publicCtx.status,200);assert.equal(publicCtx.headers.get('access-control-allow-origin'),'null');
   const unauthorized=await fetch(base+'/__studio/api/data',{headers:{Origin:'null'}});
   assert.equal(unauthorized.status,403);
   const unauthorizedWrite=await fetch(base+'/__studio/api/blog',{method:'PUT',headers:{Origin:'null','Content-Type':'application/json'},body:'{}'});
   assert.equal(unauthorizedWrite.status,403);
   assert.equal((await fetch(base+'/__studio/api/data')).status,200);
  }finally{close();}
 }finally{await rm(dir,{recursive:true,force:true});}
});
