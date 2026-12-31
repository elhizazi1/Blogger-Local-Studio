// Local preview cache for passive resources only. The URL is never accepted from a
// client request; cache IDs are registered while rendering the project's template.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';

const maxFile = 3 * 1024 * 1024;
const maxDisk = 40 * 1024 * 1024;
const maxEntries = 120;
const cacheId = /^[a-f0-9]{64}$/;

export function acceptedAsset(raw) {
  if (typeof raw !== 'string' || raw.length > 1600 || /[\s\\]/.test(raw)) return null;
  try {
    const u = new URL(raw.startsWith('//') ? 'https:' + raw : raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || u.search || u.hash) return null;
    if (u.hostname === 'fonts.gstatic.com' && /^\/s\/[a-z0-9_/-]+\.woff2$/i.test(u.pathname)) return { url:u.href, kind:'font' };
    const image = u.hostname === 'blogger.googleusercontent.com' && /^\/img\/[A-Za-z0-9_./%=-]+$/.test(u.pathname);
    const legacy = /^[1-4]\.bp\.blogspot\.com$/.test(u.hostname) && /^\/[A-Za-z0-9_./%=-]+$/.test(u.pathname);
    return image || legacy ? { url:u.href, kind:'image' } : null;
  } catch { return null; }
}

