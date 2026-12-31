import { access, lstat, mkdir, open, readFile, readdir, realpath, unlink } from 'node:fs/promises';
import { constants } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

export const PACK_FORMAT='bls-language-pack-v1';
const MAX_BYTES=2*1024*1024, MAX_STRING=4000, CODE=/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/;
const err=(message,status=400)=>Object.assign(new Error(message),{status});
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const safeString=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069\uFFFD]/u.test(v);
const safeName=v=>safeString(v,80)&&!/[<>\r\n\t]/.test(v);
const placeholders=v=>(v.match(/\{\d+\}/g)||[]).sort().join('|');
const sameCode=(a,b)=>a.toLowerCase()===b.toLowerCase();
const statOrNull=path=>lstat(path).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
const unavailable=()=>err('Language pack storage is unavailable or unsafe.');
async function validateDirectory(path,{create=false,privateOnly=false}={}){
  try{
    const parent=dirname(path);
    if(await realpath(parent)!==parent)throw unavailable();
    if(create)await mkdir(path,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
    const st=await statOrNull(path);
    if(!st)return false;
    if(st.isSymbolicLink()||!st.isDirectory()||await realpath(path)!==path)throw unavailable();
    if(process.getuid&&st.uid!==process.getuid())throw unavailable();
    if(privateOnly&&process.platform!=='win32'&&(st.mode&0o077))throw unavailable();
    await access(path,constants.R_OK|constants.W_OK);
    return true;
  }catch{throw unavailable();}
}
async function readSafe(file){
  const prior=await statOrNull(file);
  if(!prior||!prior.isFile()||prior.isSymbolicLink()||prior.size>MAX_BYTES||prior.nlink!==1)return null;
  let h;
  try{
    h=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
    const st=await h.stat();
    if(!st.isFile()||st.ino!==prior.ino||st.dev!==prior.dev||st.size>MAX_BYTES||st.nlink!==1)return null;
    const data=Buffer.alloc(st.size+1);let pos=0;
    while(pos<data.length){const {bytesRead}=await h.read(data,pos,data.length-pos,pos);if(!bytesRead)break;pos+=bytesRead;}
    if(pos!==st.size)return null;
    return JSON.parse(data.subarray(0,pos).toString('utf8'));
  }catch{return null;}finally{await h?.close();}
}

export function validateLanguagePack(pack,{source,english,reserved=[]}){
  const entries=source.strings||{}, ref=english.strings||{}, keys=Object.keys(entries), meta=object(pack?.meta)?pack.meta:{};
  const issues=[];
  if(!object(pack)||pack.format!==PACK_FORMAT)issues.push('format');
  if(object(pack)&&Object.keys(pack).some(k=>!['format','meta','strings','reference'].includes(k)))issues.push('fields');
  if(!object(pack?.meta)||Object.keys(meta).some(k=>!['code','name','nativeName','dir'].includes(k)))issues.push('meta');
  if(typeof meta.code!=='string'||!CODE.test(meta.code)||meta.code!==meta.code.toLowerCase())issues.push('code');
  else if(reserved.some(c=>sameCode(c,meta.code)))issues.push('reserved');
  if(!safeName(meta.name))issues.push('name');
  if(!safeName(meta.nativeName))issues.push('nativeName');
  if(!['rtl','ltr'].includes(meta.dir))issues.push('dir');
  const translations=object(pack?.strings)?pack.strings:{};
  if(!object(pack?.strings))issues.push('strings');
  const missing=[],invalid=[],unknown=Object.keys(translations).filter(k=>!own(entries,k)),unchanged=[];
  const duplicates=new Map();
  for(const key of keys){
    if(!own(translations,key)||typeof translations[key]==='string'&&!translations[key].trim()){missing.push(key);continue;}
    const val=translations[key],en=ref[key];
    if(!safeString(val,MAX_STRING)||typeof en!=='string'||placeholders(val)!==placeholders(en)){invalid.push(key);continue;}
    const previous=duplicates.get(entries[key]);
    if(previous!==undefined&&previous!==val){invalid.push(key);continue;}
    duplicates.set(entries[key],val);
    if(val.trim()===en.trim())unchanged.push(key);
  }
  const valid=keys.length-missing.length-invalid.length;
  return {ok:issues.length===0&&missing.length===0&&invalid.length===0&&unknown.length===0,total:keys.length,valid,missing,invalid,unknown,unchanged,issues,
    meta:{code:typeof meta.code==='string'&&CODE.test(meta.code)?meta.code:'',name:safeName(meta.name)?meta.name:'',nativeName:safeName(meta.nativeName)?meta.nativeName:'',dir:['rtl','ltr'].includes(meta.dir)?meta.dir:'ltr'}};
}

export async function createLanguagePackStore({root,engineRoot,authDirectory,listBuiltins}){
  // The CLI's private config directory is a sibling of auth. For direct server
  // callers and unavailable HOME, keep language data in the project's state.
  let storage=null,scope='unavailable',privateOnly=false;
  const fallback=resolve(root,'.bls-locales');
  const privatePath=authDirectory&&basename(authDirectory)==='auth'?resolve(dirname(authDirectory),'locales'):null;
  if(privatePath)try{
    const parent=dirname(privatePath),st=await lstat(parent);
    if(st.isSymbolicLink()||(process.getuid&&st.uid!==process.getuid())||(process.platform!=='win32'&&(st.mode&0o077)))throw unavailable();
    await validateDirectory(privatePath,{create:true,privateOnly:true});storage=privatePath;scope='user';privateOnly=true;
  }catch{}
  if(!storage)try{await validateDirectory(fallback,{create:true});storage=fallback;scope='project';}catch{}
  const builtins=async()=>listBuiltins(engineRoot);
  const context=async()=>{
    const catalog=await builtins();
    const english=JSON.parse(await readFile(join(engineRoot,'locales/en.json'),'utf8'));
    return {catalog,source:catalog.source,english,reserved:['ar','en',...catalog.languages.map(x=>x.code)]};
  };
  const available=async()=>{if(!storage||!(await validateDirectory(storage,{privateOnly})))throw unavailable();};
  const list=async()=>{
    const ctx=await context(),packs=[],seen=new Set(ctx.reserved.map(s=>s.toLowerCase()));
    try{await available();}catch{return {packs,scope:'unavailable'};}
    for(const name of (await readdir(storage)).sort()){
      const code=name.slice(0,-5);if(!name.endsWith('.json')||!CODE.test(code)||seen.has(code.toLowerCase()))continue;
      const pack=await readSafe(join(storage,name));if(!pack)continue;
      const report=validateLanguagePack(pack,ctx);
      if(report.meta.code!==code)continue;
      packs.push({code,...report.meta,complete:report.ok,total:report.total,valid:report.valid});
      seen.add(code.toLowerCase());
    }
    return {packs,scope};
  };
  return {
    async catalog(){const ctx=await context(),{packs}=await list();return {...ctx.catalog,languages:[...ctx.catalog.languages,...packs.filter(p=>p.complete).map(({code,name,nativeName,dir})=>({code,name,nativeName,dir}))]};},
    list,
    async locale(code){const ctx=await context();if(ctx.catalog.languages.some(l=>l.code===code))return JSON.parse(await readFile(join(engineRoot,'locales',code+'.json'),'utf8'));
      if(!CODE.test(code))throw err('Unknown language',404);
      await available();const pack=await readSafe(join(storage,code+'.json'));
      if(!pack||pack.meta?.code!==code||!validateLanguagePack(pack,ctx).ok)throw err('Unknown language',404);
      return {meta:pack.meta,strings:pack.strings};
    },
    async exported(code){
      if(typeof code!=='string'||!CODE.test(code))throw err('Unknown language',404);
      await available();const ctx=await context(),pack=await readSafe(join(storage,code+'.json'));
      if(ctx.reserved.some(c=>sameCode(c,code))||!pack||pack.meta?.code!==code||pack.format!==PACK_FORMAT||!object(pack.strings))throw err('Unknown language',404);
      return {format:PACK_FORMAT,meta:pack.meta,strings:pack.strings};
    },
    async template(){const ctx=await context();return {format:PACK_FORMAT,meta:{code:'',name:'',nativeName:'',dir:'ltr'},strings:Object.fromEntries(Object.keys(ctx.source.strings).map(key=>[key,''])),reference:{language:'en',strings:ctx.english.strings}};},
    async inspect(pack){const ctx=await context();let installed=[];try{await available();installed=(await readdir(storage)).filter(n=>n.endsWith('.json')).map(n=>n.slice(0,-5));}catch{}
      return validateLanguagePack(pack,{...ctx,reserved:[...ctx.reserved,...installed]});},
    async install(pack,confirmed){
      if(confirmed!==true)throw err('Language pack installation requires confirmation.');
      await available();
      const report=await this.inspect(pack);if(!report.ok)throw err('Language pack is incomplete or invalid.',422);
      const {meta}=report, file=join(storage,meta.code+'.json'),payload=JSON.stringify({format:PACK_FORMAT,meta,strings:pack.strings},null,2)+'\n';
      if(Buffer.byteLength(payload)>MAX_BYTES)throw err('Language pack exceeds the size limit.',413);
      // Exclusive creation prevents replacing built-ins, existing packs or links.
      // Use canonical lowercase filenames only for conflict detection, preserving
      // the submitted spelling for backwards-compatible locale resolution.
      let handle,created=false;
      try{
        handle=await open(file,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|(constants.O_NOFOLLOW||0),0o600);created=true;
        await handle.writeFile(payload,'utf8');await handle.sync();await handle.close();handle=null;
      }catch(e){if(created)await unlink(file).catch(()=>{});throw e.code==='EEXIST'?err('A language with this code already exists.',409):unavailable();}
      finally{await handle?.close();}
      return {ok:true,meta};
    },
    async remove(code,confirmed){
      if(confirmed!==true)throw err('Language pack removal requires confirmation.');
      await available();const ctx=await context();
      if(typeof code!=='string'||!CODE.test(code)||ctx.reserved.some(c=>sameCode(c,code)))throw err('Built-in languages cannot be removed.',403);
      const file=join(storage,code+'.json'),st=await statOrNull(file);
      if(!st||!st.isFile()||st.isSymbolicLink()||st.nlink!==1)throw err('Unknown language',404);
      await unlink(file);return {ok:true};
    }
  };
}
