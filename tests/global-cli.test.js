import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,readdir,lstat,symlink} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {resolveProject,parseProjectFlags} from '../packages/cli/src/project.js';

const execute=promisify(execFile),engine=resolve('.');
const demo=await readFile(join(engine,'fixtures/defaults/theme.xml'),'utf8');
const marker=(xml,text)=>xml.replace('</body>','<p>'+text+'</p></body>');
const api=(base,path,method='GET',body)=>fetch(base+'/__studio/api/'+path,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
function start(executable,args,cwd,env){
  const child=spawn(executable,args,{cwd,env:{...env,PORT:'0',BLS_OFFLINE:'1'},stdio:['ignore','pipe','pipe']});
  const closed=once(child,'close');
  let output='';
  const ready=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{child.kill();reject(new Error(output||'CLI startup timeout'));},15000);
    const append=chunk=>{output+=String(chunk);const m=output.match(/Studio\s*:\s*(http:\/\/127\.0\.0\.1:\d+)\/__studio/);if(m){clearTimeout(timer);resolve(m[1]);}};
    child.stdout.on('data',append);child.stderr.on('data',append);
    child.once('error',error=>{clearTimeout(timer);reject(error);});
    child.once('exit',code=>{clearTimeout(timer);reject(new Error('CLI exit '+code+': '+output));});
  });
  return {child,ready,stop:async()=>{if(child.exitCode===null)child.kill();await closed;}};
}

test('project discovery rejects ambiguous, outside and symbolic paths without replacing a theme',async()=>{
 const root=await mkdtemp(join(tmpdir(),'bls-discover-'));try{
  await writeFile(join(root,'first.xml'),demo);await writeFile(join(root,'second.xml'),demo);
  await assert.rejects(resolveProject({engineRoot:engine,cwd:root}),/Multiple XML/);
  await assert.rejects(resolveProject({engineRoot:engine,cwd:root,theme:'../outside.xml'}),/inside/);
  await symlink(join(root,'first.xml'),join(root,'linked.xml'));
  await assert.rejects(resolveProject({engineRoot:engine,cwd:root,theme:'linked.xml'}),/symbolic link/);
  assert.equal(await readFile(join(root,'first.xml'),'utf8'),demo);
  assert.throws(()=>parseProjectFlags(['--theme','--online']),/Missing path/);
  assert.deepEqual(parseProjectFlags(['--theme=first.xml','--online']).options,{theme:'first.xml'});
 }finally{await rm(root,{recursive:true,force:true});}
});

