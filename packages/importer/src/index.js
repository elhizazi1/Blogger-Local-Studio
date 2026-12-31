// One-time import of a public Blogger blog into Blogger Local Studio's blog.json (+ local image copies).
// The only step that needs the network; afterwards previews and edits work fully offline.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile, open, rename, rm } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { fetchPublic, validatePublicUrl } from './public-fetch.js';

const text = value => (value && typeof value === 'object' ? value.$t ?? '' : value ?? '');
const idOf = entry => /\.(?:post|page)-(\d+)$/.exec(text(entry.id))?.[1] || text(entry.id);
const alternate = entry => (entry.link || []).find(link => link.rel === 'alternate')?.href || '';
const pathOf=(href,origin)=>{
  // Local route matching uses the pathname only. Mobile/tracking query strings
  // on a public alternate link are not part of its permalink.
  let url;try{if(!href)throw new Error();url=new URL(href,origin);}catch{throw new Error('Invalid public Blogger permalink');}
  const route=url.pathname;
  if(!['http:','https:'].includes(url.protocol)||route==='/'||route.startsWith('//')||/^\/(?:__studio|__events|feeds)(?:\/|$)/i.test(route))throw new Error('Invalid public Blogger permalink');
  return route;
};
const thumbnail = entry => entry['media$thumbnail']?.url || '';
const bigger = url => url.replace(/\/s\d+(?:-c)?\//, '/s1600/').replace(/=s\d+(?:-c)?$/, '=s1600');

export function normalizeBlogUrl(input) {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input) && !/^https?:\/\//i.test(input)) throw new Error('Blog URL must be http(s)');
  const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  if (!/^https?:$/.test(url.protocol)) throw new Error('Blog URL must be http(s)');
  if (url.username || url.password) throw new Error('Blog URL must not contain credentials');
  return url.origin;
}

