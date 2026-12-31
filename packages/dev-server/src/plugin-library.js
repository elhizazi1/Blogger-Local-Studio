// Independent local ZIP archive. Merely storing an archive never installs or runs it.
import { mkdir, lstat, readdir, open, rm } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { validatePluginPackage, installPlugin, listPlugins } from './plugins.js';
import { createZip } from './plugin-archive.js';

const MAX_ZIP=2*1024*1024, MAX_ARCHIVES=64;
const error=(message,status=400)=>Object.assign(new Error(message),{status});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
// Repeated snapshots and bulk archive imports used to unpack every ZIP on
// every request. Cache only validated descriptors, never executable bytes or
// a permission decision. Each reuse must match a high-resolution file stamp.
const MAX_SCAN_CACHES=8, descriptorCaches=new Map();
const statStamp=stat=>stat&&[stat.dev,stat.ino,stat.size,stat.mode,stat.mtimeNs,stat.ctimeNs].join(':');
const statArchive=file=>lstat(file,{bigint:true});
function rememberDescriptors(dir,descriptors){
  descriptorCaches.delete(dir);
  descriptorCaches.set(dir,descriptors);
  while(descriptorCaches.size>MAX_SCAN_CACHES)descriptorCaches.delete(descriptorCaches.keys().next().value);
}

