// An explicitly requested, standalone translation compatibility preview.
// No admin request handler, credentials, workspace files, or draft routes
// are mounted here. Its snapshot and listener expire independently.
import http from 'node:http';
import { realpath, lstat, open, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve, relative, isAbsolute } from 'node:path';
import { createPageScope } from '../../mock-data/src/index.js';
import { renderTemplate } from '../../blogger-runtime/src/index.js';
import { vendorAsset } from '../../blogger-runtime/src/vendor-assets.js';
import { renderLocalFeed } from './feeds.js';
import { preservePreviewNavigation } from './preview-navigation.js';
import { previewInteractions } from './preview-interactions.js';
import { installFeedTransport } from './feed-transport.js';
import { previewAffordances } from './preview-affordances.js';
import { wireLocalLoadMore } from './load-more.js';
import { fileAsset, placeholderAsset } from './resource-inspector.js';

const PUBLISHABLE_FIELDS = ['id','title','summary','snippet','body','content','url','labels','published','updated','featuredImage','thumbnail','image','imageAlt','allowComments','location','author'];
const BLOG_FIELDS = ['title','description','language','authorName','authorUrl','authorPhoto','favicon','logo','jumpLinkMessage','showAuthor','showTimestamp','timeZone','languageDirection'];
const COMMENT_FIELDS = ['id','postId','inReplyTo','author','published','updated','body'];
const AUTHOR_FIELDS = ['name','url','photo','image','avatar','displayName'];
const RESERVED_PATH = /^\/(?:__|\.|api(?:\/|$)|fixtures(?:\/|$)|packages(?:\/|$)|apps(?:\/|$)|locales(?:\/|$)|oauth(?:\/|$))/i;
const PUBLIC_ROUTE = /^\/(?:posts\/[a-z0-9]+(?:-[a-z0-9]+)*|p\/[^/]{1,400}|\d{4}\/\d{2}\/[^/]{1,400}\.html)\/?$/i;
const ARCHIVE_ROUTE = /^\/\d{4}(?:\/\d{2})?\/?$/;
const FEED_ROUTE = /^\/feeds\/(?:posts\/(?:default|summary)(?:\/-\/[^/]{1,400}(?:\/[^/]{1,400})*)?|pages\/default\/\d{1,32}|(?:\d{1,32}\/)?comments\/(?:default|summary))\/?$/;
const PARAMS = new Set(['m','q','max-results','updated-max','updated-min','start','start-index','published-min','published-max','orderby','alt','bar','view','path','__bls_lang','__bls_preview']);
const VIEWS = new Set(['x-content-lazy','x-content-blog','x-content-pagination']);
const MIME = {jpg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',svg:'image/svg+xml',avif:'image/avif'};
const MAX_IMAGE = 20 * 1024 * 1024;
const MAX_TEMPLATE = 5 * 1024 * 1024;
const MAX_SNAPSHOT = 24 * 1024 * 1024;
const MAX_HTML = 12 * 1024 * 1024;
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://translate.google.com/translate_a/ https://translate.googleapis.com/ https://www.gstatic.com/_/translate_http/; style-src 'unsafe-inline' 'self' https://www.gstatic.com/_/translate_http/; img-src 'self' data: https://www.gstatic.com https://translate.googleapis.com https://translate.google.com; font-src 'self' data: https://www.gstatic.com; connect-src 'self' https://translate.googleapis.com https://translate-pa.googleapis.com https://translate.google.com; frame-src 'self'; frame-ancestors 'self'; form-action 'none'; base-uri 'none'; sandbox allow-scripts allow-same-origin";
const BASE_HEADERS = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin','Cross-Origin-Opener-Policy':'same-origin','Content-Security-Policy':CSP};
const primitive=value=>value===null||['string','boolean','number'].includes(typeof value);
const pick=(value,fields)=>Object.fromEntries(fields.filter(k=>Object.hasOwn(value||{},k)&&primitive(value[k])).map(k=>[k,value[k]]));
const isPublic=e=>e && !e.draft && !e.isDraft && !e.isPrivate && !e.private &&
 (['visibility','privacy'].every(key=>e[key]===undefined||e[key]===null||String(e[key]).toLowerCase()==='public')) &&
 (e.status===undefined||e.status===null||/^(live|published|public)$/i.test(String(e.status).trim())) &&
 !(Number.isFinite(Date.parse(e.published||''))&&Date.parse(e.published)>Date.now());
export const canTranslatePublishedBlog=blog=>Boolean(blog&&!blog.isPrivate&&!blog.isPrivateBlog&&!Object.hasOwn(blog,'blogId')&&
 (['visibility','privacy'].every(key=>blog[key]===undefined||blog[key]===null||String(blog[key]).toLowerCase()==='public')));
const publicEntry=(entry,fields)=>{
 const item=pick(entry,fields);
 if(entry.author&&typeof entry.author==='object')item.author=pick(entry.author,AUTHOR_FIELDS);
 if(entry.location&&typeof entry.location==='object')item.location=pick(entry.location,['name','lat','lng','span']);
 if(fields.includes('labels')&&Array.isArray(entry.labels))item.labels=entry.labels.map(v=>typeof v==='string'?v:typeof v?.name==='string'?v.name:null).filter(v=>v!==null);
 return item;
};
function publicSnapshot(database){
 if(!canTranslatePublishedBlog(database.blog))throw Object.assign(new Error('Use demo content for a private or unverified imported blog.'),{status:403});
 const posts=(Array.isArray(database.posts)?database.posts:[]).filter(isPublic).map(e=>publicEntry(e,PUBLISHABLE_FIELDS));
 const pages=(Array.isArray(database.pages)?database.pages:[]).filter(isPublic).map(e=>publicEntry(e,PUBLISHABLE_FIELDS));
 const ids=new Set(posts.map(p=>String(p.id)));
 const comments=(Array.isArray(database.comments)?database.comments:[]).filter(c=>isPublic(c)&&ids.has(String(c.postId))).map(e=>publicEntry(e,COMMENT_FIELDS));
 const snapshot={blog:pick(database.blog,BLOG_FIELDS),posts,pages,comments};
 const content=JSON.stringify(snapshot);
 const localCaptionImages=Object.fromEntries(Object.entries(database.localCaptionImages||{}).filter(([source,target])=>/^https?:\/\//.test(source)&&typeof target==='string'&&fileAsset.test(target)&&content.includes(source)));
 snapshot.localCaptionImages=localCaptionImages;
 const allReferences=JSON.stringify(snapshot);
 if(Buffer.byteLength(allReferences)>MAX_SNAPSHOT)throw Object.assign(new Error('Published content is too large for a translation snapshot.'),{status:413});
 const assets=new Set(allReferences.match(/\/__studio\/assets\/[a-f0-9]{20}\.(?:jpg|png|gif|webp|svg|avif)/g)||[]);
 return {db:structuredClone(snapshot),assets};
}
function routeKey(path){return path.replace(/\/$/,'')||'/';}
function authorizedPath(url,known){
 if(url.pathname==='/'||url.pathname==='/search'||url.pathname.startsWith('/search/label/')||ARCHIVE_ROUTE.test(url.pathname))return true;
 if(RESERVED_PATH.test(url.pathname)||!PUBLIC_ROUTE.test(url.pathname))return false;
 const key=routeKey(url.pathname);
 return known.has(key)||(key.startsWith('/p/')&&(known.has(key+'.html')||(/\.html$/i.test(key)&&known.has(key.slice(0,-5)))));
}
function validTarget(raw,origin){
 if(typeof raw!=='string'||!raw.startsWith('/')||raw.startsWith('//')||raw.length>4096||
    /[\\\u0000-\u0020\u007f]/.test(raw)||/%(?:2f|5c|2e|00)/i.test(raw.split('?')[0]))return null;
 try{
  const url=new URL(raw,origin);
  if(url.origin!==origin||[...url.searchParams.keys()].some(k=>!PARAMS.has(k))||
     [...url.searchParams.values()].some(v=>v.length>1000)||
     (url.searchParams.has('view')&&!VIEWS.has(url.searchParams.get('view')))||
     (url.searchParams.has('alt')&&!['json','atom','rss'].includes(url.searchParams.get('alt'))))return null;
  return url;
 }catch{return null;}
}
function imageBytes(type,bytes){
 if(type==='image/jpeg')return bytes.length>=3&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
 if(type==='image/png')return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 if(type==='image/gif')return /^GIF8[79]a/.test(bytes.subarray(0,6).toString());
 if(type==='image/webp')return bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
 if(type==='image/avif')return bytes.subarray(4,8).toString()==='ftyp'&&/^(avif|avis)$/.test(bytes.subarray(8,12).toString());
 if(type==='image/svg+xml')return /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(bytes.subarray(0,2048).toString());
 return false;
}
async function safeAssetRoot(assetDirectory,projectRoot){
 try{
  const [dirInfo,realDir,realRoot]=await Promise.all([lstat(assetDirectory),realpath(assetDirectory),realpath(projectRoot)]);
  const rel=relative(realRoot,realDir);
  if(!dirInfo.isDirectory()||!rel||rel==='..'||rel.startsWith('..'+(process.platform==='win32'?'\\':'/'))||isAbsolute(rel))return null;
  return realDir;
 }catch{return null;}
}
const fingerprint=info=>[info.dev,info.ino,info.size,info.mtimeNs,info.ctimeNs].join(':');
async function snapshotAssets(assetDirectory,projectRoot,allowed){
 const dir=await safeAssetRoot(assetDirectory,projectRoot),records=new Map();if(!dir)return records;
 // Only referenced public assets can be read. Bound startup filesystem work
 // and freeze identity/size/timestamps; changed images are not served.
 const paths=[...allowed].slice(0,512);
 for(let i=0;i<paths.length;i+=16)await Promise.all(paths.slice(i,i+16).map(async path=>{
  const match=fileAsset.exec(path);if(!match)return;
  try{const info=await lstat(resolve(dir,match[1]),{bigint:true});if(info.isFile()&&info.size<=BigInt(MAX_IMAGE))records.set(path,{dir,fingerprint:fingerprint(info)});}catch{}
 }));
 return records;
}
async function publicAsset(path,assetDirectory,projectRoot,allowed){
 const record=allowed.get(path);if(!record)return null;
 const match=fileAsset.exec(path);if(!match)return null;
 let handle;
 try{
  const dir=await safeAssetRoot(assetDirectory,projectRoot);if(dir!==record.dir)return null;
  handle=await open(resolve(dir,match[1]),constants.O_RDONLY|constants.O_NOFOLLOW);
  const info=await handle.stat({bigint:true});if(!info.isFile()||info.size>BigInt(MAX_IMAGE)||fingerprint(info)!==record.fingerprint)return null;
  const bytes=Buffer.alloc(Number(info.size));
  let offset=0;
  while(offset<bytes.length){
   const {bytesRead}=await handle.read(bytes,offset,bytes.length-offset,offset);
   if(!bytesRead)return null;
   offset+=bytesRead;
  }
  const extra=Buffer.alloc(1);if((await handle.read(extra,0,1,offset)).bytesRead)return null;
  const after=await handle.stat({bigint:true});if(fingerprint(after)!==record.fingerprint)return null;
  const type=MIME[match[1].split('.').pop()];
  if(!imageBytes(type,bytes))return null;
  return {type,bytes};
 }catch{return null;}
 finally{await handle?.close().catch(()=>{});}
}

function placeholder(path){
 const match=placeholderAsset.exec(path);if(!match)return null;
 const color=['#7583a7','#418c87','#b88165','#9a738e'][Number(match[1])%4];
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="'+color+'"/></svg>';
}
function injectHead(html,markup){let injected=false;const result=html.replace(/<!--[\s\S]*?(?:-->|$)|<(script|style|title|textarea)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|<head\b[^>]*>/gi,token=>{if(injected||!/^<head\b/i.test(token))return token;injected=true;return token+markup;});return injected?result:markup+html;}
function appendBody(html,markup){return /<\/body>/i.test(html)?html.replace(/<\/body>(?![\s\S]*<\/body>)/i,()=>markup+'</body>'):html+markup;}

// The mode is not a general browsing surface. Route known local preview
// links; block authored external links and new windows in ordinary interaction.
function isolatedNavigation(){
 document.addEventListener('click',event=>{
  const link=event.target.closest?.('a[href]');if(!link)return;
  let to;try{to=new URL(link.getAttribute('href'),location.href)}catch{event.preventDefault();return;}
  if(to.origin!==location.origin||link.target&&link.target!=='_self'||link.hasAttribute('download')){event.preventDefault();event.stopImmediatePropagation();return;}
 },true);
 document.addEventListener('submit',event=>{
  event.preventDefault();event.stopImmediatePropagation();
  const form=event.target;if(form?.tagName!=='FORM'||String(form.method).toLowerCase()!=='get')return;
  let to;try{to=new URL(form.getAttribute('action')||location.href,location.href)}catch{return;}
  if(to.origin!==location.origin||to.pathname!=='/search')return;
  const fields=new FormData(form);if(!fields.has('q'))return;
  to.searchParams.set('q',String(fields.get('q')||'').slice(0,400));
  const current=new URL(location.href);for(const key of ['m','__bls_lang'])if(current.searchParams.has(key))to.searchParams.set(key,current.searchParams.get(key));
  location.assign(to.href);
 },true);
}
export async function startTranslationPreview({template,database,projectRoot,assetDirectory,engineRoot=resolve(import.meta.dirname,'../../..'),initialPath='/',adminHost='127.0.0.1',ttlMs=30*60*1000}){
 if(typeof template!=='string'||Buffer.byteLength(template)>MAX_TEMPLATE)throw Object.assign(new Error('Template is too large for a translation snapshot.'),{status:413});
 const snapshot=publicSnapshot(database),db=snapshot.db;
 const assets=await snapshotAssets(assetDirectory,projectRoot,snapshot.assets);
 const known=new Set([...db.posts,...db.pages].map(e=>e.url).filter(p=>typeof p==='string'&&PUBLIC_ROUTE.test(p)).map(routeKey));
 const checked=validTarget(initialPath,'http://translation-preview.invalid');
 if(!checked||!authorizedPath(checked,known)||checked.searchParams.has('view'))throw Object.assign(new Error('Choose a published page for translation preview.'),{status:400});
 // Distinct host from the requesting dashboard keeps ordinary host cookies
 // separate as well as Web Storage. Bind only loopback IPv4.
 const name=String(adminHost).startsWith('localhost:')?'127.0.0.1':'localhost';
 let expiry,closed=false,origin;
 const server=http.createServer(async(req,res)=>{
  function send(code,extra={},body=''){res.writeHead(code,{...BASE_HEADERS,...extra});res.end(req.method==='HEAD'?undefined:body);}
  const reject=(code=404)=>send(code,{'Content-Type':'text/plain; charset=utf-8'},'Translation preview unavailable');
  if(closed||req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!==origin.slice(7))return reject(403);
  if(!['GET','HEAD'].includes(req.method))return reject(405);
  if(req.headers.origin&&req.headers.origin!==origin)return reject(403);
  const site=req.headers['sec-fetch-site'];
  // A direct external user navigation may be the consented dashboard link;
  // hostile cross-origin embedding/subresources never get the snapshot.
  if(['same-site','cross-site'].includes(site)&&!(req.headers['sec-fetch-mode']==='navigate'&&req.headers['sec-fetch-dest']==='document'&&req.headers['sec-fetch-user']==='?1'))return reject(403);
  const url=validTarget(req.url,origin);if(!url)return reject(400);
  if(url.pathname==='/favicon.ico')return send(204);
  const bundled=vendorAsset(url.pathname);
  if(bundled){
   try{const bytes=await readFile(resolve(engineRoot,'apps/vendor',bundled.path));
    if(bytes.length>5*1024*1024)return reject(413);
    return send(200,{'Content-Type':bundled.type,'Content-Length':bytes.length,'Content-Security-Policy':"default-src 'none'; sandbox"},bytes);
   }catch{return reject();}
  }
  if(fileAsset.test(url.pathname)){
   const asset=await publicAsset(url.pathname,assetDirectory,projectRoot,assets);if(!asset)return reject();
   return send(200,{'Content-Type':asset.type,'Content-Length':asset.bytes.length,'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; sandbox"},asset.bytes);
  }
  const image=placeholder(url.pathname);if(image)return send(200,{'Content-Type':'image/svg+xml','Content-Security-Policy':"default-src 'none'; sandbox"},image);
  if(!authorizedPath(url,known)&&!FEED_ROUTE.test(url.pathname))return reject();
  try{
   if(FEED_ROUTE.test(url.pathname)){
    const feed=renderLocalFeed(url.pathname,url.searchParams,db,origin);
    if(!feed||/javascript/i.test(feed.type))return reject();
    return send(feed.status,{'Content-Type':feed.type},feed.body);
   }
   const mobile=url.searchParams.get('m')==='1'||(url.searchParams.get('m')!=='0'&&/Mobile|Mobi/i.test(req.headers['user-agent']||''));
   const view=url.searchParams.get('view');
   const scope=createPageScope(db,url.pathname,{mobile,origin,query:url.searchParams.get('q'),params:url.searchParams,view:view==='x-content-pagination'?undefined:view||undefined});
   let html=renderTemplate(template,scope,{lenient:true,allowTranslate:true,localCaptionImages:db.localCaptionImages});
   if(!view){
    html=preservePreviewNavigation(html,url,origin,db,{rootWelcome:false});
    html=injectHead(html,'<script>('+installFeedTransport.toString()+')(window,null)</script>');
    html=appendBody(html,'<script>('+previewInteractions.toString()+')({offline:false});('+previewAffordances.toString()+')();('+wireLocalLoadMore.toString()+')();('+isolatedNavigation.toString()+')()</script>');
   }
   if(Buffer.byteLength(html)>MAX_HTML)return reject(413);
   return send(scope.view.isError?404:200,{'Content-Type':'text/html; charset=utf-8'},html);
  }catch{return reject(500);}
 });
 server.maxConnections=16;server.requestTimeout=15000;server.headersTimeout=10000;server.keepAliveTimeout=2000;
 await new Promise((ready,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',()=>{server.removeListener('error',fail);ready();});});
 origin='http://'+name+':'+server.address().port;
 function close(){if(closed)return;closed=true;clearTimeout(expiry);server.close();server.closeAllConnections();}
 expiry=setTimeout(close,ttlMs);expiry.unref();
 return {url:origin+checked.pathname+checked.search,origin,close,get active(){return !closed;}};
}
