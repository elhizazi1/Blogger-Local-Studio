// Official Blogger API v3 client with Google OAuth 2.0 (Authorization Code + PKCE).
// Zero external dependencies. Credentials and tokens stay strictly local (mode 0o600).
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink, open, lstat, chmod, rename } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, join } from 'node:path';
import { localizeImages } from '../../importer/src/index.js';

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const API_BASE = 'https://www.googleapis.com/blogger/v3';
const NETWORK_FETCH=globalThis.fetch;
const GOOGLE_TIMEOUT_MS=20000;
const MAX_GOOGLE_JSON=32*1024*1024,MAX_AUTH_FILE=64*1024;
export const BLOGGER_SCOPE = 'https://www.googleapis.com/auth/blogger';
// Public identifier for the official, locally installed Studio OAuth client. Not a credential secret.
export const DEFAULT_GOOGLE_CLIENT_ID = '874095120008-scuoeemvu9bqnrvnrmsmrapc829gadeo.apps.googleusercontent.com';

export function generatePkce() {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const state = randomBytes(16).toString('base64url');
  return { verifier, challenge, state };
}

export function buildAuthUrl({ clientId, redirectUri, state, challenge, scope = BLOGGER_SCOPE }) {
  if (!clientId || !redirectUri) throw new Error('clientId and redirectUri are required');
  const url = new URL(AUTH_ENDPOINT);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', scope);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  if (state) url.searchParams.set('state', state);
  if (challenge) {
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
  }
  return url.href;
}

async function postForm(fetchImpl, url, fields) {
  const body = new URLSearchParams(Object.entries(fields).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  let res,data;
  try{
    res = await fetchImpl(url, {
      method:'POST',
      headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},
      body:body.toString(),
      redirect:'error',
      ...(fetchImpl===NETWORK_FETCH?{signal:AbortSignal.timeout(GOOGLE_TIMEOUT_MS)}:{})
    });
    data=await boundedJson(res,MAX_AUTH_FILE).catch(error=>{if(!res.ok)return {};throw error;});
  }catch(error){
    throw Object.assign(new Error(error?.name==='TimeoutError'||error?.name==='AbortError'?'Google authentication request timed out. Please retry.':'Google authentication request failed. Please try again.'),{status:error?.name==='TimeoutError'||error?.name==='AbortError'?504:502});
  }
  if (!res.ok) throw Object.assign(new Error(data?.error_description || data?.error?.message || data?.error || `HTTP ${res.status}`), { status: res.status, oauthError:typeof data?.error==='string'?data.error:undefined });
  return data;
}

export async function exchangeCode({ clientId, clientSecret, code, redirectUri, verifier, fetchImpl = fetch }) {
  return postForm(fetchImpl, TOKEN_ENDPOINT, {
    grant_type: 'authorization_code',
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier
  });
}

export async function refreshAccessToken({ clientId, clientSecret, refreshToken, fetchImpl = fetch }) {
  return postForm(fetchImpl, TOKEN_ENDPOINT, {
    grant_type: 'refresh_token',
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken
  });
}

export async function revokeToken({ token, fetchImpl = fetch }) {
  if (!token) return false;
  const res = await fetchImpl(REVOKE_ENDPOINT, { method: 'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token}).toString(),redirect:'error', ...(fetchImpl===NETWORK_FETCH?{signal:AbortSignal.timeout(GOOGLE_TIMEOUT_MS)}:{}) });
  return res.ok;
}

async function boundedJson(response,maxBytes){
  if(!response.body?.getReader)return response.json(); // injected unit-test clients
  if(Number(response.headers?.get('content-length'))>maxBytes){await response.body.cancel();throw Object.assign(new Error('Blogger response exceeds the safety limit.'),{status:413});}
  const reader=response.body.getReader(),chunks=[];
  let total=0;
  try{
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      total+=value.byteLength;
      if(total>maxBytes){await reader.cancel();throw Object.assign(new Error('Blogger response exceeds the safety limit.'),{status:413});}
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks,total).toString('utf8'));
  }finally{reader.releaseLock();}
}