const filenameOk=name=>typeof name==='string'&&name.length<=200&&/^[\p{L}\p{N}][\p{L}\p{N} _.()+-]*\.zip$/iu.test(name)&&!name.includes('..');
async function directory(root){
  const dir=join(root,'plugin-library');
  await mkdir(dir,{recursive:true,mode:0o700});
  const stat=await lstat(dir);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw error('Plugin library must be a real directory');
  return dir;
}
async function readArchive(dir,name){
  if(!filenameOk(name))throw error('Invalid archive filename');
  const file=join(dir,name);
  const stat=await lstat(file).catch(()=>null);
  if(!stat?.isFile()||stat.isSymbolicLink()||stat.size>MAX_ZIP)throw error('Archive not found or exceeds 2 MiB',404);
  const handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
    const opened=await handle.stat();
    if(!opened.isFile()||opened.size>MAX_ZIP)throw error('Invalid archive file');
    // Fixed-size read avoids an unbounded allocation if a manually copied file changes.
    const data=Buffer.alloc(opened.size+1);
    let bytesRead=0;
    while(bytesRead<data.length){const chunk=await handle.read(data,bytesRead,data.length-bytesRead,bytesRead);if(!chunk.bytesRead)break;bytesRead+=chunk.bytesRead;}
    if(bytesRead>MAX_ZIP||bytesRead!==opened.size)throw error('Archive changed while reading');
    return data.subarray(0,bytesRead);
  }finally{await handle.close();}
}
const inputFor=bytes=>({kind:'zip',data:bytes.toString('base64')});
function describe(name,bytes){
  const {manifest}=validatePluginPackage(inputFor(bytes));
  return {file:name,sha256:hash(bytes),size:bytes.length,id:manifest.id,name:manifest.name,version:manifest.version,description:manifest.description,icon:manifest.icon,permissions:manifest.permissions};
}
async function scan(root){
  const dir=await directory(root);
  const files=(await readdir(dir,{withFileTypes:true})).filter(e=>/\.zip$/i.test(e.name)).sort((a,b)=>a.name.localeCompare(b.name));
  const entries=[],rejected=[],previous=descriptorCaches.get(dir),descriptors=new Map();
  for(const e of files.slice(0,MAX_ARCHIVES)){
    try{
      if(!e.isFile()||e.isSymbolicLink()||!filenameOk(e.name))throw error('Not a regular ZIP file');
      const file=join(dir,e.name),before=await statArchive(file);
      if(!before.isFile()||before.isSymbolicLink()||before.size>BigInt(MAX_ZIP))throw error('Not a regular ZIP file');
      const stamp=statStamp(before),cached=previous?.get(e.name);
      let descriptor;
      if(cached?.stamp===stamp)descriptor=cached.descriptor;
      else {
        // Invalid files are also remembered, but only if the file did not
        // change during validation. Replacing them will force a fresh scan.
        try{descriptor=describe(e.name,await readArchive(dir,e.name));}catch{descriptor=null;}
        if(statStamp(await statArchive(file))!==stamp)throw error('Archive changed while reading');
      }
      descriptors.set(e.name,{stamp,descriptor});
      if(descriptor)entries.push(descriptor);else rejected.push(e.name);
    }catch{rejected.push(e.name);}
  }
  rememberDescriptors(dir,descriptors);
  return {dir,entries,rejected,overflow:Math.max(0,files.length-MAX_ARCHIVES),count:files.length};
}
export async function listPluginLibrary(root,plugins){
  const {entries,rejected,overflow}=await scan(root);
  const installed=new Map((plugins??await listPlugins(root)).filter(p=>p.type==='local').map(p=>[p.id,p.version]));
  return {archives:entries.map(e=>({...e,installedVersion:installed.get(e.id)??null})),rejected,overflow,limit:MAX_ARCHIVES};
}
function storedName(manifest,digest){return manifest.id+'-'+manifest.version.replace(/[^A-Za-z0-9.-]/g,'-').replace(/\.{2,}/g,'-')+'-'+digest+'.zip';}
export async function archivePlugin(root,input){
  const {manifest,files}=validatePluginPackage(input);
  const bytes=input.kind==='zip'?Buffer.from(input.data,'base64'):createZip(files,{compress:true});
  if(bytes.length>MAX_ZIP)throw error('ZIP exceeds 2 MiB');
  // Revalidate generated ZIPs exactly as imported.
  const digest=hash(bytes),name=storedName(manifest,digest);
  const archive=describe(name,bytes);
  const {dir,entries,count}=await scan(root);
  const existing=entries.find(e=>e.sha256===digest);
  // Deduplication is an import outcome, so confirm the stored bytes even
  // if its descriptor came from the inexpensive listing cache.
  if(existing)return (await getLibraryArchive(root,existing.file,digest)).archive;
  if(count>=MAX_ARCHIVES)throw error('Plugin library is full (64 ZIP archives)',409);
  const path=join(dir,name);let handle,complete=false;
  try{
    // An exclusive create, unlike a check followed by rename(), cannot
    // overwrite a manually placed/racing archive on user storage.
    try{handle=await open(path,'wx',0o600);}catch(e){if(e.code==='EEXIST')throw error('Archive filename already exists',409);throw e;}
    await handle.writeFile(bytes);complete=true;
  }finally{if(handle){await handle.close();if(!complete)await rm(path,{force:true});}}
  return archive;
}
export async function getLibraryArchive(root,name,digest){
  const bytes=await readArchive(await directory(root),name);
  const archive=describe(name,bytes);
  if(digest!==undefined&&digest!==archive.sha256)throw error('Archive has changed; refresh the library',409);
  return {archive,bytes};
}
export async function installLibraryArchive(root,name,digest){
  if(!/^[a-f0-9]{64}$/.test(digest??''))throw error('Review the archive before installing');
  const {bytes}=await getLibraryArchive(root,name,digest);
  return installPlugin(root,inputFor(bytes));
}
export async function removeLibraryArchive(root,name,digest){
  if(!/^[a-f0-9]{64}$/.test(digest??''))throw error('Review the archive before deleting');
  if(!filenameOk(name))throw error('Invalid archive filename');
  const path=join(await directory(root),name),before=await lstat(path).catch(()=>null);
  await getLibraryArchive(root,name,digest);
  const after=await lstat(path).catch(()=>null);
  if(!before||!after||!after.isFile()||after.isSymbolicLink()||before.ino!==after.ino||before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs)throw error('Archive has changed; refresh the library',409);
  await rm(path);
  return {deleted:true};
}
export async function backupLibrary(root){
  const {entries,dir}=await scan(root);
  const files=[];
  for(const entry of entries){
    const bytes=await readArchive(dir,entry.file);
    if(hash(bytes)!==entry.sha256)throw error('Archive has changed; refresh the library',409);
    // Use safe names, independent of manually supplied filenames.
    files.push({path:storedName(entry,entry.sha256),bytes});
  }
  const unique=[...new Map(files.map(f=>[f.path,f])).values()];
  return createZip(unique);
}

// Cheap filesystem fingerprint for changes made via a file manager or another tab.
// Archive validation remains in the snapshot endpoint; no ZIPs are read by this probe.
export async function pluginLibraryRevision(root){
  const dir=await directory(root);
  const files=(await readdir(dir,{withFileTypes:true})).filter(e=>/\.zip$/i.test(e.name)).sort((a,b)=>a.name.localeCompare(b.name));
  const stamps=[];
  for(const e of files.slice(0,MAX_ARCHIVES)){
    const stat=await statArchive(join(dir,e.name)).catch(()=>null);
    stamps.push([e.name,statStamp(stat)]);
  }
  return hash(JSON.stringify([files.length,stamps]));
}