function media(bytes) {
  if (bytes.length < 12) return null;
  if (bytes.subarray(0,4).toString()==='wOF2') return 'font/woff2';
  if (bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff) return 'image/jpeg';
  if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (/^GIF8[79]a/.test(bytes.subarray(0,6).toString())) return 'image/gif';
  if (bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP') return 'image/webp';
  return null;
}

export function createAssetCache({ directory, offline=false, fetchAsset=globalThis.fetch }={}) {
  const registered=new Map(), pending=new Map(), failed=new Map();
  let writes = Promise.resolve(), active = 0;
  const ready=[];
  async function slot(){
    if(active<4){active++;return;}
    await new Promise(resolve=>ready.push(resolve));
  }
  function release(){const next=ready.shift();if(next)next();else active--;}
  async function cached(id) {
    try {
      const path=join(directory,id+'.bin');
      const info=await stat(path);
      if (info.size > maxFile) return null;
      const bytes=await readFile(path), type=media(bytes);
      return type ? { bytes,type } : null;
    } catch { return null; }
  }

  async function store(id,bytes) {
    const work=writes.then(async()=>{
      await mkdir(directory,{recursive:true,mode:0o700});
      const files=(await readdir(directory,{withFileTypes:true})).filter(e=>e.isFile() && /^[a-f0-9]{64}\.bin$/.test(e.name));
      const sorted=(await Promise.all(files.map(async({name})=>({name,...await stat(join(directory,name))})))).sort((a,b)=>a.mtimeMs-b.mtimeMs);
      let total=sorted.reduce((sum,file)=>sum+file.size,0);
      while(sorted.length>=maxEntries||total+bytes.length>maxDisk){
        const old=sorted.shift();await unlink(join(directory,old.name));total-=old.size;
      }
      const temp=join(directory,id+'.'+randomUUID()+'.tmp');
      try{await writeFile(temp,bytes,{flag:'wx',mode:0o600});await rename(temp,join(directory,id+'.bin'))}
      finally{await unlink(temp).catch(()=>{})}
    });
    writes=work.catch(()=>{});return work;
  }

  async function get(id) {
    if (!cacheId.test(id)) return null;
    if (pending.has(id)) return pending.get(id);
    const hit=await cached(id);
    if (hit) return hit;
    if (pending.has(id)) return pending.get(id);
    const asset=registered.get(id);
    if (offline||!asset||pending.size>=36||(failed.get(id)||0)>Date.now()) return null;
    const job=(async()=>{
      await slot();
      try{
        const res=await fetchAsset(asset.url,{redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(4500)});
        if (!res.body) return null;
        if (!res.ok || /(?:^|,)\s*(?:no-store|private)(?:[\s=,]|$)/i.test(res.headers.get('cache-control')||'')) {await res.body.cancel();return null;}
        const expected=res.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
        if ((asset.kind==='font' ? expected!=='font/woff2' : !/^image\/(jpeg|png|gif|webp)$/.test(expected||'')) || Number(res.headers.get('content-length'))>maxFile){
          await res.body.cancel();return null;
        }
        const chunks=[];let length=0;
        for await(const chunk of res.body){
          length+=chunk.length;
          if(length>maxFile)return null;
          chunks.push(Buffer.from(chunk));
        }
        const bytes=Buffer.concat(chunks),type=media(bytes);
        if(type!==expected)return null;
        await store(id,bytes);failed.delete(id);return {bytes,type};
      }catch{return null;}
      finally{pending.delete(id);release();}
    })();
    pending.set(id,job);
    const answer=await job;
    if(!answer){
      if(failed.size>=256) failed.delete(failed.keys().next().value);
      failed.set(id,Date.now()+30000);
    }
    return answer;
  }

  function rewrite(html,{register=true,onMap}={}) {
    const ids=new Set();
    const map=raw=>{
      const asset=acceptedAsset(raw.replace(/&amp;/g,'&'));
      if(!asset)return raw;
      const id=createHash('sha256').update(asset.url).digest('hex');
      if(ids.size>=32&&!ids.has(id))return raw;
      if(register&&!registered.has(id)){
        if(registered.size>=360) registered.delete(registered.keys().next().value);
        registered.set(id,asset);
      }
      ids.add(id);onMap?.(id,asset);return '/__studio/cache/'+id;
    };
    const css=text=>text.replace(/url\(\s*(?:"([^"]+)"|'([^']+)'|([^\s)'"]+))\s*\)/gi,(all,a,b,c)=>{
      const old=a??b??c,url=map(old);// Only upgrade the three known passive font references. Do not relax CSP.
      const safe = /^http:\/\/cdn\.statically\.io\/gh\/Spark-Template\/assest(?:@main|\/main)\/sparkfont-(?:regular|medium|bold)\.woff2$/.test(url)
        ? 'https:' + url.slice(5) : url;
      return safe===old?all:`url("${safe}")`;
    });
    // Ignore script, raw text and comments. Do not rewrite URLs mentioned in code,
    // link destinations, or data attributes. Only literal passive asset references.
    const document=html.replace(/<!--[\s\S]*?(?:-->|$)|<(script|textarea|pre|code|title)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|<style\b[^>]*>[\s\S]*?(?:<\/style\s*>|$)|<[a-z][\w:-]*\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi,(token,raw)=>{
      if(raw||token.startsWith('<!--'))return token;
      if(/^<style\b/i.test(token))return css(token);
      if(/^<link\b/i.test(token)) {
        const attr = name => new RegExp('\\s'+name+'=(["\'])(.*?)\\1','i').exec(token)?.[2] || '';
        const rel=attr('rel').toLowerCase().split(/\s+/), href=attr('href');
        // Local preview has no Blogger root icon files. Let its own favicon handler respond.
        if(rel.includes('icon') && /^\/app\/icons\/favicon(?:-(?:16x16|32x32|48x48)\.png|\.ico)$/.test(href)) return '';
        // The parser-blocking vendored script loads immediately; a remote preload is redundant.
        if(rel.includes('preload') && attr('as').toLowerCase()==='script' && /^https:\/\/code\.jquery\.com\/jquery-3\.7\.0\.min\.js(?:[?#].*)?$/.test(href)) return '';
      }
      const source=/^<(?:img|source)\b/i.test(token);
      return token.replace(/\s(src|srcset|style)=(["'])([\s\S]*?)\2/gi,(all,key,q,value)=>{
        if(key.toLowerCase()==='style')return ' '+key+'='+q+css(value).replace(/"/g,'&quot;')+q;
        if(!source)return all;
        if(key.toLowerCase()==='src')return ' '+key+'='+q+map(value)+q;
        if(value.includes('data:'))return all;
        return ' '+key+'='+q+value.replace(/(^|[\s,])((?:https:)?\/\/[^\s,]+)/g,(m,sep,url)=>sep+map(url))+q;
      });
    });
    return { document, ids:[...ids] };
  }
  async function warm(ids) {
    if(offline)return;
    // Browser requests can use the same pending work; the first homepage is prefetched without blocking Studio.
    for(let i=0;i<Math.min(ids.length,24);i+=3)await Promise.all(ids.slice(i,i+3).map(get));
  }
  const onlineFallback=id=>!offline&&cacheId.test(id)?registered.get(id)?.url:null;
  return {get,rewrite,warm,onlineFallback,hasLocal:async id=>cacheId.test(id)&&Boolean(await cached(id))};
}