// Pure mapping from Blogger JSON feeds to the studio's database shape (unit-testable without a network).
export function feedsToDatabase({ origin, posts = [], pages = [], comments = [], info = {} }) {
  const postIds = new Set(posts.map(idOf));
  const database = {
    blog: {
      title: text(info.title) || 'Imported Blog', description: text(info.subtitle), url: 'http://localhost:4173',
      language: info.language || 'en', importedFrom: origin
    },
    view: { isHomepage: true },
    posts: posts.map(entry => {
      const labels = (entry.category || []).map(category => category.term).filter(Boolean);
      const image = thumbnail(entry);
      return {
        id: idOf(entry), title: text(entry.title), url: pathOf(alternate(entry), origin),
        body: text(entry.content) || text(entry.summary), labels, published: text(entry.published), updated: text(entry.updated),
        author: text(entry.author?.[0]?.name) || undefined, ...(image ? { featuredImage: bigger(image) } : {})
      };
    }),
    pages: pages.map(entry => ({ id: idOf(entry), title: text(entry.title), url: pathOf(alternate(entry), origin), body: text(entry.content) })),
    comments: comments.map(entry => {
      const ref = text(entry['thr$in-reply-to']?.[0]?.ref ?? entry['thr$in-reply-to']?.ref);
      const postId = /(\d+)$/.exec(ref)?.[1];
      const replyMatch = (entry.link || []).find(link => link.rel === 'related' && /\/comments\//.test(link.href || ''));
      const inReplyTo = replyMatch ? /(\d+)$/.exec(replyMatch.href)?.[1] : undefined;
      return { id: idOf(entry), postId, ...(inReplyTo && inReplyTo !== postId ? { inReplyTo } : {}), author: text(entry.author?.[0]?.name) || 'Anonymous', body: text(entry.content), published: text(entry.published) };
    }).filter(comment => comment.postId && postIds.has(comment.postId)),
    widgets: {}
  };
  return database;
}

async function getJSON(fetchImpl, url) {
  const response = fetchImpl === globalThis.fetch ? await fetchPublic(url,{maxBytes:20*1024*1024,headers:{Accept:'application/json'}}) : await fetchImpl(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status} for ${url}`), {status: response.status});
  return response.json();
}

async function collect(fetchImpl, origin, kind, pageSize = 150, limit = 5000) {
  const entries = [], ids = new Set(); let info = {}, total = Infinity, offset = 0, pages = 0, totalBytes=0;
  while (offset < total) {
    if (++pages > 200) throw new Error(`Incomplete ${kind} feed: pagination exceeded the safety limit`);
    const url = `${origin}/feeds/${kind}/default?alt=json&max-results=${pageSize}&start-index=${offset + 1}`;
    let data;try{data=await getJSON(fetchImpl,url);}catch(error){if(offset===0&&[404,410].includes(error.status))error.feedUnavailable=true;throw error;}
    const {feed}=data;
    if (!feed || typeof feed !== 'object') throw new Error(`Invalid ${kind} feed`);
    if (!offset) {
      const lang = feed.language?.$t || feed.language || (typeof feed.category?.[0]?.term === 'string' && /^[a-z]{2}(?:-[A-Z]{2})?$/.test(feed.category[0].term) ? feed.category[0].term : undefined);
      info = { title: feed.title, subtitle: feed.subtitle, language: lang };
    }
    const totalRaw=text(feed['openSearch$totalResults']);
    const reported=totalRaw===''?null:Number(totalRaw);
    if(reported!==null&&(!Number.isSafeInteger(reported)||reported<0))throw new Error(`Invalid ${kind} feed total`);
    if(reported!==null){
      // Keep the highest observed total. A changing feed must not silently lose data.
      total=Number.isFinite(total)?Math.max(total,reported):reported;
      if(total>limit)throw new Error(`Incomplete ${kind} feed: more than ${limit} items; import cancelled`);
    }
    const batch = feed.entry || [];
    if(!Array.isArray(batch))throw new Error(`Invalid ${kind} feed entries`);
    if (!batch.length) {
      if(Number.isFinite(total)&&offset<total)throw new Error(`Incomplete ${kind} feed: missing entries`);
      break;
    }
    if(entries.length+batch.length>limit)throw new Error(`Incomplete ${kind} feed: more than ${limit} items; import cancelled`);
    for(const entry of batch){
      const id=idOf(entry);
      if(typeof id!=='string'||!id||ids.has(id))throw new Error(`Incomplete ${kind} feed: repeated or missing item ID`);
      totalBytes+=Buffer.byteLength(JSON.stringify(entry));
      if(totalBytes>20*1024*1024)throw new Error(`Incomplete ${kind} feed: 20 MiB content limit exceeded`);
      ids.add(id);entries.push(entry);
    }
    offset+=batch.length;
    if(!Number.isFinite(total)&&batch.length<pageSize&&!feed.link?.some(link=>link.rel==='next'))break;
  }
  return { entries, info };
}

const EXTENSIONS = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp', 'image/svg+xml': '.svg', 'image/avif': '.avif' };

// Downloads every remote image used by posts/pages and rewrites the references to local files.
export async function localizeImages(database, { fetchImpl, assetsDir, urlPrefix = '/__studio/assets/', maxImages = 400, maxTotalBytes = 256*1024*1024, onWarning = () => {} }) {
  const urls = new Map();
  const remember = url => { if (/^https?:\/\//i.test(url || '') && urls.size < maxImages) urls.set(url, null); };
  const sources = [...database.posts, ...database.pages];
  for (const item of sources) for (const match of String(item.body || '').matchAll(/<img\b[^>]*?\ssrc=["']([^"']+)["']/gi)) remember(match[1]);
  for (const post of database.posts) remember(post.featuredImage);
  await mkdir(assetsDir, { recursive: true });
  let totalBytes=0;
  for (const url of urls.keys()) {
    if(totalBytes>=maxTotalBytes){onWarning('image downloads reached the total size limit');break;}
    try {
      const response = fetchImpl === globalThis.fetch ? await fetchPublic(url,{maxBytes:15*1024*1024}) : await fetchImpl(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!EXTENSIONS[type]) throw new Error(`unsupported type ${type || 'unknown'}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > 15 * 1024 * 1024) throw new Error('larger than 15MB');
      if(totalBytes+bytes.length>maxTotalBytes)throw new Error('image total size limit');
      // Keep previous snapshots immutable when a publisher changes bytes at the same URL.
      const name = createHash('sha256').update(url).update('\0').update(bytes).digest('hex').slice(0, 20) + EXTENSIONS[type];
      const filename=path.join(assetsDir,name);
      try { await writeFile(filename,bytes,{flag:'wx',mode:0o600}); }
      catch(error) {
        if(error.code!=='EEXIST')throw error;
        const handle=await open(filename,constants.O_RDONLY|constants.O_NOFOLLOW);
        try{
          const st=await handle.stat();
          if(!st.isFile()||st.size!==bytes.length||!(await handle.readFile()).equals(bytes))throw new Error('existing asset does not match');
        }finally{await handle.close();}
      }
      totalBytes+=bytes.length;urls.set(url,urlPrefix+name);
    } catch (error) { onWarning(`image skipped (${error.message}): ${url}`); }
  }
  const swap = value => String(value ?? '').replace(/(<img\b[^>]*?\ssrc=["'])([^"']+)(["'])/gi, (whole, a, src, c) => `${a}${urls.get(src) || src}${c}`);
  for (const item of sources) item.body = swap(item.body);
  for (const post of database.posts) if (post.featuredImage && urls.get(post.featuredImage)) post.featuredImage = urls.get(post.featuredImage);
  return { downloaded: [...urls.values()].filter(Boolean).length, attempted: urls.size };
}

