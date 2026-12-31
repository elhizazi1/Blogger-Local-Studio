// Limited offline ZIP reader for plugin packages. No shell extraction or dependencies.
import { inflateRawSync, deflateRawSync } from 'node:zlib';
const MAX_ZIP = 2*1024*1024, MAX_TOTAL = 3*1024*1024, MAX_FILES = 32;
const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const safePath = name => typeof name === 'string' && name.length <= 160 &&
  /^[A-Za-z0-9][A-Za-z0-9_.-]*(?:\/[A-Za-z0-9][A-Za-z0-9_.-]*)*$/.test(name) &&
  name.split('/').every(part=>part !== '.' && part !== '..' && !part.endsWith('.') && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));
const table = Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++) n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;});
function crc32(bytes){let n=0xffffffff;for(const b of bytes)n=table[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0;}
function decode64(value,max){
  if(typeof value!=='string'||value.length>Math.ceil(max/3)*4||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))fail('Invalid package data');
  const bytes=Buffer.from(value,'base64');if(bytes.length>max)fail('Package too large');return bytes;
}
function normalize(entries){
  if(!entries.length||entries.length>MAX_FILES)fail('Invalid package file count');
  let total=0;const seen=new Set();
  for(const e of entries){
    if(!safePath(e.path)||seen.has(e.path.toLowerCase()))fail('Unsafe or duplicate package path');
    seen.add(e.path.toLowerCase());total+=e.bytes.length;if(total>MAX_TOTAL)fail('Package expands beyond 3 MiB');
  }
  if(!entries.some(e=>e.path==='plugin.json')){
    const prefix=entries[0].path.split('/')[0]+'/';
    if(!entries.every(e=>e.path.startsWith(prefix)))fail('plugin.json must be at the package root');
    entries=entries.map(e=>({...e,path:e.path.slice(prefix.length)}));
  }
  if(!entries.some(e=>e.path==='plugin.json')||entries.some(e=>!safePath(e.path)))fail('plugin.json must be at the package root');
  const files=new Set(entries.map(e=>e.path.toLowerCase()));
  for(const e of entries){
    const parts=e.path.toLowerCase().split('/');
    for(let i=1;i<parts.length;i++)if(files.has(parts.slice(0,i).join('/')))fail('File and directory paths collide in plugin package');
  }
  return entries;
}
export function unpackPluginZip(zip){
  if(!Buffer.isBuffer(zip)||zip.length>MAX_ZIP||zip.length<22)fail('Invalid ZIP or ZIP exceeds 2 MiB');
  let end=-1;
  for(let i=zip.length-22;i>=Math.max(0,zip.length-65557);i--){
    if(zip.readUInt32LE(i)===0x06054b50&&i+22+zip.readUInt16LE(i+20)===zip.length){end=i;break;}
  }
  if(end<0)fail('Invalid ZIP directory');
  const count=zip.readUInt16LE(end+10), size=zip.readUInt32LE(end+12), offset=zip.readUInt32LE(end+16);
  if(zip.readUInt16LE(end+4)||zip.readUInt16LE(end+6)||zip.readUInt16LE(end+8)!==count||!count||count>MAX_FILES+16||offset+size!==end)fail('Unsupported ZIP directory');
  let p=offset,total=0;const entries=[], ranges=[], names=new Set();
  for(let i=0;i<count;i++){
    if(p+46>end||zip.readUInt32LE(p)!==0x02014b50)fail('Invalid ZIP entry');
    const flags=zip.readUInt16LE(p+8),method=zip.readUInt16LE(p+10),crc=zip.readUInt32LE(p+16),compressed=zip.readUInt32LE(p+20),uncompressed=zip.readUInt32LE(p+24);
    const n=zip.readUInt16LE(p+28),x=zip.readUInt16LE(p+30),c=zip.readUInt16LE(p+32),disk=zip.readUInt16LE(p+34),attr=zip.readUInt32LE(p+38),local=zip.readUInt32LE(p+42);
    const next=p+46+n+x+c;if(next>end||!n||disk||(flags&~0x080e)||![0,8].includes(method))fail('Unsupported ZIP entry');
    const raw=zip.subarray(p+46,p+46+n),name=raw.toString('utf8'),isDir=name.endsWith('/');
    if(!safePath(isDir?name.slice(0,-1):name)||names.has(name.toLowerCase()))fail('Unsafe or duplicate ZIP path');
    names.add(name.toLowerCase());
    const mode=(attr>>>16)&0xf000;if(mode&&mode!==(isDir?0x4000:0x8000))fail('ZIP links and special files are not allowed');
    if(local+30>offset||zip.readUInt32LE(local)!==0x04034b50||zip.readUInt16LE(local+6)!==flags||zip.readUInt16LE(local+8)!==method)fail('Invalid local ZIP header');
    const ln=zip.readUInt16LE(local+26),lx=zip.readUInt16LE(local+28),start=local+30+ln+lx,stop=start+compressed;
    if(start>offset||stop>offset||!zip.subarray(local+30,local+30+ln).equals(raw))fail('ZIP header mismatch');
    if(!(flags&8)&&(zip.readUInt32LE(local+14)!==crc||zip.readUInt32LE(local+18)!==compressed||zip.readUInt32LE(local+22)!==uncompressed))fail('ZIP size mismatch');
    if(ranges.some(([a,b])=>local<b&&stop>a))fail('Overlapping ZIP entries');ranges.push([local,stop]);
    if(isDir){
      if(uncompressed||crc||compressed>64)fail('Invalid ZIP directory entry');
      if(compressed){try{if(method!==8||inflateRawSync(zip.subarray(start,stop),{maxOutputLength:1}).length)fail('Invalid ZIP directory entry');}catch{fail('Invalid ZIP directory entry');}}
    }
    else {
      total+=uncompressed;if(total>MAX_TOTAL)fail('Package expands beyond 3 MiB');
      let bytes;try{bytes=method===0?zip.subarray(start,stop):inflateRawSync(zip.subarray(start,stop),{maxOutputLength:Math.max(1,uncompressed)});}catch{fail('Invalid compressed ZIP entry');}
      if(bytes.length!==uncompressed||crc32(bytes)!==crc)fail('ZIP checksum mismatch');
      entries.push({path:name,bytes});
    }
    p=next;
  }
  if(p!==end)fail('Invalid ZIP directory size');return normalize(entries);
}
export function readPluginPackage(input){
  if(input?.kind==='zip')return unpackPluginZip(decode64(input.data,MAX_ZIP));
  if(input?.kind==='folder'&&Array.isArray(input.files)&&input.files.length<=MAX_FILES)
    return normalize(input.files.map(file=>({path:file?.path,bytes:decode64(file?.data,MAX_TOTAL)})));
  fail('Choose a ZIP or plugin folder');
}
export { safePath };

// Build a portable ZIP with original file bytes, including nested ZIP backups.
export function createZip(entries,{compress=false}={}){
  const chunks=[],central=[];let offset=0,centralSize=0;
  if(entries.length>65535)fail('Too many ZIP entries');
  for(const {path,bytes} of entries){
    if(!safePath(path))fail('Unsafe ZIP output path');
    const name=Buffer.from(path),crc=crc32(bytes),data=compress?deflateRawSync(bytes):bytes,method=compress?8:0;
    const local=Buffer.alloc(30),header=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(method,8);local.writeUInt16LE(33,12);
    local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(bytes.length,22);local.writeUInt16LE(name.length,26);
    header.writeUInt32LE(0x02014b50);header.writeUInt16LE(20,4);header.writeUInt16LE(20,6);header.writeUInt16LE(method,10);header.writeUInt16LE(33,14);
    header.writeUInt32LE(crc,16);header.writeUInt32LE(data.length,20);header.writeUInt32LE(bytes.length,24);header.writeUInt16LE(name.length,28);header.writeUInt32LE(offset,42);
    chunks.push(local,name,data);central.push(header,name);offset+=local.length+name.length+data.length;centralSize+=header.length+name.length;
  }
  const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(centralSize,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...chunks,...central,end]);
}