async function apiRequest(fetchImpl, path, { method = 'GET', accessToken, apiKey, query = {}, body } = {}) {
  const url = new URL(API_BASE + path);
  for (const [k, v] of Object.entries(query)) for(const value of Array.isArray(v)?v:[v]){
    if(value!==undefined&&value!==null&&value!=='')url.searchParams.append(k,String(value));
  }
  if (apiKey && !accessToken) url.searchParams.set('key', apiKey);
  const headers = { Accept: 'application/json' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res,data;
  try{
    res=await fetchImpl(url.href,{method,headers,body:body!==undefined?JSON.stringify(body):undefined,redirect:'error',...(fetchImpl===NETWORK_FETCH?{signal:AbortSignal.timeout(GOOGLE_TIMEOUT_MS)}:{})});
    if(res.status===204)return null;
    data=await boundedJson(res,MAX_GOOGLE_JSON).catch(error=>{if(!res.ok&&error?.name!=='TimeoutError'&&error?.name!=='AbortError')return {};throw error;});
  }catch(error){
    if(error?.status===413&&method==='GET')throw error;
    const timedOut=error?.name==='TimeoutError'||error?.name==='AbortError';
    const prefix=timedOut?'Blogger request timed out.':'Blogger connection or response failed.';
    const advice=method==='GET'?' Please retry.':' The operation may have completed. Refresh the remote list before retrying.';
    throw Object.assign(new Error(prefix+advice),{status:timedOut?504:502});
  }
  if (!res.ok) {
    const message=data?.error?.message||`Blogger API HTTP ${res.status}`;
    const advice=method!=='GET'&&(res.status>=500||res.status===408)?' The operation may have completed. Refresh the remote list before retrying.':'';
    throw Object.assign(new Error(message+advice),{status:res.status});
  }
  return data;
}

const cleanId = id => {
  const s = String(id || '').trim();
  if (!/^[0-9]{1,32}$/.test(s)) throw Object.assign(new Error('Invalid Blogger ID'), { status: 400 });
  return s;
};

export const listUserBlogs = ({ accessToken, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, '/users/self/blogs', { accessToken });

export const getBlogById = ({ blogId, accessToken, apiKey, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}`, { accessToken, apiKey });

// The blog resource exposes post/page totals, not a blog-wide comment total.
// Count comment IDs only, using bounded pagination and explicit partial counts.
export const blogTotal=value=>{
  if(typeof value!=='number'&&!(typeof value==='string'&&/^\d+$/.test(value)))return null;
  const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:null;
};
export async function getBlogCardStats({blogId,accessToken,blog,fetchImpl=fetch,maxPages=5}){
  const read=fetchImpl===NETWORK_FETCH?(url,init)=>fetchImpl(url,{...init,signal:AbortSignal.timeout(10000)}):fetchImpl;
  const id=cleanId(blogId);
  let posts=blogTotal(blog?.posts?.totalItems),pages=blogTotal(blog?.pages?.totalItems);
  if(posts===null||pages===null){
    try{const meta=await getBlogById({blogId:id,accessToken,fetchImpl:read});posts=blogTotal(meta?.posts?.totalItems)??posts;pages=blogTotal(meta?.pages?.totalItems)??pages;}catch{/* keep known counts */}
  }
  const ids=new Set(),tokens=new Set();let pageToken,pagesRead=0,exact=false;
  const budget=Math.max(1,Math.min(5,Number(maxPages)||5));
  try{
    for(let i=0;i<budget;i++){
      const result=await apiRequest(read,`/blogs/${id}/comments`,{accessToken,query:{maxResults:100,pageToken,fetchBodies:false,fields:'items(id),nextPageToken'}});
      if(!result||typeof result!=='object'||Array.isArray(result)||('items'in result&&!Array.isArray(result.items)))break;
      pagesRead++;
      const items=Array.isArray(result?.items)?result.items:[];
      let valid=true;
      for(const item of items){if(/^\d{1,32}$/.test(String(item?.id??'')))ids.add(String(item.id));else valid=false;}
      const next=result?.nextPageToken;
      if(!valid)break;
      if(!next){exact=true;break;}
      if(typeof next!=='string'||next.length>2048||tokens.has(next))break;
      tokens.add(next);pageToken=next;
    }
  }catch{/* no fake zero when Google does not return comments */}
  return {posts,pages,comments:pagesRead?ids.size:null,commentsExact:pagesRead>0&&exact};
}
export const getBlogByUrl = ({ url, accessToken, apiKey, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, '/blogs/byurl', { accessToken, apiKey, query: { url } });

// Blogger offers no standalone label collection. Read only labels from up to
// five pages of visible posts: suggestions, not an exhaustive blog taxonomy.
export async function listBlogLabels({blogId,accessToken,fetchImpl=fetch,maxPages=5}){
  const id=cleanId(blogId);
  const read=fetchImpl===NETWORK_FETCH?(url,init)=>fetchImpl(url,{...init,signal:AbortSignal.timeout(10000)}):fetchImpl;
  const labels=new Set(),tokens=new Set();
  const budget=Math.max(1,Math.min(5,Math.floor(Number(maxPages)||5)));
  let pageToken,complete=false;
  for(let i=0;i<budget;i++){
    let result;
    try{
      result=await apiRequest(read,`/blogs/${id}/posts`,{accessToken,query:{maxResults:100,pageToken,fetchBodies:false,fetchImages:false,fields:'items(labels),nextPageToken'}});
      if(!result||typeof result!=='object'||Array.isArray(result)||('items'in result&&!Array.isArray(result.items)))throw Object.assign(new Error('Invalid Blogger label response.'),{status:502});
    }catch(error){if(i===0)throw error;break;}
    for(const post of Array.isArray(result?.items)?result.items:[]){
      for(const label of Array.isArray(post?.labels)?post.labels:[])if(typeof label==='string'&&label.trim())labels.add(label);
    }
    const next=result?.nextPageToken;
    if(!next){complete=true;break;}
    if(typeof next!=='string'||next.length>2048||tokens.has(next))break;
    tokens.add(next);pageToken=next;
  }
  return {labels:[...labels].sort((a,b)=>a.localeCompare(b)),complete};
}

export const listPosts = ({ blogId, accessToken, apiKey, maxResults = 50, pageToken, status, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}/posts`, { accessToken, apiKey, query: { maxResults, pageToken, status, fetchBodies: true, fetchImages: true } });

export const createPost = ({ blogId, accessToken, post, isDraft = false, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}/posts`, { method: 'POST', accessToken, query: { isDraft: isDraft ? 'true' : 'false' }, body: post });

export const updatePost = ({ blogId, postId, accessToken, post, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}/posts/${cleanId(postId)}`, { method: 'PATCH', accessToken, body: post });

export const deletePost = ({ blogId, postId, accessToken, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}/posts/${cleanId(postId)}`, { method: 'DELETE', accessToken });

export const publishPost = ({ blogId, postId, accessToken, publishDate, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}/posts/${cleanId(postId)}/publish`, { method: 'POST', accessToken, query:{publishDate} });

export const revertPostToDraft = ({ blogId, postId, accessToken, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}/posts/${cleanId(postId)}/revert`, { method: 'POST', accessToken });

export const listPages = ({ blogId, accessToken, apiKey, maxResults = 50, pageToken, status, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}/pages`, { accessToken, apiKey, query: { maxResults, pageToken, status, fetchBodies: true } });

export const createPage = ({ blogId, accessToken, page, isDraft = false, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}/pages`, { method: 'POST', accessToken, query: { isDraft: isDraft ? 'true' : 'false' }, body: page });

export const updatePage = ({ blogId, pageId, accessToken, page, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}/pages/${cleanId(pageId)}`, { method: 'PATCH', accessToken, body: page });

// Both page draft transitions are in Google's Blogger v3 Discovery document.
export const publishPage = ({ blogId, pageId, accessToken, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}/pages/${cleanId(pageId)}/publish`, { method:'POST',accessToken });

export const revertPageToDraft = ({ blogId, pageId, accessToken, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}/pages/${cleanId(pageId)}/revert`, { method:'POST',accessToken });

export const deletePage = ({ blogId, pageId, accessToken, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}/pages/${cleanId(pageId)}`, { method: 'DELETE', accessToken });

export const listComments = ({ blogId, accessToken, apiKey, maxResults = 50, pageToken, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}/comments`, { accessToken, apiKey, query: { maxResults, pageToken, fetchBodies: true } });

export const deleteComment = ({ blogId, postId, commentId, accessToken, fetchImpl = fetch }) =>
  apiRequest(fetchImpl, `/blogs/${cleanId(blogId)}/posts/${cleanId(postId)}/comments/${cleanId(commentId)}`, { method: 'DELETE', accessToken });

const pathOf = (href, fallback) => {
  try { const u = new URL(href); return u.pathname; } catch { return fallback; }
};

export function apiDataToDatabase({ blog = {}, posts = [], pages = [], comments = [] }) {
  const postIds = new Set(posts.map(p => String(p.id)));
  return {
    blog: {
      blogId: String(blog.id || ''),
      title: String(blog.name || 'Imported Blog'),
      description: String(blog.description || ''),
      url: 'http://localhost:4173',
      language: String(blog.locale?.language || 'en'),
      importedFrom: String(blog.url || '')
    },
    view: { isHomepage: true },
    posts: posts.map(p => ({
      id: String(p.id),
      title: String(p.title || ''),
      url: pathOf(p.url, `/posts/${p.id}`),
      body: String(p.content || ''),
      labels: Array.isArray(p.labels) ? p.labels.filter(label=>typeof label==='string'&&label.trim()) : [],
      published: p.published || new Date().toISOString(),
      updated: p.updated || p.published || new Date().toISOString(),
      author: p.author?.displayName || undefined,
      ...(p.images?.[0]?.url ? { featuredImage: p.images[0].url } : {}),
      ...localStatus(p.status),
      ...(p.readerComments==='DONT_ALLOW_SHOW_EXISTING'||p.readerComments==='DONT_ALLOW_HIDE_EXISTING'?{allowComments:false}:{}),
    })),
    pages: pages.map(pg => ({
      id: String(pg.id),
      title: String(pg.title || ''),
      url: pathOf(pg.url, `/p/${pg.id}.html`),
      body: String(pg.content || ''),
      published: pg.published || undefined,
      ...localStatus(pg.status)
    })),
    comments: comments.filter(c => postIds.has(String(c.post?.id))).map(c => ({
      id: String(c.id),
      postId: String(c.post.id),
      ...(c.inReplyTo?.id ? { inReplyTo: String(c.inReplyTo.id) } : {}),
      author: c.author?.displayName || 'Anonymous',
      body: String(c.content || ''),
      published: c.published || new Date().toISOString()
    })),
    widgets: {}
  };
}

function localStatus(status){
  if(status===undefined||status===null||String(status).toUpperCase()==='LIVE')return {};
  const value=String(status).toUpperCase();
  if(value==='DRAFT')return {draft:true,status:'draft'};
  if(value==='SCHEDULED')return {draft:true,status:'scheduled'};
  // Unknown and trashed resources must never be treated as published content.
  return {draft:true,isPrivate:true,status:'private'};
}
const MAX_IMPORT_BYTES=20*1024*1024,MAX_IMPORT_ITEMS=5000,MAX_IMPORT_PAGES=128;
const incompleteImport=(kind,reason,status=409)=>Object.assign(new Error(`Blogger import incomplete (${kind}): ${reason}. The current local content was not replaced.`),{status});
async function collectAll(fn,{kind,maxItems,budget}){
  const items=[],seenIds=new Set(),seenTokens=new Set();
  let pageToken;
  for(let page=0;page<MAX_IMPORT_PAGES;page++){
    const res=await fn(pageToken).catch(error=>{throw incompleteImport(kind,error.message,error.status||502);});
    if(!res||typeof res!=='object'||Array.isArray(res)||('items' in res&&!Array.isArray(res.items)))throw incompleteImport(kind,'invalid API response',502);
    for(const item of res.items??[]){
      if(!item||typeof item!=='object'||! /^\d{1,32}$/.test(String(item.id||'')))throw incompleteImport(kind,'invalid resource ID',502);
      const id=String(item.id);
      if(seenIds.has(id))throw incompleteImport(kind,'the remote list changed while paging; try again');
      seenIds.add(id);items.push(item);budget.bytes+=Buffer.byteLength(JSON.stringify(item),'utf8');
      if(items.length>maxItems||budget.bytes>MAX_IMPORT_BYTES)throw incompleteImport(kind,'content exceeds the local import safety limit',413);
    }
    const next=res.nextPageToken;
    if(!next)return items;
    if(typeof next!=='string'||next.length>2048||seenTokens.has(next))throw incompleteImport(kind,'invalid or repeated page token');
    if(items.length>=maxItems)throw incompleteImport(kind,`more than ${maxItems} resources`,413);
    seenTokens.add(next);pageToken=next;
  }
  throw incompleteImport(kind,'too many API pages',413);
}

export async function importBlogViaApi({ blogId, accessToken, apiKey, outFile, assetsDir, fetchImpl = fetch, images = true, maxItems = MAX_IMPORT_ITEMS }) {
  const itemLimit=Math.max(1,Math.min(MAX_IMPORT_ITEMS,Math.floor(Number(maxItems)||MAX_IMPORT_ITEMS)));
  const blog = await getBlogById({ blogId, accessToken, apiKey, fetchImpl });
  if(!blog||typeof blog!=='object'||String(blog.id)!==String(blogId)||typeof blog.name!=='string')throw incompleteImport('blog','invalid blog identity',502);
  const budget={bytes:Buffer.byteLength(JSON.stringify(blog),'utf8')};
  const posts = await collectAll(pageToken => listPosts({ blogId, accessToken, apiKey, pageToken, fetchImpl }), {kind:'posts',maxItems:itemLimit,budget});
  const pages = await collectAll(pageToken => listPages({ blogId, accessToken, apiKey, pageToken, fetchImpl }), {kind:'pages',maxItems:itemLimit,budget});
  const comments = await collectAll(pageToken => listComments({ blogId, accessToken, apiKey, pageToken, fetchImpl }), {kind:'comments',maxItems:itemLimit,budget});
  const database = apiDataToDatabase({ blog, posts, pages, comments });
  if(Buffer.byteLength(JSON.stringify(database),'utf8')>MAX_IMPORT_BYTES)throw incompleteImport('blog','content exceeds the local import safety limit',413);
  let imageReport = { downloaded: 0, attempted: 0 };
  if (images && assetsDir) {
    imageReport = await localizeImages(database, { fetchImpl, assetsDir });
  }
  if (outFile) {
    await mkdir(dirname(outFile), { recursive: true });
    const tmp=outFile+'.'+randomUUID()+'.tmp';
    try{await writeFile(tmp,JSON.stringify(database,null,2)+'\n',{flag:'wx',mode:0o600});await rename(tmp,outFile);}
    finally{await unlink(tmp).catch(()=>{});}
  }
  return { database, images: imageReport };
}

// Private, bounded local auth files. Refuse symbolic links and permission
// failures; never write in place to an existing token/config inode.
const authStorageError=()=>Object.assign(new Error('Blogger account storage is unsafe or not private. Use a writable private user home directory.'),{status:400});
const privateMode=(mode,expected)=>process.platform==='win32'||(mode&0o777)===expected;
const statOrNull=path=>lstat(path).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
async function ensureAuthDir(authDir,create=false){
  try{
    if(create)await mkdir(authDir,{recursive:true,mode:0o700});
    const stat=await statOrNull(authDir);
    if(!stat)return false;
    if(!stat.isDirectory()||stat.isSymbolicLink())throw authStorageError();
    if(!privateMode(stat.mode,0o700)){
      await chmod(authDir,0o700);
      if(!privateMode((await lstat(authDir)).mode,0o700))throw authStorageError();
    }
    return true;
  }catch{throw authStorageError();}
}
async function readJsonSafe(file){
  let handle;
  try{
    const prior=await statOrNull(file);
    if(!prior)return null;
    if(!prior.isFile()||prior.isSymbolicLink()||prior.size>MAX_AUTH_FILE)throw authStorageError();
    handle=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
    const stat=await handle.stat();
    if(!stat.isFile()||stat.size>MAX_AUTH_FILE)throw authStorageError();
    if(!privateMode(stat.mode,0o600)){
      await handle.chmod(0o600);
      if(!privateMode((await handle.stat()).mode,0o600))throw authStorageError();
    }
    const data=Buffer.alloc(stat.size+1);let offset=0;
    while(offset<data.length){const res=await handle.read(data,offset,data.length-offset,offset);if(!res.bytesRead)break;offset+=res.bytesRead;}
    if(offset!==stat.size)throw authStorageError();
    let parsed;try{parsed=JSON.parse(data.subarray(0,offset).toString('utf8'));}catch{return null;}
    return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:null;
  }catch(error){if(error.code==='ENOENT')return null;throw authStorageError();}
  finally{await handle?.close();}
}
async function writePrivateJson(authDir,name,value){
  await ensureAuthDir(authDir,true);
  const file=join(authDir,name),tmp=join(authDir,'.'+name+'-'+randomUUID());
  const data=JSON.stringify(value,null,2)+'\n',prior=await statOrNull(file);
  if(prior&&(!prior.isFile()||prior.isSymbolicLink())||Buffer.byteLength(data)>MAX_AUTH_FILE)throw authStorageError();
  try{
    await writeFile(tmp,data,{flag:'wx',mode:0o600});
    if(!privateMode((await lstat(tmp)).mode,0o600))throw authStorageError();
    await rename(tmp,file);
  }catch{throw authStorageError();}
  finally{await unlink(tmp).catch(()=>{});}
}
const authQueues=new Map();
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const lockError=()=>Object.assign(new Error('Blogger account settings are busy. Finish sign-in in the other Studio session and retry.'),{status:503});
// Serializes login/refresh/logout/config across servers in one process and
// separate CLI processes sharing the private account directory. The lock is
// held only during credential transactions (not blog reads or imports).
export function withBloggerAuthLock(authDir,operation){
  const previous=authQueues.get(authDir)??Promise.resolve();
  const job=previous.catch(()=>{}).then(async()=>{
    await ensureAuthDir(authDir,true);
    const lock=join(authDir,'.account-lock'),owner={pid:process.pid,nonce:randomUUID()},deadline=Date.now()+25000;
    for(;;){
      try{await writeFile(lock,JSON.stringify(owner),{flag:'wx',mode:0o600});break;}
      catch(error){
        if(error.code!=='EEXIST')throw authStorageError();
        const stat=await statOrNull(lock);
        if(!stat)continue;
        if(!stat.isFile()||stat.isSymbolicLink())throw authStorageError();
        // Reap a lock left behind by a dead process, not an active sign-in.
        if(Date.now()-stat.mtimeMs>120000){
          let stale=false;
          try{
            const record=await readJsonSafe(lock);
            if(Number.isSafeInteger(record?.pid)&&record.pid>0){
              try{process.kill(record.pid,0);}catch(e){if(e.code==='ESRCH')stale=true;}
            }else stale=true;
          }catch{throw authStorageError();}
          if(stale){
            const current=await statOrNull(lock);
            if(current&&stat.ino===current.ino&&stat.mtimeMs===current.mtimeMs){await unlink(lock).catch(e=>{if(e.code!=='ENOENT')throw e;});continue;}
          }
        }
        if(Date.now()>=deadline)throw lockError();
        await delay(100);
      }
    }
    try{return await operation();}
    finally{const record=await readJsonSafe(lock).catch(()=>null);if(record?.nonce===owner.nonce)await unlink(lock).catch(()=>{});}
  });
  authQueues.set(authDir,job);
  job.finally(()=>{if(authQueues.get(authDir)===job)authQueues.delete(authDir);}).catch(()=>{});
  return job;
}
export async function loadBloggerAuth(authDir) {
  if(!await ensureAuthDir(authDir))return {config:{},tokens:null,generation:null};
  const [config,tokens,session]=await Promise.all(['config.json','tokens.json','session.json'].map(name=>readJsonSafe(join(authDir,name))));
  return {config:config||{},tokens:tokens||null,generation:typeof session?.generation==='string'?session.generation:null};
}
export async function rotateBloggerSession(authDir){
  const generation=randomUUID();
  await writePrivateJson(authDir,'session.json',{generation});
  return generation;
}
export async function saveBloggerConfig(authDir,config) {
  if(!config||typeof config!=='object'||Array.isArray(config))throw Object.assign(new Error('Invalid Blogger configuration.'),{status:400});
  const previous=(await loadBloggerAuth(authDir)).config;
  const clean={};
  for(const key of ['clientId','clientSecret','apiKey']){
    const value=Object.hasOwn(config,key)?config[key]:previous[key]??'';
    if(typeof value!=='string'||value.length>2048||/[\u0000-\u001f\u007f]/.test(value.trim()))throw Object.assign(new Error('Invalid Blogger configuration.'),{status:400});
    clean[key]=value.trim();
  }
  if(clean.clientId!==(previous.clientId??'')&&!Object.hasOwn(config,'clientSecret'))clean.clientSecret='';
  if(!clean.clientId)clean.clientSecret='';
  await writePrivateJson(authDir,'config.json',clean);
  return {hasClientId:Boolean(clean.clientId),hasClientSecret:Boolean(clean.clientSecret),hasApiKey:Boolean(clean.apiKey)};
}
export async function saveBloggerTokens(authDir,tokens) {
  if(!tokens||typeof tokens.access_token!=='string'||!tokens.access_token.trim()||tokens.access_token.length>16384)throw Object.assign(new Error('Google returned an invalid Blogger access token.'),{status:502});
  if(typeof tokens.scope==='string'&&!tokens.scope.split(/\s+/).includes(BLOGGER_SCOPE))throw Object.assign(new Error('Google did not grant Blogger account access. Sign in again and allow Blogger access.'),{status:403});
  const stored={access_token:tokens.access_token,savedAt:Date.now()};
  for(const key of ['refresh_token','scope','token_type','oauthClientKey']){
    if(typeof tokens[key]==='string'&&tokens[key].length<=16384)stored[key]=tokens[key];
  }
  if(tokens.expires_in!==undefined){
    const n=Number(tokens.expires_in);
    if(!Number.isFinite(n)||n<0||n>365*86400)throw Object.assign(new Error('Google returned an invalid Blogger access token.'),{status:502});
    stored.expires_in=n;stored.expiresAt=stored.savedAt+n*1000;
  }
  await writePrivateJson(authDir,'tokens.json',stored);
  return stored;
}
export async function clearBloggerTokens(authDir) {
  if(!await ensureAuthDir(authDir))return;
  await unlink(join(authDir,'tokens.json')).catch(e=>{if(e.code!=='ENOENT')throw authStorageError();});
}