test('installed bls starts isolated project folders with actual XML, no engine copies and no shared-storage OAuth files',{timeout:60000},async()=>{
 const root=await mkdtemp(join(tmpdir(),'bls-global-install-')),prefix=join(root,'prefix'),home=join(root,'home'),pack=join(root,'packed'),projectA=join(root,'Blog A'),projectB=join(root,'Blog B'),empty=join(root,'Empty');
 const env={...process.env,HOME:home,USERPROFILE:home,npm_config_cache:join(root,'npm-cache'),npm_config_update_notifier:'false',npm_config_audit:'false',npm_config_fund:'false',npm_config_offline:'true'};
 const running=[];let installedRoot;
 try{
  for(const d of [home,pack,projectA,projectB,empty])await mkdir(d,{recursive:true});
  const npmCli=process.env.npm_execpath;
  const npmRun=(args,opts)=>npmCli?execute(process.execPath,[npmCli,...args],opts):execute('npm',args,opts);
  const result=await npmRun(['pack','--json','--ignore-scripts','--pack-destination',pack],{cwd:engine,env,maxBuffer:2*1024*1024});
  const [pkg]=JSON.parse(result.stdout);
  assert.ok(pkg.files.some(f=>f.path==='packages/cli/src/index.js'));assert.ok(pkg.files.some(f=>f.path==='fixtures/gallery/white.xml'));
  assert.ok(!pkg.files.some(f=>f.path.startsWith('.bls')||f.path.startsWith('fixtures/data/')||f.path.startsWith('fixtures/templates/')));
  await npmRun(['install','-g','--offline','--ignore-scripts','--no-audit','--no-fund','--prefix',prefix,join(pack,pkg.filename)],{cwd:root,env});
  const win=process.platform==='win32';
  installedRoot=win?join(prefix,'node_modules/blogger-local-studio'):join(prefix,'lib/node_modules/blogger-local-studio');
  const bls=win?join(installedRoot,'packages/cli/src/index.js'):join(prefix,'bin','bls');
  if(win)assert.ok((await lstat(join(prefix,'bls.cmd'))).isFile());
  const cliArgs=args=>win?[bls,...args]:args;
  const cliExe=win?process.execPath:bls;
  const runCLI=(args,opts)=>execute(cliExe,cliArgs(args),opts);
  const startCLI=(args,cwd,env)=>start(cliExe,cliArgs(args),cwd,env);
  if(!win)await execute('chmod',['-R','a-w',installedRoot]);
  assert.equal((await runCLI(['--version'],{cwd:root,env})).stdout.trim(),'1.0.0');
  await assert.rejects(runCLI(['start'],{cwd:empty,env}),/No theme XML found/);
  assert.deepEqual(await readdir(empty),[]);
  await runCLI(['init'],{cwd:empty,env});
  assert.equal(await readFile(join(empty,'theme.xml'),'utf8'),demo);
  await writeFile(join(empty,'theme.xml'),marker(demo,'EDITABLE_INIT'));
  assert.match(await readFile(join(empty,'theme.xml'),'utf8'),/EDITABLE_INIT/);
  // Use non-default file names with spaces and Arabic to exercise paths safely.
  const aFile=join(projectA,'my Blogger theme.xml'),bFile=join(projectB,'قالب.xml');
  const first=marker(demo,'EXTERNAL_A_ORIGINAL'),second=marker(demo,'EXTERNAL_B_ORIGINAL');
  await writeFile(aFile,first);await writeFile(bFile,second);
  const a=startCLI(['start'],projectA,env),b=startCLI(['start','--project',projectB],root,env);running.push(a,b);
  const [urlA,urlB]=await Promise.all([a.ready,b.ready]);
  assert.notEqual(urlA,urlB);
  for(const url of [urlA,urlB]){
   assert.equal((await fetch(url+'/__studio')).status,200);
   assert.equal((await fetch(url+'/__studio/modules/studio-extras.js')).status,200);
   const locales=await (await api(url,'locales')).json();assert.ok(locales.languages.find(l=>l.code==='ar'));
   const presets=await (await api(url,'template/presets')).json();assert.equal(presets.presets.length,6);
   assert.equal((await api(url,'plugins/example.zip')).status,200);
   const snapshot=await (await api(url,'plugins/snapshot')).json();assert.equal(snapshot.libraryPath,'.bls/plugin-library/');
   assert.equal(snapshot.plugins.length,5);
  }
  assert.match(await (await fetch(urlA+'/?__bls_preview=1')).text(),/EXTERNAL_A_ORIGINAL/);
  assert.match(await (await fetch(urlB+'/?__bls_preview=1')).text(),/EXTERNAL_B_ORIGINAL/);
  assert.equal((await (await api(urlA,'template')).json()).xml,first);
  const changed=marker(demo,'EXTERNAL_A_STUDIO_EDIT');
  const res=await api(urlA,'template/import','POST',{xml:changed,allowPartial:true});assert.equal(res.status,200,await res.clone().text());
  assert.equal(await readFile(aFile,'utf8'),changed);assert.equal(await readFile(bFile,'utf8'),second);
  assert.equal(await readFile(join(projectA,'.bls/fixtures/templates/example.before-import.xml'),'utf8'),first);
  const editor=marker(demo,'EXTERNAL_A_EDITOR_EDIT');await writeFile(aFile,editor);
  assert.match(await (await fetch(urlA+'/?__bls_preview=1')).text(),/EXTERNAL_A_EDITOR_EDIT/);
  assert.doesNotMatch(await (await fetch(urlB+'/?__bls_preview=1')).text(),/EXTERNAL_A_EDITOR_EDIT/);
  for(const p of [projectA,projectB]){
   const files=await readdir(p);assert.equal(files.length,2,JSON.stringify(files));assert.ok(files.includes('.bls'));
   assert.equal(await lstat(join(p,'.bls/fixtures/data/blog.json')).then(s=>s.isFile()),true);
   await assert.rejects(lstat(join(p,'.bls/.bls-auth')),/ENOENT/);
  }
  // Account settings are private to the user rather than visible in either project folder.
  await api(urlA,'blogger/config','POST',{clientId:'local-test.apps.googleusercontent.com'});
  assert.equal((await (await api(urlB,'blogger/status')).json()).usingDefaultClientId,false);
  assert.equal(JSON.parse(await readFile(join(home,'.bls-studio/auth/config.json'),'utf8')).clientId,'local-test.apps.googleusercontent.com');
  assert.equal(await lstat(join(installedRoot,'apps/dashboard/index.html')).then(s=>s.isFile()),true);
  await assert.rejects(lstat(join(installedRoot,'.bls')),/ENOENT/);
  // Return to an existing project: the selected XML and local state survive engine restart.
  await a.stop();running.shift();
  const restarted=startCLI(['start'],projectA,env);running.push(restarted);
  assert.equal((await (await api(await restarted.ready,'template')).json()).xml,editor);
 }finally{await Promise.all(running.map(s=>s.stop().catch(()=>{})));if(installedRoot&&process.platform!=='win32')await execute('chmod',['-R','u+w',installedRoot]).catch(()=>{});await rm(root,{recursive:true,force:true});}
});