export async function importBlog({ blog, outFile, assetsDir, fetchImpl = fetch, images = true, limit = 5000, log = () => {} }) {
  if(!Number.isSafeInteger(limit)||limit<1||limit>5000)throw new Error('Import limit must be between 1 and 5000');
  const origin = normalizeBlogUrl(blog);
  if(fetchImpl === globalThis.fetch) validatePublicUrl(origin);
  log(`Reading posts from ${origin} ...`);
  const posts = await collect(fetchImpl, origin, 'posts', 150, limit);
  // Unsupported feeds may be absent. Transport/server failures must not turn into an
  // apparently successful replacement containing empty page/comment lists.
  const warnings=[];
  const optionalFeed=async kind=>{
    try{return await collect(fetchImpl,origin,kind,150,limit);}
    catch(error){
      if(!error.feedUnavailable)throw error;
      const warning=`The public ${kind} feed is unavailable (HTTP ${error.status}); no ${kind} were imported.`;
      warnings.push(warning);log(warning);
      return {entries:[],info:{}};
    }
  };
  const pages = await optionalFeed('pages');
  const comments = await optionalFeed('comments');
  const database = feedsToDatabase({ origin, posts: posts.entries, pages: pages.entries, comments: comments.entries, info: posts.info });
  const routes=[...database.posts,...database.pages].map(item=>item.url);
  if(new Set(routes).size!==routes.length)throw new Error('Incomplete public feed: duplicate permalink');
  if(Buffer.byteLength(JSON.stringify(database))>20*1024*1024)throw new Error('Imported content exceeds the 20 MiB limit');
  log(`Found ${database.posts.length} posts, ${database.pages.length} pages, ${database.comments.length} comments.`);
  let imageReport = { downloaded: 0, attempted: 0 };
  if (images) imageReport = await localizeImages(database, { fetchImpl, assetsDir, onWarning: log });
  if(outFile){
    await mkdir(path.dirname(outFile), { recursive: true });
    const temp=outFile+'.'+randomUUID()+'.tmp';
    try { await writeFile(temp,JSON.stringify(database,null,2)+'\n',{flag:'wx',mode:0o600});await rename(temp,outFile); }
    finally{await rm(temp,{force:true}).catch(()=>{});}
  }
  return { database, images: imageReport, warnings };
}
