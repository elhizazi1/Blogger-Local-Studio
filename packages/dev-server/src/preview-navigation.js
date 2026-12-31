// Keep links authored in a theme inside the same local preview context.
// This only decorates existing HTTP GET links to loopback-rendered routes.
export function preservePreviewNavigation(html, requestUrl, origin, database, {rootWelcome = false} = {}) {
  if (!origin) return html;
  const carry = new Map();
  for (const [key, allowed] of [['m',['0','1']],['studioFrame',['1']],['bar',['0']],['__bls_lang',['ar','en']]]) {
    const value=requestUrl.searchParams.get(key);
    if (allowed.includes(value)) carry.set(key,value);
  }
  if (!carry.size && !rootWelcome) return html;
  const known = new Set([...(database.posts || []), ...(database.pages || [])]
    .map(item => item.url).filter(path => typeof path === 'string' && /^\/(?!\/)/.test(path))
    .map(path => path.replace(/\/$/,'') || '/'));
  const knownPageAlias = path => path.startsWith('/p/') &&
    (known.has(path+'.html') || (/\.html$/i.test(path) && known.has(path.slice(0,-5))));
  const tokens = /<!--[\s\S]*?(?:-->|$)|<(script|style|textarea|title|pre|code|template)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|<[a-z][\w:-]*\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
  const attr = /\s+([^\s"'=<>\x60/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/g;
  return html.replace(tokens,(tag,raw)=>{
    if(raw || !/^<a(?=\s|>)/i.test(tag))return tag;
    const fields = [...tag.matchAll(attr)];
    const key = m => m[1].toLowerCase();
    if (fields.some(m=>key(m)==='download')) return tag;
    const hrefs = fields.filter(m=>key(m)==='href');
    if(hrefs.length!==1)return tag;
    const hit=hrefs[0], h=hit[2]??hit[3];
    if(!h || /[\s\\]/.test(h) || !/^(?:\/(?!\/)|https?:\/\/)/i.test(h))return tag;
    const rawHref=h.replace(/&amp;/gi,'&');
    // Keep other entity-bearing URLs intact rather than guessing their destination.
    if (/&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]+);/i.test(rawHref)) return tag;
    let target;
    try{target=new URL(rawHref,origin);}catch{return tag;}
    if(target.origin!==origin || target.username || target.password || target.searchParams.has('view'))return tag;
    const route=target.pathname.replace(/\/$/,'')||'/';
    if(route!=='/' && route!=='/search' && !route.startsWith('/search/') &&
       !/^\/\d{4}(?:\/\d\d(?:\/\d\d)?)?$/.test(route) &&
       !known.has(route) && !knownPageAlias(route))return tag;
    const bare=rawHref.split('#',1)[0], fragment=rawHref.slice(bare.length);
    const extra=[...carry].filter(([k])=>!target.searchParams.has(k));
    // A link back to the bare preview homepage must bypass the CLI landing page.
    if (rootWelcome && target.pathname === '/' && !target.search && !extra.length) extra.push(['__bls_preview','1']);
    if(!extra.length)return tag;
    const separator=bare.endsWith('?')||bare.endsWith('&')?'':bare.includes('?')?'&':'?';
    const escaped=(bare+separator+new URLSearchParams(extra).toString()+fragment).replace(/&/g,'&amp;');
    const quote=hit[2]!==undefined?'"':"'";
    return tag.slice(0,hit.index)+` href=${quote}${escaped}${quote}`+tag.slice(hit.index+hit[0].length);
  });
}
