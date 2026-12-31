import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, writeFile, rm, mkdir, symlink, lstat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { startServer } from '../packages/dev-server/src/index.js';
import { listPlugins, readPluginEntry, installPlugin, setPluginEnabled, launchPlugin, deletePlugin, validatePluginPackage } from '../packages/dev-server/src/plugins.js';
import { unpackPluginZip } from '../packages/dev-server/src/plugin-archive.js';
import { inspectTheme, countSourceTags } from '../examples/plugins/theme-stats/ui.js';
import { seedProject } from './support.js';

const source=resolve(import.meta.dirname,'..');
const sample=await readFile(join(source,'examples/plugins/studio-theme-stats.zip'));
const b64=s=>Buffer.from(s).toString('base64');
const manifest={id:'sample-plugin',name:'Sample',version:'1.0.0',apiVersion:1,description:'Test',ui:'ui.js',permissions:['theme.read']};
const ui='export function mount(root){root.textContent="hello";}';
const packageInput=(m=manifest,code=ui,prefix='')=>({kind:'folder',files:[{path:prefix+'plugin.json',data:b64(JSON.stringify(m))},{path:prefix+m.ui,data:b64(code)}]});
async function fixture(run){
  const root=await mkdtemp(join(tmpdir(),'bls-plugin-sdk-'));
  let studio;
  try{
    await seedProject(source,root);
    await cp(join(source,'examples/plugins'),join(root,'examples/plugins'),{recursive:true});
    await cp(join(source,'locales'),join(root,'locales'),{recursive:true});
    studio=await startServer({root,port:0,offline:true,warmAssets:false});
    const base='http://127.0.0.1:'+studio.server.address().port+'/__studio/api/';
    const call=(path,method='GET',body,headers={})=>fetch(base+path,{method,headers:{...headers,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    await run(root,call);
  }finally{studio?.close();await rm(root,{recursive:true,force:true});}
}
test('SDK sample is a real ZIP and download does not install anything',()=>fixture(async(root,call)=>{
  const entries=unpackPluginZip(sample);
  assert.deepEqual(entries.map(e=>e.path).sort(),['README.md','plugin.json','ui.js']);
  for(const entry of entries)assert.deepEqual(entry.bytes,await readFile(join(source,'examples/plugins/theme-stats',entry.path)));
  const meta=JSON.parse(entries.find(e=>e.path==='plugin.json').bytes.toString());
  assert.equal(meta.id,'studio-theme-stats');assert.equal(meta.version,'1.1.0');assert.equal(meta.icon,'chart');assert.deepEqual(meta.permissions,['theme.read']);
  const download=await call('plugins/example.zip');
  assert.equal(download.status,200);
  assert.match(download.headers.get('content-disposition'),/studio-theme-stats.zip/);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()),sample);
  const builtins=(await (await call('plugins')).json()).plugins;
  assert.equal(builtins.length,5);assert.equal(new Set(builtins.map(p=>p.icon)).size,5);
  assert.deepEqual(builtins.map(p=>p.icon),['feed','resource','shield','code','cloud']);
}));
test('semantic icon keys are strictly allowlisted and missing keys use a safe legacy default',()=>{
  const keys=['plug','chart','feed','shield','resource','code','cloud','file','layout','search','palette','text','image','gauge','tools'];
  for(const icon of keys)assert.equal(validatePluginPackage(packageInput({...manifest,icon})).manifest.icon,icon);
  assert.equal(validatePluginPackage(packageInput()).manifest.icon,'plug');
  for(const icon of ['unknown','Chart','https://example.com/icon.svg','data:image/svg+xml,x','<svg/>','icons/logo.png','__proto__','constructor',null,[],{}])
    assert.throws(()=>validatePluginPackage(packageInput({...manifest,icon})),/Invalid plugin icon/);
});
test('Theme Stats source metric excludes comments, CDATA, raw code and attributes, and measures UTF-8 bytes',()=>{
  const xml=`<?xml version="1.0"?><html xmlns:b="http://www.google.com/2005/gml/b"><!-- <b:section/><b:widget/> --><script>const x='<b:section/> <b:widget/>';</script><style>/*<b:widget/>*/</style><b:section id="one"><b:widget id="one"/><![CDATA[<b:section/>]]><div test="<b:widget/>">مرحباً</div></b:section><b:section id="two"/><b:widgetFake/><b:widget id="two"/></html>`;
  assert.deepEqual(countSourceTags(xml),{sections:2,widgets:2});
  const metrics=inspectTheme(xml);
  assert.deepEqual(metrics,{sections:2,widgets:2,bytes:Buffer.byteLength(xml,'utf8'),estimated:true});
});
test('ZIP and folder lifecycle, exact grants, digest changes, built-in protection and data isolation',()=>fixture(async(root,call)=>{
  const original=await readFile(join(root,'fixtures/templates/example.xml'));
  const install=await call('plugins/import','POST',{kind:'zip',data:sample.toString('base64')});
  assert.equal(install.status,201,await install.clone().text());
  const p=(await install.json()).plugin;
  assert.equal(p.enabled,false);assert.equal(p.icon,'chart');assert.equal(p.version,'1.1.0');assert.deepEqual(p.permissions,['theme.read']);
  assert.equal((await call('plugins/'+p.id+'/frame')).status,403);
  assert.equal((await call('plugins/import','POST',{kind:'zip',data:sample.toString('base64')})).status,409);
  assert.equal((await call('plugins/'+p.id+'/state','PUT',{enabled:true,digest:p.digest,permissions:[]})).status,409);
  assert.equal((await call('plugins/'+p.id+'/state','PUT',{enabled:true,digest:p.digest,permissions:p.permissions})).status,200);
  const frame=await call('plugins/'+p.id+'/frame');
  assert.equal(frame.status,200);assert.match(frame.headers.get('content-security-policy'),/sandbox allow-scripts/);
  assert.match(frame.headers.get('content-security-policy'),/connect-src 'none'/);
  assert.doesNotMatch(frame.headers.get('content-security-policy'),/allow-same-origin/);
  const text=await frame.text();assert.match(text,/sdk=Object.freeze/);
  const encoded=text.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1];
  const data=JSON.parse(Buffer.from(encoded,'base64').toString('utf8'));
  assert.deepEqual(Object.keys(data.context),['theme.read']);
  assert.equal(data.context['theme.read'].xml,original.toString('utf8'));
  const entry=await call('plugins/'+p.id+'/entry');assert.match(entry.headers.get('content-type'),/text\/plain/);
  assert.equal((await call('plugins/'+p.id+'/frame','GET',undefined,{Origin:'null'})).status,403);
  await writeFile(join(root,'plugins',p.id,'ui.js'),ui);
  assert.equal((await (await call('plugins')).json()).plugins.find(x=>x.id===p.id).enabled,false);
  assert.equal((await call('plugins/'+p.id+'/frame')).status,403);
  assert.equal((await call('plugins/'+p.id+'/state','PUT',{enabled:true,digest:p.digest,permissions:p.permissions})).status,409);
  const folder=await call('plugins/import','POST',packageInput({...manifest,permissions:[]},ui,'my-plugin/'));
  assert.equal(folder.status,201,await folder.clone().text());const q=(await folder.json()).plugin;
  assert.equal(q.icon,'plug');
  assert.equal((await call('plugins/'+q.id+'/state','PUT',{enabled:true,digest:q.digest,permissions:[]})).status,200);
  const noData=await (await call('plugins/'+q.id+'/frame')).text();
  const payload=JSON.parse(Buffer.from(noData.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64').toString());
  assert.deepEqual(payload.context,{});
  assert.equal((await call('plugins/'+q.id+'/state','PUT',{enabled:false})).status,200);
  assert.equal((await call('plugins/'+q.id+'/frame')).status,403);
  assert.equal((await call('plugins/'+q.id,'DELETE')).status,200);
  assert.equal((await call('plugins/feed-inspector','DELETE')).status,400);
  assert.equal((await call('plugins/'+p.id,'DELETE')).status,200);
  assert.equal((await (await call('plugins')).json()).plugins.length,5);
  assert.deepEqual(await readFile(join(root,'fixtures/templates/example.xml')),original);
}));
test('reject unsafe packages, reserved names, unauthorized permissions, duplicate paths and ZIP corruption',()=>fixture(async(root,call)=>{
  for(const input of [
    packageInput({...manifest,id:'feed-inspector'}),
    packageInput({...manifest,id:'con'}),
    packageInput({...manifest,apiVersion:2}),
    packageInput({...manifest,permissions:['oauth.tokens']}),
    packageInput({...manifest,icon:'https://example.com/remote.svg'}),
    packageInput({...manifest,ui:'../outside.js'}),
    {kind:'folder',files:[{path:'../plugin.json',data:b64('{}')}]},
    {kind:'folder',files:[{path:'plugin.json',data:b64('{}')},{path:'PLUGIN.JSON',data:b64('{}')}]},
    {kind:'folder',files:[{path:'plugin.json',data:b64(JSON.stringify(manifest))}]},
    {kind:'zip',data:b64('not a zip')}
  ])assert.equal((await call('plugins/import','POST',input)).status,400,JSON.stringify(input));
  const traversal=Buffer.from(sample);
  for(let i=0;(i=traversal.indexOf('plugin.json',i))>=0;i+=11)traversal.write('../evil.txt',i);
  assert.throws(()=>unpackPluginZip(traversal),/Unsafe/);
  const damaged=Buffer.from(sample);damaged[60]^=0xff;
  assert.throws(()=>unpackPluginZip(damaged));
  const link=Buffer.from(sample),central=link.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));
  link.writeUInt32LE(0xa0000000,central+38);
  assert.throws(()=>unpackPluginZip(link),/links/);
  const huge=Buffer.from(sample);const hugeCentral=huge.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));
  const local=huge.readUInt32LE(hugeCentral+42);
  huge.writeUInt32LE(4*1024*1024,hugeCentral+24);huge.writeUInt32LE(4*1024*1024,local+22);
  assert.throws(()=>unpackPluginZip(huge),/beyond/);
  assert.equal((await (await call('plugins')).json()).plugins.length,5);
}));
test('legacy plugins are disabled and symlinked plugin files/directories are rejected',()=>fixture(async(root)=>{
  const local=join(root,'plugins','legacy');
  await mkdir(local,{recursive:true});
  await writeFile(join(local,'plugin.json'),JSON.stringify({id:'legacy',name:'Legacy',ui:'ui.js'}));
  await writeFile(join(local,'ui.js'),ui);
  const p=(await listPlugins(root)).find(x=>x.id==='legacy');assert.equal(p.enabled,false);assert.equal(p.icon,'plug');
  await assert.rejects(launchPlugin(root,'legacy'),/enabled/);
  await setPluginEnabled(root,'legacy',{enabled:true,digest:p.digest,permissions:[]});
  assert.equal((await launchPlugin(root,'legacy')).code,ui);
  await rm(join(local,'ui.js'));await symlink(join(root,'fixtures/templates/example.xml'),join(local,'ui.js'));
  assert.equal(await readPluginEntry(root,'legacy'),null);
  assert.equal((await listPlugins(root)).some(x=>x.id==='legacy'),false);
  await symlink(local,join(root,'plugins','shadow'));
  assert.equal(await readPluginEntry(root,'shadow'),null);
}));

