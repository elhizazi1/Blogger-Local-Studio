// Sequential snapshot history and compact line diff for the active template XML.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, lstat, realpath, open, writeFile, readdir, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const MAX_SNAPSHOTS = 20;
const SNAPSHOT_NAME = /^(\d{13})-([a-z]+)-([a-f0-9]{10})\.xml$/;
const MAX_XML_BYTES=5*1024*1024;
async function safeDirectory(directory,create=false){
  if(create)await mkdir(directory,{recursive:true,mode:0o700});
  const st=await lstat(directory);
  if(!st.isDirectory()||st.isSymbolicLink()||await realpath(directory)!==resolve(directory))throw Object.assign(new Error('Unsafe recovery directory'),{status:409});
}
export async function readRecoveryXml(file){
  const st=await lstat(file);
  if(!st.isFile()||st.isSymbolicLink()||st.size>MAX_XML_BYTES||await realpath(file)!==resolve(file))throw Object.assign(new Error('Unsafe recovery file'),{status:409});
  const handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
    const now=await handle.stat();
    if(!now.isFile()||now.size>MAX_XML_BYTES)throw Object.assign(new Error('Unsafe recovery file'),{status:409});
    // Read bounded bytes even if another editor extends the file concurrently.
    const bytes=Buffer.alloc(now.size+1);let n=0;
    while(n<bytes.length){const {bytesRead}=await handle.read(bytes,n,bytes.length-n,n);if(!bytesRead)break;n+=bytesRead;}
    if(n!==now.size)throw Object.assign(new Error('Recovery file changed while reading'),{status:409});
    return bytes.subarray(0,n).toString('utf8');
  }finally{await handle.close();}
}
export async function hasRecoveryXml(file){
  try{const st=await lstat(file);return st.isFile()&&!st.isSymbolicLink()&&st.size<=MAX_XML_BYTES&&await realpath(file)===resolve(file);}
  catch{return false;}
}
const snapshotFiles=async dir=>(await readdir(dir,{withFileTypes:true})).filter(e=>e.isFile()&&!e.isSymbolicLink()&&SNAPSHOT_NAME.test(e.name)).map(e=>e.name);


export async function recordSnapshot(historyDir, xml, reason = 'edit') {
  if (typeof xml !== 'string' || !xml.length || Buffer.byteLength(xml)>MAX_XML_BYTES) return null;
  const safeReason = /^[a-z]+$/.test(reason) ? reason : 'edit';
  const hash = createHash('sha256').update(xml).digest('hex').slice(0, 10);
  await safeDirectory(historyDir,true);
  const existing = (await snapshotFiles(historyDir)).sort().reverse();
  if (existing[0] && existing[0].endsWith(`-${hash}.xml`)) {
    return { id: existing[0].slice(0, -4), reason: safeReason, hash, bytes: Buffer.byteLength(xml), deduplicated: true };
  }
  const filename = `${String(Date.now()).padStart(13, '0')}-${safeReason}-${hash}.xml`;
  await writeFile(join(historyDir, filename), xml, { flag: 'wx', mode: 0o600 });
  const updated = (await snapshotFiles(historyDir)).sort();
  while (updated.length > MAX_SNAPSHOTS) {
    const oldest = updated.shift();
    await unlink(join(historyDir, oldest)).catch(() => {});
  }
  return { id: filename.slice(0, -4), reason: safeReason, hash, bytes: Buffer.byteLength(xml), deduplicated: false };
}

export async function listSnapshots(historyDir) {
  let files;try{await safeDirectory(historyDir);files=(await snapshotFiles(historyDir)).sort().reverse();}catch{return [];}
  return files.map(name => {
    const match = SNAPSHOT_NAME.exec(name);
    return { id: name.slice(0, -4), timestamp: Number(match[1]), iso: new Date(Number(match[1])).toISOString(), reason: match[2], hash: match[3] };
  });
}

export async function readSnapshot(historyDir, id) {
  if (typeof id !== 'string' || !SNAPSHOT_NAME.test(`${id}.xml`)) return null;
  try { await safeDirectory(historyDir);return await readRecoveryXml(join(historyDir,`${id}.xml`)); }
  catch { return null; }
}

// Lightweight line-oriented diff summary (no external deps, bounded output).
export function diffLines(before, after, maxChanges = 120) {
  const a = String(before ?? '').split(/\r?\n/);
  const b = String(after ?? '').split(/\r?\n/);
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < a.length - prefix && suffix < b.length - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
  const aMid = a.slice(prefix, a.length - suffix);
  const bMid = b.slice(prefix, b.length - suffix);
  const hunks = [];
  let added = 0, removed = 0;
  const maxLen = Math.max(aMid.length, bMid.length);
  for (let i = 0; i < maxLen; i++) {
    const left = i < aMid.length ? aMid[i] : undefined;
    const right = i < bMid.length ? bMid[i] : undefined;
    if (left === right) continue;
    if (left !== undefined) {
      removed++;
      if (hunks.length < maxChanges) hunks.push({ type: 'remove', line: prefix + i + 1, text: left.slice(0, 240) });
    }
    if (right !== undefined) {
      added++;
      if (hunks.length < maxChanges) hunks.push({ type: 'add', line: prefix + i + 1, text: right.slice(0, 240) });
    }
  }
  return { added, removed, identical: before === after, truncated: added + removed > maxChanges, hunks };
}
