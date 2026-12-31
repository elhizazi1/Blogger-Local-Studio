import { stat } from 'node:fs/promises';
import { join } from 'node:path';

export const fileAsset = /^\/__studio\/assets\/([a-f0-9]{20}\.(?:jpg|png|gif|webp|svg|avif))$/;
export const placeholderAsset = /^\/__studio\/placeholder\/(?:[sw]\d{1,5}(?:-(?:[a-z]\d{0,5}|rw)){0,5}\/)?(\d{1,3})(?:\.svg)?$/;
const cacheAsset=/^\/__studio\/cache\/([a-f0-9]{64})$/;
const vendorAsset='/__studio/vendor/jquery-3.7.0.min.js';
const maxRows=180, maxChars=3_000_000;
const tokens=/<!--[\s\S]*?(?:-->|$)|<(script|style|textarea|title|template|noscript)\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)(?:<\/\1\s*>|$)|<([a-z][\w:-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const attribute=/([^\s"'=<>`/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const decode=value=>value.replace(/&(amp|quot|apos|lt|gt|#\d{1,7}|#x[\da-f]{1,6});/gi,(whole,raw)=>{
  const key=raw.toLowerCase();
  if(key[0]!=='#')return {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'}[key];
  const number=key[1]==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
  return number&&number<=0x10ffff?String.fromCodePoint(number):whole;
});
const files=async path=>await stat(path).then(info=>info.isFile(),()=>false);
const stylesheetType=value=>/\.(?:woff2?|ttf|otf|eot)(?:[?#]|$)/i.test(value)?'font':
  /\.css(?:[?#]|$)/i.test(value)?'style':'image';
const kinds=new Map([['image','image'],['font','font'],['style','style'],['script','script'],['audio','media'],['video','media'],['track','media']]);
const asKind=value=>kinds.get(value)||'other';
const executable=type=>!type||/^(?:module|(?:application|text)\/(?:x-)?(?:java|ecma)script(?:[;\s].*)?)$/i.test(type);
const display=url=>(url.origin+url.pathname+(url.search?'?…':'')).slice(0,700);
const safeHref=(raw,page)=>{
  try {const url=new URL(raw.trim(),page);return /^https?:$/.test(url.protocol)?url:null;}catch{return null;}
};

export async function inspectResources(html,{root,engineRoot=root,page,assets,scriptNotes=[]}){
  const origins=new Map();
  const rewritten=assets.rewrite(html.slice(0,maxChars),{register:false,onMap:(id,asset)=>origins.set(id,asset)}).document;
  const items=[],seen=new Set();
  let truncated=html.length>maxChars;
  const add=(kind,raw,hint=false)=>{
    if(typeof raw!=='string')return;
    const value=raw.trim();
    if(!value||value.startsWith('#'))return;
    if(items.length>=maxRows){truncated=true;return;}
    const key=kind+'|'+(hint?'hint|':'')+(/^data:/i.test(value)?'inline':value.slice(0,1800));
    if(seen.has(key))return;
    seen.add(key);
    items.push({kind,value:value.slice(0,1800),hint});
  };
  const css=text=>{
    const content=text.replace(/\/\*[\s\S]*?(?:\*\/|$)/g,'');
    for(const m of content.matchAll(/@import\s+(?:url\(\s*)?(?:"([^"]+)"|'([^']+)'|([^\s;)'"]+))/gi))add('style',m[1]??m[2]??m[3]);
    for(const m of content.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)'"]+))\s*\)/gi)){
      const value=m[1]??m[2]??m[3];
      if(!/@import\s*$/i.test(content.slice(Math.max(0,m.index-20),m.index)))add(stylesheetType(value),value);
    }
  };
  const srcset=(value,hint)=>{
    // A data URL contains commas. Read the URL up to whitespace before skipping
    // its descriptor; ordinary URLs also stop at a candidate separator.
    let index=0;
    while(index<value.length){
      while(/[\s,]/.test(value[index]||'')&&index<value.length)index++;
      const start=index,data=value.slice(index,index+5).toLowerCase()==='data:';
      while(index<value.length&&!(data?/\s/:/[\s,]/).test(value[index]))index++;
      const candidate=value.slice(start,index);
      add('image',candidate.replace(/,$/,'') ,hint);
      if(data&&candidate.endsWith(','))continue;
      while(index<value.length&&value[index]!==',')index++;
      if(value[index]===',')index++;
    }
  };
  for(const token of rewritten.matchAll(tokens)){
    if(items.length>=maxRows){truncated=true;break;}
    const tag=(token[1]||token[4]||'').toLowerCase();
    if(!tag||['template','textarea','title','noscript'].includes(tag))continue;
    const attrs=Object.create(null);
    for(const m of (token[2]??token[5]??'').matchAll(attribute)){
      const name=m[1].toLowerCase();
      if(!(name in attrs))attrs[name]=decode(m[2]??m[3]??m[4]??'');
    }
    if(attrs.style)css(attrs.style);
    if(tag==='style')css(token[3]||'');
    if(tag==='script'&&executable(attrs.type?.trim()))add('script',attrs.src);
    if(tag==='img'||tag==='image'||tag==='source'){
      add(tag==='source'&&!attrs.srcset&&!attrs.type?.startsWith('image/')?'media':'image',attrs.src||attrs.href||attrs['xlink:href']);
      if(attrs.srcset)srcset(attrs.srcset,false);
      add('image',attrs['data-src'],true);
      if(attrs['data-srcset'])srcset(attrs['data-srcset'],true);
    }
    if(['audio','video','track','embed'].includes(tag))add('media',attrs.src);
    if(tag==='video')add('image',attrs.poster);
    if(tag==='object')add('media',attrs.data);
    if(tag==='iframe')add('frame',attrs.src);
    if(tag==='link'){
      const rel=(attrs.rel||'').toLowerCase().split(/\s+/);
      if(rel.includes('stylesheet'))add('style',attrs.href);
      else if(rel.some(x=>x==='icon'||x==='apple-touch-icon'))add('image',attrs.href);
      else if(rel.includes('preload')||rel.includes('modulepreload'))add(rel.includes('modulepreload')?'script':asKind(attrs.as?.toLowerCase()),attrs.href);
    }
  }
  const inspect=async({kind,value,hint})=>{
    const url=safeHref(value,page);
    const row=(state,reference)=>({kind,state,reference,...(hint?{hint:true}:{})});
    if(kind==='frame')return row('blocked',url?display(url):'');
    if(/^data:/i.test(value))return row('inline','');
    if(!url)return row('unverified','');
    const ref=url.origin===page.origin?url.pathname+(url.search?'?…':''):display(url);
    if(url.username||url.password)return row('unverified',ref);
    if(url.origin!==page.origin)return row('remote',ref);
    const cache=cacheAsset.exec(url.pathname);
    if(cache){
      const origin=origins.get(cache[1]);
      const cached=await assets.hasLocal(cache[1]);
      return {...row(cached?'cached':origin?'remote':'missing',origin?.url||ref),kind:origin?.kind||kind};
    }
    const local=fileAsset.exec(url.pathname);
    if(local)return row(await files(join(root,'fixtures/data/assets',local[1]))?'local':'missing',ref);
    if(placeholderAsset.test(url.pathname))return row('local',ref);
    if(url.pathname===vendorAsset)return row(await files(join(engineRoot,'apps/vendor/jquery-3.7.0.min.js'))?'local':'missing',ref);
    if(kind==='script'&&/^\/feeds\/posts\/(?:default|summary)(?:\/-\/[^/]+(?:\/[^/]+)*)?\/?$/.test(url.pathname)){
      const callback=url.searchParams.get('callback');
      return row(url.searchParams.get('alt')==='json-in-script'&&/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(callback||'')?'local':'missing',ref);
    }
    return row('missing',ref);
  };
  const rows=[];
  for(let i=0;i<items.length;i+=8)rows.push(...await Promise.all(items.slice(i,i+8).map(inspect)));
  const notes=new Set();
  for(const note of scriptNotes){
    const url=note.src&&safeHref(note.src,page);
    const source=url?display(url):'';
    const key=note.outcome+'|'+note.location?.line+'|'+note.location?.column+'|'+source;
    if(notes.has(key))continue;
    if(rows.length>=maxRows){truncated=true;break;}
    notes.add(key);
    rows.push({kind:'script',state:'blocked',reference:source,reason:note.outcome,
      ...(note.location?{line:note.location.line,column:note.location.column}:{})});
  }
  const priority=['missing','blocked','remote','unverified','local','cached','inline'];
  rows.sort((a,b)=>priority.indexOf(a.state)-priority.indexOf(b.state));
  const counts=Object.fromEntries(priority.map(key=>[key,rows.filter(row=>row.state===key).length]));
  return {rows,counts,truncated};
}
