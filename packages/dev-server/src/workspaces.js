// Isolated local multi-project workspaces inside .bls-workspaces/ with active workspace auto-sync.
import { mkdir, readFile, writeFile, readdir, rm, lstat, realpath, rename } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';

const WORKSPACE_ID = /^[a-z0-9][a-z0-9_-]{0,47}$/;

function validateId(id) {
  if (typeof id !== 'string' || !WORKSPACE_ID.test(id)) {
    throw Object.assign(new Error('Invalid workspace id (use lowercase letters, digits, - or _)'), { status: 400 });
  }
  return id;
}

async function realDirectory(path,create=false){
  if(create)await mkdir(path,{recursive:true,mode:0o700});
  const st=await lstat(path);
  if(!st.isDirectory()||st.isSymbolicLink()||await realpath(path)!==resolve(path))throw Object.assign(new Error('Unsafe workspace directory'),{status:400});
}
async function regularFile(path){
  const st=await lstat(path);
  if(!st.isFile()||st.isSymbolicLink()||await realpath(path)!==resolve(path))throw Object.assign(new Error('Unsafe workspace file'),{status:400});
  return st;
}
async function readWorkspaceFile(path){await regularFile(path);return readFile(path,'utf8');}
async function atomicWrite(path,contents){
  const temp=path+'.'+randomUUID()+'.tmp';
  try{await writeFile(temp,contents,{flag:'wx',mode:0o600});await rename(temp,path);}
  finally{await rm(temp,{force:true}).catch(()=>{});}
}
export async function getActiveWorkspaceId(workspacesDir) {
  try {
    await realDirectory(workspacesDir);
    const raw = JSON.parse(await readWorkspaceFile(join(workspacesDir,'active.json')));
    return WORKSPACE_ID.test(raw?.id || '') ? raw.id : null;
  } catch { return null; }
}

export async function setActiveWorkspaceId(workspacesDir, id) {
  await realDirectory(workspacesDir,true);
  const safeId = id ? validateId(id) : null;
  await atomicWrite(join(workspacesDir,'active.json'),JSON.stringify({id:safeId,updatedAt:new Date().toISOString()},null,2)+'\n');
  return safeId;
}

export async function listWorkspaces(workspacesDir) {
  await realDirectory(workspacesDir,true);
  const activeId = await getActiveWorkspaceId(workspacesDir);
  const entries = await readdir(workspacesDir, { withFileTypes: true }).catch(() => []);
  const result = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !WORKSPACE_ID.test(entry.name)) continue;
    const dir = join(workspacesDir, entry.name);
    try {
      await realDirectory(dir);
      const meta = JSON.parse(await readWorkspaceFile(join(dir,'meta.json')));
      if(meta.id!==entry.name)continue;
      const info = await regularFile(join(dir,'theme.xml'));
      await regularFile(join(dir,'blog.json'));
      result.push({ id: entry.name, name: String(meta.name || entry.name), active: entry.name === activeId, updatedAt: meta.updatedAt || info.mtime.toISOString(), bytes: info.size });
    } catch { /* skip incomplete workspace dir */ }
  }
  return result.sort((a, b) => a.name.localeCompare(b.name));
}

export async function createWorkspace(workspacesDir, { id, name, xml, database }) {
  const safeId = validateId(id);
  const label = typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : safeId;
  const dir = join(workspacesDir, safeId);
  // Creating a workspace from the current blog must never overwrite a saved
  // project. The non-recursive mkdir also prevents concurrent duplicate IDs.
  await realDirectory(workspacesDir,true);
  try { await mkdir(dir, { mode: 0o700 }); }
  catch (error) {
    if (error.code === 'EEXIST') throw Object.assign(new Error('A workspace with this ID already exists'), { status: 409 });
    throw error;
  }
  const meta = { id: safeId, name: label, updatedAt: new Date().toISOString() };
  try {
    await atomicWrite(join(dir,'theme.xml'),String(xml||''));
    await atomicWrite(join(dir,'blog.json'),JSON.stringify(database||{blog:{title:label},posts:[],pages:[],comments:[]},null,2)+'\n');
    await atomicWrite(join(dir,'meta.json'),JSON.stringify(meta,null,2)+'\n');
    return meta;
  }catch(error){await rm(dir,{recursive:true,force:true}).catch(()=>{});throw error;}
}

export async function syncActiveWorkspace(workspacesDir, { xml, database } = {}) {
  const activeId = await getActiveWorkspaceId(workspacesDir);
  if (!activeId) return null;
  const dir = join(workspacesDir, activeId);
  try {
    await realDirectory(dir);
    const meta=JSON.parse(await readWorkspaceFile(join(dir,'meta.json')));
    if(meta.id!==activeId)throw new Error('Workspace ID mismatch');
    if(xml!==undefined){await regularFile(join(dir,'theme.xml'));await atomicWrite(join(dir,'theme.xml'),String(xml));}
    if(database!==undefined){await regularFile(join(dir,'blog.json'));await atomicWrite(join(dir,'blog.json'),JSON.stringify(database,null,2)+'\n');}
    meta.updatedAt=new Date().toISOString();
    await atomicWrite(join(dir,'meta.json'),JSON.stringify(meta,null,2)+'\n');
    return activeId;
  } catch { return null; }
}

export async function readWorkspace(workspacesDir, id) {
  const safeId = validateId(id);
  const dir = join(workspacesDir, safeId);
  await realDirectory(workspacesDir);await realDirectory(dir);
  const [xml,rawDb,rawMeta]=await Promise.all(['theme.xml','blog.json','meta.json'].map(name=>readWorkspaceFile(join(dir,name))));
  const meta=JSON.parse(rawMeta),database=JSON.parse(rawDb);
  if(meta.id!==safeId||!database||typeof database.blog!=='object'||!Array.isArray(database.posts)||!Array.isArray(database.pages??[])||!Array.isArray(database.comments??[]))throw Object.assign(new Error('Invalid workspace contents'),{status:400});
  return {meta,xml,database};
}

export async function deleteWorkspace(workspacesDir, id) {
  const safeId = validateId(id);
  const activeId = await getActiveWorkspaceId(workspacesDir);
  const dir = join(workspacesDir, safeId);
  try { await realDirectory(workspacesDir);await realDirectory(dir);await regularFile(join(dir,'meta.json')); }
  catch (error) {
    if (error.code === 'ENOENT') throw Object.assign(new Error('Workspace not found'), { status: 404 });
    throw error;
  }
  await rm(dir, { recursive: true, force: false });
  // Only the saved workspace is removed. The current working theme and blog
  // files remain open; deleting an active copy simply detaches auto-sync.
  const activeDetached = activeId === safeId;
  if (activeDetached) await setActiveWorkspaceId(workspacesDir, null);
  return { id: safeId, deleted: true, activeDetached };
}
