// Local project I/O for the globally installed CLI. There are no unrestricted
// filesystem endpoints: only explicit import candidates in the chosen project,
// and new files under its exports/ directory.
import { constants } from 'node:fs';
import { mkdir, lstat, realpath, readdir, open, writeFile, rm } from 'node:fs/promises';
import { join, resolve, relative, isAbsolute, sep, dirname, basename } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { safePath, readPluginPackage } from './plugin-archive.js';
import { validatePluginPackage } from './plugins.js';

const MAX_XML=5*1024*1024, MAX_JSON=20*1024*1024, MAX_ZIP=2*1024*1024, MAX_ASSET=15*1024*1024, MAX_ASSET_TOTAL=256*1024*1024;
const FOLDERS=new Set(['imports','exports','plugins','themes','templates','content','posts','pages']);
const OMIT=new Set(['node_modules','apps','packages','fixtures','locales','docs','scripts','tests','dist','build','assets']);
const error=(message,status=400)=>Object.assign(new Error(message),{status});
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const inside=(root,file)=>{const r=relative(root,file);return r!==''&&r!=='..'&&!r.startsWith('..'+sep)&&!isAbsolute(r);};
const component=x=>typeof x==='string'&&x.length>0&&x.length<=180&&!x.startsWith('.')&&!/[\\/:*?"<>|\x00-\x1f\x7f]/.test(x);
const isAsset=name=>/^[a-f0-9]{20}\.(?:svg|png|jpe?g|webp|avif|gif)$/i.test(name);
const exists=path=>lstat(path).catch(e=>{if(e.code==='ENOENT')return null;throw e;});

async function realDirectory(path,create=false){
  if(create)await mkdir(path,{recursive:false,mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
  const st=await exists(path);
  if(!st?.isDirectory()||st.isSymbolicLink()||await realpath(path)!==path)throw error('Project directory is missing or unsafe');
  return path;
}
async function regularFile(path,limit){
  const st=await exists(path);
  if(!st?.isFile()||st.isSymbolicLink()||st.size>limit||await realpath(path)!==path)throw error('File is missing, linked, or too large');
  const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
    const now=await file.stat();if(!now.isFile()||now.size>limit)throw error('Invalid file size');
    const bytes=Buffer.alloc(now.size+1);let read=0;
    while(read<bytes.length){const {bytesRead}=await file.read(bytes,read,bytes.length-read,read);if(!bytesRead)break;read+=bytesRead;}
    if(read!==now.size)throw error('File changed while reading',409);
    return bytes.subarray(0,read);
  }finally{await file.close();}
}
function candidateType(name){
  if(/\.xml$/i.test(name))return 'theme';
  if(/^plugin-library-.*\.zip$/i.test(name))return 'plugin-backup';
  if(/\.zip$/i.test(name))return 'plugin';
  if(/^posts(?:[-_ ][\p{L}\p{N}_. -]+)?\.json$/iu.test(name))return 'posts';
  if(/^pages(?:[-_ ][\p{L}\p{N}_. -]+)?\.json$/iu.test(name))return 'pages';
  if(/^(?:blog|content)(?:[-_ ][\p{L}\p{N}_. -]+)?\.json$/iu.test(name))return 'blog';
  return null;
}
const stamp=st=>[st.size,st.mtimeMs,st.ctimeMs].join(':');
async function describe(project,path,activeTheme){
  const parts=path.split('/');
  if(parts.length>2||parts.some(x=>!component(x))||(parts.length===2&&!FOLDERS.has(parts[0])))return null;
  if(parts.length===1&&OMIT.has(parts[0]))return null;
  const absolute=resolve(project,...parts);
  if(!inside(project,absolute))return null;
  if(parts.length===2){try{await realDirectory(dirname(absolute));}catch{return null;}}
  const st=await exists(absolute);
  if(!st||st.isSymbolicLink())return null;
  if(st.isDirectory()){
    const manifest=await exists(join(absolute,'plugin.json'));
    if(!manifest?.isFile()||manifest.isSymbolicLink()||manifest.size>16384)return null;
    return {path,kind:'plugin-folder',size:manifest.size,stamp:stamp(st)+':'+stamp(manifest),active:false};
  }
  const kind=st.isFile()?candidateType(basename(absolute)):null;
  if(!kind)return null;
  const max=kind==='theme'?MAX_XML:kind==='plugin'?MAX_ZIP:MAX_JSON;
  return {path,kind,size:st.size,stamp:stamp(st),active:absolute===activeTheme,tooLarge:st.size>max};
}
export async function listProjectFiles(project,activeTheme){
  await realDirectory(project);
  const entries=[];let truncated=false;
  const scan=async(folder,prefix='')=>{
    const names=(await readdir(folder,{withFileTypes:true})).filter(e=>component(e.name)&&!e.isSymbolicLink()).sort((a,b)=>a.name.localeCompare(b.name));
    // Keep listing bounded even when the selected folder is large.
    if(names.length>512)truncated=true;
    for(const entry of names.slice(0,512)){
      if(entries.length>=100){truncated=true;break;}
      const desc=await describe(project,prefix+entry.name,activeTheme);
      if(desc)entries.push(desc);
    }
  };
  await scan(project);
  for(const folder of FOLDERS){
    const p=join(project,folder),st=await exists(p);
    if(st?.isDirectory()&&!st.isSymbolicLink()&&await realpath(p)===p)await scan(p,folder+'/');
  }
  const rank=f=>f.active?0:f.path.startsWith('exports/')?3:f.path.includes('/')?2:1;
  entries.sort((a,b)=>rank(a)-rank(b)||a.path.localeCompare(b.path));
  return {files:entries.slice(0,100),truncated,projectName:basename(project),theme:relative(project,activeTheme).split(sep).join('/'),exportDirectory:'exports/'};
}

async function readFolderPlugin(dir){
  await realDirectory(dir);const files=[];let total=0,visited=0;
  const scan=async(folder,prefix='',depth=0)=>{
    if(depth>8||++visited>64)throw error('Plugin folder is too large or deeply nested');
    const entries=await readdir(folder,{withFileTypes:true});
    if(entries.length>64)throw error('Plugin folder contains too many files');
    for(const e of entries){
      const path=prefix+e.name,full=join(folder,e.name);
      if(!safePath(path)||e.isSymbolicLink())throw error('Unsafe path inside plugin folder');
      if(e.isDirectory()){await realDirectory(full);await scan(full,path+'/',depth+1);continue;}
      if(!e.isFile()||files.length>=32)throw error('Invalid plugin folder');
      const bytes=await regularFile(full,3*1024*1024);total+=bytes.length;
      if(total>3*1024*1024)throw error('Plugin folder exceeds 3 MiB');
      files.push({path,data:bytes.toString('base64')});
    }
  };
  await scan(dir);
  return {kind:'folder',files};
}
export async function readProjectImport(project,path,expected,activeTheme){
  await realDirectory(project);
  if(typeof path!=='string'||typeof expected!=='string')throw error('Choose a listed project file');
  const selected=await describe(project,path,activeTheme);
  if(!selected||selected.stamp!==expected)throw error('File changed or is unavailable; refresh the project files',409);
  if(selected.kind==='plugin-backup')throw error('Extract the ZIP backup into the imports folder before importing its plugin ZIPs.');
  if(selected.tooLarge)throw error('Selected file exceeds the import limit');
  const full=resolve(project,path);
  if(selected.kind==='plugin'||selected.kind==='plugin-folder'){
    const input=selected.kind==='plugin'?{kind:'zip',data:(await regularFile(full,MAX_ZIP)).toString('base64')}:await readFolderPlugin(full);
    readPluginPackage(input);validatePluginPackage(input);
    const after=await describe(project,path,activeTheme);if(!after||after.stamp!==expected)throw error('File changed while reading; refresh',409);
    return {kind:'plugin',input,source:full,selected};
  }
  const bytes=await regularFile(full,selected.kind==='theme'?MAX_XML:MAX_JSON);
  // Check the file again after reading to avoid importing an edited replacement accidentally.
  const after=await describe(project,path,activeTheme);
  if(!after||after.stamp!==expected)throw error('File changed while reading; refresh',409);
  if(selected.kind==='theme')return {kind:'theme',xml:bytes.toString('utf8'),selected};
  let json;try{json=JSON.parse(bytes.toString('utf8'));}catch{throw error('Invalid content JSON');}
  return {kind:selected.kind,content:parseContent(selected.kind,json),source:full,selected};
}

function validateSafeJSON(value,depth=0,budget={nodes:0}){
  if(++budget.nodes>300000||depth>40)throw error('Content JSON is too complex');
  if(value===null||typeof value==='boolean'||typeof value==='string'||typeof value==='number')return;
  if(Array.isArray(value)){for(const child of value)validateSafeJSON(child,depth+1,budget);return;}
  if(typeof value!=='object')throw error('Invalid JSON type');
  for(const [key,child] of Object.entries(value)){
    if(['__proto__','prototype','constructor'].includes(key))throw error('Unsafe JSON field');
    validateSafeJSON(child,depth+1,budget);
  }
}
const validId=id=>(typeof id==='string'||typeof id==='number')&&String(id).length>0&&String(id).length<=160;
function validateItems(items,kind){
  if(!Array.isArray(items)||items.length>5000)throw error('Invalid '+kind+' list (maximum 5000)');
  const ids=new Set(),urls=new Set();
  for(const item of items){
    if(!item||typeof item!=='object'||Array.isArray(item)||!validId(item.id)||typeof item.title!=='string'||item.title.length>1000||typeof item.url!=='string'||item.url.length>2048||!item.url.startsWith('/')||item.url.startsWith('//')||/[\\\x00-\x20\x7f]/.test(item.url)||/^\/(?:__studio|__events|feeds)(?:[/?#]|$)/i.test(item.url))throw error('Invalid '+kind+' entry');
    if(item.body!==undefined&&(typeof item.body!=='string'||item.body.length>1024*1024))throw error('Invalid content body');
    if(ids.has(String(item.id))||urls.has(item.url))throw error('Duplicate ID or URL in import package');
    ids.add(String(item.id));urls.add(item.url);
    if(kind==='posts'&&item.labels!==undefined&&(!Array.isArray(item.labels)||item.labels.length>200||item.labels.some(x=>typeof x!=='string'||x.length>200)))throw error('Invalid post labels');
  }
  return items;
}
function validateBlog(db){
  if(!db||typeof db!=='object'||Array.isArray(db)||!db.blog||typeof db.blog.title!=='string'||db.blog.title.length>1000)throw error('Invalid Studio blog backup');
  validateItems(db.posts,'posts');validateItems(db.pages??[],'pages');
  const comments=db.comments??[];
  if(!Array.isArray(comments)||comments.length>5000||comments.some(c=>!c||!validId(c.id)||!validId(c.postId)||typeof c.body!=='string'||c.body.length>1024*1024))throw error('Invalid comment list');
  if(new Set(comments.map(x=>String(x.id))).size!==comments.length)throw error('Duplicate comment ID');
  return {...db,pages:db.pages??[],comments,widgets:db.widgets??{}};
}
function parseContent(kind,input){
  validateSafeJSON(input);
  let assets=[];
  if(input?.format==='bls-content'){
    if(input.version!==1||input.kind!==kind)throw error('Unsupported Studio content format');
    assets=input.assets??[];
    if(!Array.isArray(assets)||assets.length>400||assets.some(a=>!a||!isAsset(a.file)||!/^([a-f0-9]{64})$/.test(a.sha256)||!Number.isInteger(a.size)||a.size<0||a.size>MAX_ASSET))throw error('Invalid asset manifest');
    if(new Set(assets.map(a=>a.file)).size!==assets.length||assets.reduce((n,a)=>n+a.size,0)>MAX_ASSET_TOTAL)throw error('Asset manifest exceeds limits');
    input=input.data;
  }
  return {data:kind==='blog'?validateBlog(input):validateItems(Array.isArray(input)?input:input?.[kind],kind),assets};
}
export function mergeProjectContent(database,kind,content,mode){
  if(kind==='blog'){
    if(mode!=='replace')throw error('Confirm replacing the local blog content first');
    return {database:content.data,added:content.data.posts.length+content.data.pages.length,skipped:0};
  }
  if(mode!=='merge')throw error('Use merge to add posts or pages without replacing existing content');
  const existing=Array.isArray(database[kind])?database[kind]:[],ids=new Set(existing.map(x=>String(x.id))),urls=new Set(existing.map(x=>x.url));
  const added=[];let skipped=0;
  for(const item of content.data){
    if(ids.has(String(item.id))||urls.has(item.url)){skipped++;continue;}
    added.push(item);ids.add(String(item.id));urls.add(item.url);
  }
  return {database:{...database,[kind]:[...existing,...added]},added:added.length,skipped};
}
function referencedAssets(content){
  return [...new Set(JSON.stringify(content).match(/\/__studio\/assets\/[a-f0-9]{20}\.(?:svg|png|jpe?g|webp|avif|gif)/gi)??[])].map(url=>url.split('/').at(-1));
}
async function installAsset(directory,name,bytes){
  if(!isAsset(name))throw error('Invalid asset filename');
  const file=join(directory,name);
  const previous=await exists(file);
  if(previous){
    if(!(await regularFile(file,MAX_ASSET)).equals(bytes))throw error('Asset name conflicts with an existing file: '+name,409);
    return;
  }
  try{await writeFile(file,bytes,{mode:0o600,flag:'wx'});}catch(e){if(e.code==='EEXIST')throw error('Asset changed during import',409);await rm(file,{force:true}).catch(()=>{});throw e;}
}
export async function restoreProjectAssets(source,manifest,assetsDirectory,content){
  const path=join(dirname(source),'assets');
  const root=await realpath(assetsDirectory);await realDirectory(root);
  const entries=manifest??[],referenced=new Set(referencedAssets(content)),verified=[];
  if(entries.length){
    await realDirectory(path);
    // Fully verify companion files and conflicts before changing the local content.
    for(const a of entries){
      if(!referenced.has(a.file))continue;
      const bytes=await regularFile(join(path,a.file),MAX_ASSET);
      if(bytes.length!==a.size||digest(bytes)!==a.sha256)throw error('Asset checksum mismatch: '+a.file);
      const destination=join(root,a.file);
      if(await exists(destination)&&!(await regularFile(destination,MAX_ASSET)).equals(bytes))throw error('Asset conflicts with local content: '+a.file,409);
      verified.push(a);
    }
    for(const a of verified){
      const bytes=await regularFile(join(path,a.file),MAX_ASSET);
      if(bytes.length!==a.size||digest(bytes)!==a.sha256)throw error('Asset changed during import: '+a.file,409);
      await installAsset(root,a.file,bytes);
    }
  }
  let missing=0;
  for(const name of referenced)if(!await exists(join(root,name)))missing++;
  return {restored:verified.length,missing};
}
async function exportFolder(project){
  const dir=await realDirectory(join(project,'exports'),true);
  await writeFile(join(dir,'.gitignore'),'/*\n!/.gitignore\n',{flag:'wx',mode:0o600}).catch(e=>{if(e.code!=='EEXIST')throw e;});
  return dir;
}
export async function contentExport(project,kind,database,assetsDirectory){
  if(!['posts','pages','blog'].includes(kind))throw error('Unknown content export');
  const data=kind==='blog'?database:database[kind]??[];
  validateSafeJSON(data);
  if(kind==='blog')validateBlog(data);else validateItems(data,kind);
  const exportsDir=await exportFolder(project);
  const filenames=referencedAssets(data);const assets=[];let missing=0,total=0;
  if(filenames.length){
    const destination=await realDirectory(join(exportsDir,'assets'),true);
    for(const name of filenames){
      if(assets.length>=400){missing++;continue;}
      let bytes;
      try{bytes=await regularFile(join(assetsDirectory,name),MAX_ASSET);}catch{missing++;continue;}
      if(total+bytes.length>MAX_ASSET_TOTAL){missing++;continue;}
      await installAsset(destination,name,bytes);
      assets.push({file:name,size:bytes.length,sha256:digest(bytes)});total+=bytes.length;
    }
  }
  const content=Buffer.from(JSON.stringify({format:'bls-content',version:1,kind,data,assets},null,2)+'\n');
  if(content.length>MAX_JSON)throw error('Content exceeds the 20 MiB JSON export limit');
  const exported=await writeProjectExport(project,kind,'json',content);
  return {...exported,assets:assets.length,missingAssets:missing};
}
export async function writeProjectExport(project,kind,extension,bytes){
  if(!['theme','posts','pages','blog','plugin-library'].includes(kind)||!['xml','json','zip'].includes(extension))throw error('Unknown export type');
  const dir=await exportFolder(project);
  const timestamp=new Date().toISOString().replace(/[:-]/g,'').replace('T','-').replace('.','-').replace('Z','');
  for(let attempt=0;attempt<3;attempt++){
    const filename=kind+'-'+timestamp+(attempt?'-'+randomUUID().slice(0,8):'')+'.'+extension;
    const file=join(dir,filename);
    try{await writeFile(file,bytes,{mode:0o600,flag:'wx'});return {path:'exports/'+filename,size:bytes.length};}
    catch(e){if(e.code==='EEXIST')continue;await rm(file,{force:true}).catch(()=>{});throw e;}
  }
  throw error('Could not allocate an export filename',409);
}

const BACKUP_NAME=/^import-backup-[a-f0-9-]{36}\.json$/i;
export async function backupLocalContent(dataDir,database){
  const serialized=JSON.stringify(database,null,2)+'\n';
  // Replacing a blog must not create a backup that the same recovery API
  // would later refuse to open. Refuse replacement before any content write.
  if(Buffer.byteLength(serialized)>MAX_JSON)throw error('Current local content exceeds the 20 MiB recovery limit; content was not replaced',413);
  try{parseContent('blog',JSON.parse(serialized));}
  catch(e){throw error('Current local content cannot be restored from a validated backup; content was not replaced: '+e.message,409);}
  const name='import-backup-'+randomUUID()+'.json',path=join(dataDir,name);
  try{await writeFile(path,serialized,{flag:'wx',mode:0o600});}
  catch(e){if(e.code!=='EEXIST')await rm(path,{force:true}).catch(()=>{});throw e;}
  return name;
}
export async function listContentBackups(dataDir){
  const candidates=(await readdir(dataDir,{withFileTypes:true})).filter(e=>e.isFile()&&!e.isSymbolicLink()&&BACKUP_NAME.test(e.name));
  const result=[];
  for(const e of candidates.slice(0,1000)){
    const st=await exists(join(dataDir,e.name));
    if(st?.isFile()&&!st.isSymbolicLink())result.push({id:e.name,created:new Date(st.mtimeMs).toISOString(),size:st.size,stamp:stamp(st)});
  }
  return result.sort((a,b)=>b.created.localeCompare(a.created)).slice(0,20);
}
export async function readContentBackup(dataDir,id,expected){
  if(typeof id!=='string'||!BACKUP_NAME.test(id))throw error('Invalid content backup');
  const file=join(dataDir,id);
  const st=await exists(file);
  if(!st||stamp(st)!==expected)throw error('Backup changed; refresh the project files',409);
  let raw;try{raw=JSON.parse((await regularFile(file,MAX_JSON)).toString('utf8'));}catch(e){if(e.status)throw e;throw error('Invalid JSON backup');}
  return parseContent('blog',raw).data;
}
