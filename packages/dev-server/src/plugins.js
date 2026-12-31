// Safe local plugin manifest registry and bounded UI module loader for Studio inspector modules.
import { readdir, readFile, lstat, mkdir, writeFile, rename, rm, realpath,open } from 'node:fs/promises';
import {constants} from 'node:fs';
import { join, resolve, dirname, relative, isAbsolute } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { readPluginPackage, safePath } from './plugin-archive.js';

const PLUGIN_ID = /^[a-z0-9][a-z0-9_-]{0,47}$/;

const BUILTIN_PLUGINS = Object.freeze([
  { id: 'feed-inspector', name: 'Local Feed Inspector', version: '1.0.0', type: 'builtin', icon:'feed', entry: '/__studio/modules/feed-inspector.js', description: 'Inspect local Atom, RSS, and JSON feeds without network access.' },
  { id: 'resource-inspector', name: 'Template Resource Inspector', version: '1.0.0', type: 'builtin', icon:'resource', entry: '/__studio/modules/resource-inspector.js', description: 'Audit local, cached, remote, missing, and blocked theme resources.' },
  { id: 'blogger-validator', name: 'Blogger Upload Validator', version: '1.0.0', type: 'builtin', icon:'shield', endpoint: '/__studio/api/template/validate', description: 'Check Blogger XML upload rules before publishing.' },
  { id: 'theme-builder', name: 'Modular Theme Builder', version: '1.0.0', type: 'builtin', icon:'code', cli: 'npm run build:theme -- <entry.xml> <out.xml>', description: 'Bundle modular XML/CSS/JS partials into one Blogger XML file.' },
  { id: 'blogger-api', name: 'Blogger Account & API v3', version: '1.0.0', type: 'builtin', icon:'cloud', endpoint: '/__studio/api/blogger/status', description: 'Sign in with Google OAuth 2.0 to list, manage, and import Blogger blogs.' }
]);

