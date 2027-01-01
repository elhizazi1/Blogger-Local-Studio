import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,readFile,writeFile,rm,symlink,lstat,readdir } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { tmpdir as osTmpdir } from 'node:os';
import { realpathSync } from 'node:fs';
const tmpdir=()=>realpathSync(osTmpdir());
import { startServer } from '../packages/dev-server/src/index.js';
import { PACK_FORMAT,validateLanguagePack } from '../packages/dev-server/src/language-packs.js';
const engineRoot=resolve(import.meta.dirname,'..');
const source=JSON.parse(await readFile(join(engineRoot,'locales/_source.json'),'utf8')),english=JSON.parse(await readFile(join(engineRoot,'locales/en.json'),'utf8'));
const validPack=()=>({format:PACK_FORMAT,meta:{code:'zz',name:'Test locale',nativeName:'اختبار',dir:'rtl'},strings:{...english.strings}});
const call=(base,path,body,options={})=>fetch(base+'/__studio/api/language-packs'+path,{method:body===undefined?'GET':'POST',headers:body===undefined?options:{'content-type':'application/json',...options},body:body===undefined?undefined:JSON.stringify(body)});
async function fixture(run){
  const temp=await mkdtemp(join(tmpdir(),'bls-packs-')),home=join(temp,'home'),authDirectory=join(home,'auth'),roots=[join(temp,'p1'),join(temp,'p2')];
  await mkdir(home,{mode:0o700});await mkdir(authDirectory,{mode:0o700});await writeFile(join(authDirectory,'sentinel'),'untouched');
  for(const root of roots)await mkdir(root);
  const servers=[];
  async function start(index=0,auth=authDirectory){
    const studio=await startServer({root:roots[index],engineRoot,authDirectory:auth,port:0,offline:true,warmAssets:false});
    servers.push(studio);return {studio,base:'http://127.0.0.1:'+studio.server.address().port};
  }
  try{await run({temp,home,authDirectory,roots,start});}
  finally{for(const s of servers)s.close();await rm(temp,{recursive:true,force:true});}
}
test('complete template has every current key and English reference; exact placeholders and duplicates required',async()=>{
  await fixture(async({start})=>{
    const {base}=await start(),template=await call(base,'/template').then(r=>r.json());
    assert.equal(template.format,PACK_FORMAT);
    assert.deepEqual(Object.keys(template.strings),Object.keys(source.strings));
    assert.ok(Object.values(template.strings).every(v=>v===''));
    assert.deepEqual(template.reference.strings,english.strings);
  });
  const bad=validPack(),first=Object.keys(source.strings)[0],dynamic=Object.keys(english.strings).find(k=>english.strings[k].includes('{0}'));
  delete bad.strings[first];bad.strings[dynamic]='No placeholder';bad.strings.extra='bad';
  const report=validateLanguagePack(bad,{source,english});
  assert.equal(report.ok,false);assert.ok(report.missing.includes(first));assert.ok(report.invalid.includes(dynamic));assert.deepEqual(report.unknown,['extra']);
  assert.deepEqual(validateLanguagePack(validPack(),{source,english}).unchanged,Object.keys(source.strings));
  for(const code of ['../x','ar','EN','zz/../../x','zz-ZZ']){
    const pack=validPack();pack.meta.code=code;assert.equal(validateLanguagePack(pack,{source,english,reserved:['ar','en']}).ok,false);
  }
});
test('inspect, explicit install, immediate catalog locale, persistence across project and restart, remove',()=>fixture(async({start,home,authDirectory})=>{
  const pack=validPack(),{base,studio}=await start(),inspect=await call(base,'/inspect',{pack}).then(r=>r.json());
  assert.equal(inspect.ok,true);assert.equal(inspect.valid,inspect.total);assert.equal(inspect.unchanged.length,inspect.total);
  assert.equal((await call(base,'/install',{pack})).status,400);
  assert.equal((await call(base,'/install',{pack,confirmed:true})).status,200);
  assert.deepEqual(await call(base,'/export?code=zz').then(r=>r.json()),pack);
  assert.equal((await call(base,'/export?code=en')).status,404);
  assert.equal((await call(base,'/export?code=zz',undefined,{origin:'null'})).status,403);
  const file=join(home,'locales','zz.json');assert.ok((await lstat(file)).isFile());if(process.platform!=='win32')assert.equal((await lstat(file)).mode&0o777,0o600);
  assert.equal(await readFile(join(authDirectory,'sentinel'),'utf8'),'untouched');
  assert.equal((await call(base,'/install',{pack,confirmed:true})).status,422);
  const list=await fetch(base+'/__studio/api/locales').then(r=>r.json());assert.ok(list.languages.some(l=>l.code==='zz'));
  const installed=await fetch(base+'/__studio/locales/zz.json').then(r=>r.json());assert.equal(installed.meta.code,'zz');
  const other=await start(1);assert.ok((await fetch(other.base+'/__studio/api/locales').then(r=>r.json())).languages.some(l=>l.code==='zz'));
  studio.close();const restarted=await start();assert.equal((await call(restarted.base,'').then(r=>r.json())).packs[0].code,'zz');
  assert.equal((await call(restarted.base,'/remove',{code:'zz'})).status,400);
  assert.equal((await call(restarted.base,'/remove',{code:'en',confirmed:true})).status,403);
  assert.equal((await call(restarted.base,'/remove',{code:'zz',confirmed:true})).status,200);
  assert.equal((await fetch(other.base+'/__studio/locales/zz.json')).status,404);
}));
test('foreign/opaque origins and malformed or incomplete packs cannot mutate storage',()=>fixture(async({start,home})=>{
  const {base}=await start(),pack=validPack();
  for(const headers of [{origin:'null'},{origin:'https://example.invalid'},{'sec-fetch-site':'cross-site'}])assert.equal((await call(base,'/install',{pack,confirmed:true},headers)).status,403);
  const incomplete=validPack();incomplete.strings[Object.keys(source.strings)[0]]='';
  assert.equal((await call(base,'/install',{pack:incomplete,confirmed:true})).status,422);
  const executable=validPack();executable.script='alert(1)';assert.equal((await call(base,'/install',{pack:executable,confirmed:true})).status,422);
  assert.deepEqual(await readdir(join(home,'locales')),[]);
}));
test('unsafe private storage falls back to project storage; unsafe paths or symlink entries are never written/read/removed',()=>fixture(async({start,temp,home,roots})=>{
  const victim=join(temp,'victim');await mkdir(victim);await writeFile(join(victim,'old'),'untouched');
  await symlink(victim,join(home,'locales'),'dir');const {base}=await start();
  assert.equal((await call(base,'').then(r=>r.json())).scope,'project');
  const local=join(roots[0],'.bls-locales');await symlink(join(victim,'old'),join(local,'zz.json'));
  const pack=validPack();assert.equal((await call(base,'/install',{pack,confirmed:true})).status,422);
  assert.equal((await fetch(base+'/__studio/locales/zz.json')).status,404);
  assert.equal((await call(base,'/remove',{code:'zz',confirmed:true})).status,404);
  assert.equal(await readFile(join(victim,'old'),'utf8'),'untouched');
  await symlink(victim,join(roots[1],'.bls-locales'),'dir');const other=await start(1,null);
  assert.equal((await call(other.base,'').then(r=>r.json())).scope,'unavailable');
  assert.equal((await call(other.base,'/install',{pack,confirmed:true})).status,400);
  assert.deepEqual(await readdir(victim),['old']);
}));
test('installed outdated pack is listed for removal but hidden from language selector',()=>fixture(async({start,home})=>{
  const {base}=await start(),pack=validPack();await call(base,'/install',{pack,confirmed:true});
  delete pack.strings[Object.keys(source.strings)[0]];await writeFile(join(home,'locales','zz.json'),JSON.stringify(pack));
  assert.equal((await call(base,'').then(r=>r.json())).packs[0].complete,false);
  assert.ok(!(await fetch(base+'/__studio/api/locales').then(r=>r.json())).languages.some(l=>l.code==='zz'));
  assert.equal((await fetch(base+'/__studio/locales/zz.json')).status,404);
  assert.equal((await call(base,'/remove',{code:'zz',confirmed:true})).status,200);
}));