test('blog summary grant exposes only aggregate local metadata',()=>fixture(async(root,call)=>{
  const installed=await call('plugins/import','POST',packageInput({...manifest,permissions:['blog.summary']}));
  assert.equal(installed.status,201);
  const p=(await installed.json()).plugin;
  assert.equal((await call('plugins/'+p.id+'/state','PUT',{enabled:true,digest:p.digest,permissions:p.permissions})).status,200);
  const html=await (await call('plugins/'+p.id+'/frame')).text();
  const payload=JSON.parse(Buffer.from(html.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64').toString());
  assert.deepEqual(Object.keys(payload.context),['blog.summary']);
  assert.deepEqual(Object.keys(payload.context['blog.summary']).sort(),['comments','language','pages','posts','title']);
  assert.equal(typeof payload.context['blog.summary'].posts,'number');
}));

test('plugin actions have a compact dedicated footer and integrated close header',async()=>{
  const html=await readFile(join(source,'apps/dashboard/index.html'),'utf8');
  const module=await readFile(join(source,'apps/modules/studio-extras.js'),'utf8');
  assert.match(html,/\.tools-plugin-foot\{grid-column:1\/-1;display:flex;align-items:center/);
  assert.match(html,/\.tools-plugin-actions\{display:flex;align-items:center;justify-content:flex-end/);
  assert.match(html,/\.tools-plugin-actions \.btn\.plugin-action,\.tools-plugin-runner \.btn\.plugin-action\{[^}]*min-height:30px/);
  assert.match(module,/class:'tools-plugin-runner-head'/);
  assert.match(module,/class:'btn plugin-action plugin-close'/);
  assert.match(module,/class:'tools-plugin-actions'},actions/);
});

test('local archive stores original ZIP without installation, survives uninstall, and can restore disabled',()=>fixture(async(root,call)=>{
  const input={kind:'zip',data:b64(sample)};
  const stored=await call('plugin-library/import','POST',input);
  assert.equal(stored.status,201,await stored.clone().text());
  const a=(await stored.json()).archive;
  assert.equal(a.icon,'chart');
  assert.equal((await (await call('plugins')).json()).plugins.length,5);
  assert.deepEqual(await readFile(join(root,'plugin-library',a.file)),sample);
  const repeat=await call('plugin-library/import','POST',input);
  assert.equal((await repeat.json()).archive.file,a.file);
  const list=async()=>(await (await call('plugin-library')).json()).archives;
  assert.equal((await list()).length,1);assert.equal((await list())[0].installedVersion,null);
  const path='plugin-library/'+encodeURIComponent(a.file),digest={sha256:a.sha256};
  assert.equal((await call(path+'/install','POST',{sha256:'0'.repeat(64)})).status,409);
  assert.equal((await call(path+'/install','POST',digest)).status,201);
  assert.equal((await list())[0].installedVersion,'1.1.0');
  assert.equal((await call(path+'/install','POST',digest)).status,409);
  assert.equal((await call('plugins/'+a.id+'/frame')).status,403);
  assert.equal((await call('plugins/'+a.id,'DELETE')).status,200);
  assert.equal((await list())[0].installedVersion,null);
  const download=await call(path+'/download?sha256='+a.sha256);
  assert.match(download.headers.get('content-disposition'),/attachment/);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()),sample);
  assert.equal((await call(path+'/install','POST',digest)).status,201);
  assert.equal((await call(path+'/remove','POST',digest)).status,200);
  assert.equal((await list()).length,0);
  assert.equal((await (await call('plugins')).json()).plugins.find(p=>p.id===a.id).enabled,false);
  assert.equal((await call('plugins/'+a.id,'DELETE')).status,200);
  assert.equal((await call('plugins/import','POST',input)).status,201);
  assert.equal((await list()).length,1);
}));

test('new Theme Stats archive does not overwrite or revoke approval of already installed 1.0.0',()=>fixture(async(root,call)=>{
  const oldManifest={id:'studio-theme-stats',name:'Theme Stats',version:'1.0.0',apiVersion:1,ui:'ui.js',permissions:['theme.read']};
  const oldInput=packageInput(oldManifest,ui);
  const oldArchive=(await (await call('plugin-library/import','POST',oldInput)).json()).archive;
  assert.equal(oldArchive.icon,'plug');
  const oldInstall=await call('plugins/import','POST',oldInput);assert.equal(oldInstall.status,201);
  const old=(await oldInstall.json()).plugin;
  assert.equal(old.version,'1.0.0');assert.equal(old.icon,'plug');
  assert.equal((await call('plugins/'+old.id+'/state','PUT',{enabled:true,digest:old.digest,permissions:old.permissions})).status,200);
  const newArchive=(await (await call('plugin-library/import','POST',{kind:'zip',data:b64(sample)})).json()).archive;
  assert.equal(newArchive.version,'1.1.0');assert.equal(newArchive.icon,'chart');
  assert.equal((await call('plugin-library/'+encodeURIComponent(newArchive.file)+'/install','POST',{sha256:newArchive.sha256})).status,409);
  const snapshot=(await (await call('plugins/snapshot')).json());
  const preserved=snapshot.plugins.find(p=>p.id===old.id);
  assert.equal(preserved.version,'1.0.0');assert.equal(preserved.enabled,true);assert.equal(preserved.digest,old.digest);
  assert.equal(await readPluginEntry(root,old.id),ui);
  assert.deepEqual(snapshot.archives.map(a=>a.version).sort(),['1.0.0','1.1.0']);
  assert.equal((await call('plugins/'+old.id,'DELETE')).status,200);
  assert.equal((await call('plugin-library/'+encodeURIComponent(newArchive.file)+'/install','POST',{sha256:newArchive.sha256})).status,201);
  const upgraded=(await (await call('plugins')).json()).plugins.find(p=>p.id===old.id);
  assert.equal(upgraded.version,'1.1.0');assert.equal(upgraded.enabled,false);assert.equal(upgraded.icon,'chart');
}));
test('library discovers manually copied ZIPs, preserves multiple versions, rejects bad archives and stale digests',()=>fixture(async(root,call)=>{
  const lib=join(root,'plugin-library');await mkdir(lib);
  await writeFile(join(lib,'my archive.zip'),sample);
  await writeFile(join(lib,'bad.zip'),'invalid');
  await symlink(join(lib,'my archive.zip'),join(lib,'link.zip'));
  const {archives,rejected}=await (await call('plugin-library')).json();
  assert.equal(archives.length,1);assert.equal(archives[0].file,'my archive.zip');
  assert.deepEqual(rejected.sort(),['bad.zip','link.zip']);
  const stored=await call('plugin-library/import','POST',packageInput({...manifest,version:'2.0.0'}));
  assert.equal(stored.status,201,await stored.clone().text());
  const another=await call('plugin-library/import','POST',packageInput({...manifest,version:'3.0.0'}));
  assert.equal(another.status,201);
  assert.equal((await (await call('plugin-library')).json()).archives.length,3);
  const backup=await call('plugin-library/backup.zip');
  assert.equal(backup.status,200);assert.match(backup.headers.get('content-disposition'),/studio-plugin-library.zip/);
  const bytes=Buffer.from(await backup.arrayBuffer());
  assert.equal(bytes.readUInt32LE(0),0x04034b50);
  assert.equal(bytes.readUInt16LE(bytes.length-12),3);
  assert.ok(bytes.includes(sample)); // ZIP members are stored uncompressed: the original bytes remain intact.
  assert.equal((await call('plugin-library/import','POST',{kind:'zip',data:b64('bad')})).status,400);
  assert.equal((await call('plugin-library/link.zip/download')).status,404);
  assert.equal((await call('plugin-library/%2e%2e%2fsecret.zip/download')).status,400);
  const changed=await (await call('plugin-library/import','POST',packageInput({...manifest,version:'9.0.0'}))).json();
  await writeFile(join(lib,'my archive.zip'),await readFile(join(lib,changed.archive.file)));
  assert.equal((await call('plugin-library/my%20archive.zip/install','POST',{sha256:archives[0].sha256})).status,409);
}));
test('library origin guard and symlink directory prevent access outside local archive storage',()=>fixture(async(root,call)=>{
  const remote=await call('plugin-library/import','POST',{kind:'zip',data:b64(sample)},{Origin:'null'});
  assert.equal(remote.status,403);
  const dir=join(root,'plugin-library');
  await symlink(join(root,'fixtures'),dir);
  const blocked=await call('plugin-library/import','POST',{kind:'zip',data:b64(sample)});
  assert.equal(blocked.status,400);
  assert.equal((await lstat(dir)).isSymbolicLink(),true);
}));

test('coherent plugin snapshot and metadata revision live-update after archive and installation mutations',()=>fixture(async(root,call)=>{
  const snapshot=async()=>(await (await call('plugins/snapshot')).json());
  const revision=async()=>(await (await call('plugin-library/revision')).json()).revision;
  const before=await snapshot();
  assert.equal(before.plugins.length,5);assert.equal(before.archives.length,0);
  assert.equal(await revision(),before.revision);
  const file=join(root,'plugin-library','manual.zip');
  await writeFile(file,sample);
  assert.notEqual(await revision(),before.revision);
  const archived=await snapshot(),a=archived.archives[0];
  assert.equal(archived.plugins.length,5);assert.equal(a.installedVersion,null);
  assert.equal(archived.revision,await revision());
  assert.equal((await call('plugin-library/manual.zip/install','POST',{sha256:a.sha256})).status,201);
  const installed=await snapshot();assert.equal(installed.archives[0].installedVersion,a.version);
  assert.equal(installed.plugins.find(p=>p.id===a.id).enabled,false);
  assert.equal((await call('plugins/'+a.id,'DELETE')).status,200);
  const removed=await snapshot();assert.equal(removed.archives[0].installedVersion,null);
  assert.equal(removed.plugins.length,5);
  await writeFile(file,'not a ZIP');
  assert.notEqual(await revision(),removed.revision);
  const invalid=await snapshot();assert.equal(invalid.archives.length,0);assert.deepEqual(invalid.rejected,['manual.zip']);
  assert.equal((await call('plugins/snapshot','GET',undefined,{Origin:'null'})).status,403);
}));

test('warm archive descriptors invalidate same-sized replacements, invalid ZIPs and stale action digests',()=>fixture(async(root,call)=>{
  const {createZip}=await import('../packages/dev-server/src/plugin-archive.js');
  const {utimes}=await import('node:fs/promises');
  const packageBytes=(name)=>createZip([
    {path:'plugin.json',bytes:Buffer.from(JSON.stringify({...manifest,name}))},
    {path:'ui.js',bytes:Buffer.from(ui)}
  ]);
  const old=packageBytes('One'),updated=packageBytes('Two');
  assert.equal(old.length,updated.length);
  const dir=join(root,'plugin-library');await mkdir(dir);
  const file=join(dir,'manual.zip');await writeFile(file,old);
  const snap=async()=>await (await call('plugins/snapshot')).json();
  const initial=await snap(),a=initial.archives[0];
  assert.equal(a.name,'One');assert.deepEqual(await snap(),initial);
  const times=await lstat(file);
  await writeFile(file,updated);await utimes(file,times.atime,times.mtime);
  const next=await snap(),b=next.archives[0];
  assert.equal(b.name,'Two');assert.notEqual(b.sha256,a.sha256);
  assert.notEqual(next.revision,initial.revision);
  assert.equal((await call('plugin-library/manual.zip/install','POST',{sha256:a.sha256})).status,409);
  assert.equal((await call('plugin-library/manual.zip/remove','POST',{sha256:a.sha256})).status,409);
  assert.equal((await call('plugin-library/manual.zip/download?sha256='+a.sha256)).status,409);
  const unchanged=await call('plugin-library/import','POST',{kind:'zip',data:b64(updated)});
  assert.equal(unchanged.status,201);assert.equal((await unchanged.json()).archive.file,'manual.zip');
  await writeFile(file,Buffer.alloc(old.length));
  const invalid=await snap();assert.deepEqual(invalid.archives,[]);assert.deepEqual(invalid.rejected,['manual.zip']);
  assert.deepEqual(await snap(),invalid);
  await writeFile(file,old);
  assert.equal((await snap()).archives[0].sha256,a.sha256);
}));

test('plugin frames inherit the selected installed language-pack metadata, not untrusted URL attributes',()=>fixture(async(root,call)=>{
  const english=JSON.parse(await readFile(join(source,'locales/en.json'),'utf8'));
  const pack={format:'bls-language-pack-v1',meta:{code:'zz',name:'Test locale',nativeName:'Test',dir:'rtl'},strings:english.strings};
  assert.equal((await call('language-packs/install','POST',{pack,confirmed:true})).status,200);
  const installed=await call('plugins/import','POST',packageInput());
  assert.equal(installed.status,201);const {plugin:p}=await installed.json();
  assert.equal((await call('plugins/'+p.id+'/state','PUT',{enabled:true,digest:p.digest,permissions:p.permissions})).status,200);
  for(const [lang,expected] of [['ar','<html lang="ar" dir="rtl">'],['en','<html lang="en" dir="ltr">'],['zz','<html lang="zz" dir="rtl">'],['zz" onload="alert(1)','<html lang="en" dir="ltr">']]){
    const frame=await call('plugins/'+p.id+'/frame?lang='+encodeURIComponent(lang));
    assert.equal(frame.status,200);
    assert.ok((await frame.text()).includes(expected));
    assert.match(frame.headers.get('content-security-policy'),/sandbox allow-scripts/);
    assert.doesNotMatch(frame.headers.get('content-security-policy'),/allow-same-origin/);
  }
  assert.equal((await call('language-packs/remove','POST',{code:'zz',confirmed:true})).status,200);
  assert.match(await (await call('plugins/'+p.id+'/frame?lang=zz')).text(),/<html lang="en" dir="ltr">/);
}));