const builtinIds = new Set(BUILTIN_PLUGINS.map(p=>p.id));
const PERMISSIONS = new Set(['theme.read','blog.summary']);
// Icons are exclusively trusted Studio sprite keys, never plugin-provided markup or URLs.
const PLUGIN_ICONS = new Set(['plug','chart','feed','shield','resource','code','cloud','file','layout','search','palette','text','image','gauge','tools']);
const MAX_MANIFEST = 16*1024, MAX_UI = 1024*1024;
const error = (message,status=400) => Object.assign(new Error(message),{status});
function checkId(id){
  if(typeof id!=='string'||!PLUGIN_ID.test(id)||!safePath(id)||builtinIds.has(id))throw error('Invalid or reserved plugin ID');
  return id;
}
function cleanManifest(manifest, legacy=false){
  if(!manifest||typeof manifest!=='object'||Array.isArray(manifest))throw error('Invalid plugin manifest');
  const id=checkId(manifest.id);
  if(typeof manifest.name!=='string'||!manifest.name.trim()||manifest.name.length>80)throw error('Invalid plugin name');
  const version=manifest.version??(legacy?'0.1.0':null);
  if(typeof version!=='string'||!/^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][A-Za-z0-9.-]+)?$/.test(version)||version.length>40)throw error('Invalid plugin version');
  if(manifest.apiVersion!==1&&!(legacy&&manifest.apiVersion===undefined))throw error('Plugin requires unsupported SDK version');
  if(!safePath(manifest.ui)||!manifest.ui.endsWith('.js'))throw error('Invalid plugin UI entry');
  if(manifest.description!==undefined&&(typeof manifest.description!=='string'||manifest.description.length>240))throw error('Invalid plugin description');
  const icon=Object.hasOwn(manifest,'icon')?manifest.icon:'plug';
  if(typeof icon!=='string'||!PLUGIN_ICONS.has(icon))throw error('Invalid plugin icon');
  const permissions=manifest.permissions??[];
  if(!Array.isArray(permissions)||permissions.some(p=>!PERMISSIONS.has(p))||new Set(permissions).size!==permissions.length)throw error('Unsupported or duplicate plugin permission');
  return {id,name:manifest.name.trim(),version,apiVersion:1,description:manifest.description??'',icon,ui:manifest.ui,permissions:[...permissions].sort()};
}
async function pluginRoot(root, create=false){
  const dir=join(root,'plugins');
  if(create)await mkdir(dir,{recursive:true,mode:0o700});
  const stat=await lstat(dir);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw error('Plugin folder must be a real directory');
  return dir;
}
async function safeFile(dir, path, limit){
  if(!safePath(path))throw error('Unsafe plugin path');
  const file=resolve(dir,path),rel=relative(dir,file);
  if(rel.startsWith('..')||isAbsolute(rel))throw error('Unsafe plugin path');
  const actual=await realpath(file),realDir=await realpath(dir);
  if(actual!==resolve(realDir,path))throw error('Plugin links are not allowed');
  const stat=await lstat(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>limit)throw error('Invalid or oversized plugin file');
  const handle=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
  try{
    const opened=await handle.stat();
    if(!opened.isFile()||opened.size>limit)throw error('Invalid or oversized plugin file');
    const bytes=Buffer.alloc(opened.size+1);let offset=0;
    while(offset<bytes.length){const part=await handle.read(bytes,offset,bytes.length-offset,offset);if(!part.bytesRead)break;offset+=part.bytesRead;}
    if(offset!==opened.size)throw error('Plugin file changed while reading');
    return bytes.subarray(0,offset);
  }finally{await handle.close();}
}
async function readLocal(root,id){
  checkId(id);
  const dir=join(await pluginRoot(root),id);
  const stat=await lstat(dir);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw error('Plugin links are not allowed');
  const raw=await safeFile(dir,'plugin.json',MAX_MANIFEST);
  const manifest=cleanManifest(JSON.parse(raw.toString('utf8')),true);
  if(manifest.id!==id)throw error('Plugin ID does not match its directory');
  const code=await safeFile(dir,manifest.ui,MAX_UI);
  if(!code.length)throw error('Plugin UI entry is empty');
  const digest=createHash('sha256').update(raw).update('\0').update(code).digest('hex');
  return {manifest,code:code.toString('utf8'),digest};
}
async function state(root){
  try{
    const dir=await pluginRoot(root),file=join(dir,'.state.json');
    const stat=await lstat(file);
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size>128*1024)return {};
    const value=JSON.parse(await readFile(file,'utf8'));
    return value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  }catch{return {};}
}
async function writeState(root,value){
  const dir=await pluginRoot(root,true),temp=join(dir,'.state-'+randomUUID());
  try{await writeFile(temp,JSON.stringify(value,null,2)+'\n',{mode:0o600,flag:'wx'});await rename(temp,join(dir,'.state.json'));}
  finally{await rm(temp,{force:true}).catch(()=>{});}
}
function enabled(record,local){
  return record?.enabled===true&&record.digest===local.digest&&JSON.stringify(record.permissions)===JSON.stringify(local.manifest.permissions);
}
function publicLocal(local,records) {
  const {manifest:m,digest}=local;
  return {id:m.id,name:m.name,version:m.version,type:'local',description:m.description,icon:m.icon,apiVersion:m.apiVersion,
    permissions:m.permissions,digest,enabled:enabled(Object.hasOwn(records,m.id)?records[m.id]:null,local),entry:'/__studio/api/plugins/'+encodeURIComponent(m.id)+'/entry'};
}
export async function listPlugins(root) {
  const plugins=[...BUILTIN_PLUGINS.map(p=>({...p,enabled:true,permissions:[]}))];
  let dir;try{dir=await pluginRoot(root);}catch{return plugins;}
  const records=await state(root);
  for(const entry of await readdir(dir,{withFileTypes:true})){
    if(!entry.isDirectory()||entry.isSymbolicLink()||!PLUGIN_ID.test(entry.name)||builtinIds.has(entry.name))continue;
    try{plugins.push(publicLocal(await readLocal(root,entry.name),records));}catch{/* invalid local package */}
  }
  return plugins;
}
export async function readPluginEntry(root,id) {
  try{return (await readLocal(root,id)).code;}catch{return null;}
}
export function validatePluginPackage(input){
  const files=readPluginPackage(input),manifestFile=files.find(f=>f.path==='plugin.json');
  if(!manifestFile||manifestFile.bytes.length>MAX_MANIFEST)throw error('Plugin manifest is missing or too large');
  let manifest;
  try{manifest=cleanManifest(JSON.parse(manifestFile.bytes.toString('utf8')));}catch(e){if(e.status)throw e;throw error('Invalid plugin manifest JSON');}
  const ui=files.find(f=>f.path===manifest.ui);
  if(!ui||!ui.bytes.length||ui.bytes.length>MAX_UI)throw error('Plugin UI entry is missing or too large');
  // SDK v1 accepts a self-contained UI ES module and optional documentation.
  // Other assets are retained but are not served as executable modules.
  for(const f of files)if(f.path!=='plugin.json'&&!/\.(js|json|css|md|txt)$/i.test(f.path)&&!/^LICENSE(?:\.[A-Za-z0-9]+)?$/.test(f.path))throw error('Unsupported plugin file type');
  return {files,manifest};
}
export async function installPlugin(root,input){
  const {files,manifest}=validatePluginPackage(input);
  const dir=join(await pluginRoot(root,true),manifest.id);
  try{await mkdir(dir,{mode:0o700});}catch(e){if(e.code==='EEXIST')throw error('Plugin ID is already installed',409);throw e;}
  try{
    for(const f of files.filter(f=>f.path!=='plugin.json')){
      const dest=join(dir,f.path);
      await mkdir(dirname(dest),{recursive:true,mode:0o700});
      await writeFile(dest,f.bytes,{flag:'wx',mode:0o600});
    }
    // Manifest last: incomplete entries are not discoverable.
    await writeFile(join(dir,'plugin.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
    const records=await state(root);delete records[manifest.id];await writeState(root,records);
    return publicLocal(await readLocal(root,manifest.id),records);
  }catch(e){await rm(dir,{recursive:true,force:true});throw e;}
}
export async function setPluginEnabled(root,id,input){
  const local=await readLocal(root,id).catch(e=>{throw error(e.message,e.status??404);});
  if(typeof input?.enabled!=='boolean')throw error('Expected enabled flag');
  const records=await state(root);
  if(input.enabled){
    if(input.digest!==local.digest||JSON.stringify(input.permissions)!==JSON.stringify(local.manifest.permissions))throw error('Review current plugin permissions before enabling',409);
    Object.defineProperty(records,id,{value:{enabled:true,digest:local.digest,permissions:local.manifest.permissions},enumerable:true,configurable:true,writable:true});
  }else delete records[id];
  await writeState(root,records);return publicLocal(local,records);
}
export async function deletePlugin(root,id){
  checkId(id);
  const dir=join(await pluginRoot(root),id),stat=await lstat(dir).catch(()=>null);
  if(!stat||!stat.isDirectory()||stat.isSymbolicLink())throw error('Plugin not found',404);
  const records=await state(root);delete records[id];await writeState(root,records);
  await rm(dir,{recursive:true,force:false});return {id,deleted:true};
}
export async function launchPlugin(root,id){
  const local=await readLocal(root,id).catch(e=>{throw error(e.message,e.status??404);});
  const records=await state(root);
  if(!enabled(Object.hasOwn(records,id)?records[id]:null,local))throw error('Plugin must be enabled with current permissions',403);
  return local;
}
export function pluginFrame(local,context,{dark=false,lang='en',dir=lang==='ar'?'rtl':'ltr'}={}){
  // Locale metadata must be safe even for direct function callers. Use the
  // installed pack's real language and direction, not a binary ar/en choice.
  const language=typeof lang==='string'&&/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(lang)?lang:'en';
  const direction=dir==='rtl'?'rtl':'ltr';
  const nonce=randomUUID().replaceAll('-','');
  const payload=Buffer.from(JSON.stringify({code:local.code,context,name:local.manifest.name}),'utf8').toString('base64');
  return {
    csp:"default-src 'none'; script-src 'nonce-"+nonce+"' blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; sandbox allow-scripts",
    html:`<!doctype html><html lang="${language}" dir="${direction}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
:root{color-scheme:${dark?'dark':'light'};--accent:#299e94;--fg:${dark?'#eee':'#21262d'};--surface:${dark?'#242424':'#fff'};--line:${dark?'#494949':'#ddd'}}*{box-sizing:border-box}body{margin:0;padding:12px;background:var(--surface);color:var(--fg);font:14px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}button,input,select,textarea{font:inherit;color:inherit;border:1px solid var(--line);border-radius:6px;padding:8px;background:var(--surface)}button{cursor:pointer}button:focus-visible{outline:2px solid var(--accent)}pre{white-space:pre-wrap}#plugin-error{color:#d14;white-space:pre-wrap}
</style></head><body><div id="plugin-root"></div><p id="plugin-error" role="status"></p><script type="module" nonce="${nonce}">
const bytes=Uint8Array.from(atob('${payload}'),c=>c.charCodeAt(0));
const data=JSON.parse(new TextDecoder().decode(bytes));
const requireGrant=key=>{if(!Object.hasOwn(data.context,key))throw new Error('Plugin permission denied: '+key);return structuredClone(data.context[key]);};
const sdk=Object.freeze({version:1,theme:Object.freeze({read:async()=>requireGrant('theme.read')}),blog:Object.freeze({summary:async()=>requireGrant('blog.summary')})});
const resize=()=>parent.postMessage({type:'bls-plugin-height',height:Math.ceil(document.body.getBoundingClientRect().height)},'*');
new ResizeObserver(resize).observe(document.body);
const report=e=>{document.getElementById('plugin-error').textContent=String(e?.message||e).slice(0,300);resize();};
try{if(parent===window)throw new Error('Open this plugin from the Studio extension panel.');const url=URL.createObjectURL(new Blob([data.code],{type:'text/javascript'}));try{const mod=await import(url);if(typeof mod.mount!=='function')throw new Error('Plugin must export mount(root, sdk)');await mod.mount(document.getElementById('plugin-root'),sdk);}finally{URL.revokeObjectURL(url);}}catch(e){report(e);}
</script></body></html>`
  };
}
