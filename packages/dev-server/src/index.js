import http from 'node:http';
import { readFile, writeFile, unlink, access, readdir, mkdir, realpath } from 'node:fs/promises';
import { atomicReplace as rename } from './atomic-replace.js';
import { randomUUID, createHash } from 'node:crypto';
import { watch, watchFile, unwatchFile } from 'node:fs';
import { resolve, dirname, basename, relative, isAbsolute, sep } from 'node:path';
import { createPageScope } from '../../mock-data/src/index.js';
import { vendorAsset } from '../../blogger-runtime/src/vendor-assets.js';
import { renderTemplate, createTemplateRenderer } from '../../blogger-runtime/src/index.js';
import { createLanguagePackStore } from './language-packs.js';
import { adminBarClient } from './admin-bar.js';
import { analyzeLayout, applyLayout, addWidget, deleteWidget, duplicateWidget, renderLayoutCanvas, revisionOf, LayoutError } from './layout.js';
import { renderLocalFeed } from './feeds.js';
import { installFeedTransport } from './feed-transport.js';
import { analyzeTemplateCoverage, describeTemplateIssue } from './template-coverage.js';
import { scanTemplate } from './template-scan.js';
import { listTemplatePresets, readTemplatePreset, cleaningStatus, parsePreviewPath } from './template-presets.js';
import { inspectResources, fileAsset, placeholderAsset } from './resource-inspector.js';
import { createAssetCache } from './asset-cache.js';
import { localizePreview, previewLanguage } from './preview-language.js';
import { preservePreviewNavigation } from './preview-navigation.js';
import { previewInteractions } from './preview-interactions.js';
import { startTranslationPreview, canTranslatePublishedBlog } from './translation-preview.js';
import { showStalledWidgets } from './widget-loading.js';
import { previewAffordances } from './preview-affordances.js';
import { wireLocalLoadMore } from './load-more.js';
import { renderStartupPage, STARTUP_PATH } from './startup-page.js';
import { inspectTheme, changeTheme } from './theme-designer.js';
import { validateForBlogger, auditTemplateQuality } from './blogger-validator.js';
import { auditPageLocal } from './page-audit.js';
import { recordSnapshot, listSnapshots, readSnapshot, diffLines, hasRecoveryXml, readRecoveryXml } from './history.js';
import { listWorkspaces, createWorkspace, readWorkspace, deleteWorkspace, getActiveWorkspaceId, setActiveWorkspaceId, syncActiveWorkspace, workspaceRecoveryDirectory } from './workspaces.js';
import { listPlugins, readPluginEntry, installPlugin, setPluginEnabled, deletePlugin, launchPlugin, pluginFrame } from './plugins.js';
import { listPluginLibrary, archivePlugin, getLibraryArchive, installLibraryArchive, removeLibraryArchive, backupLibrary, pluginLibraryRevision } from './plugin-library.js';
import { listProjectFiles, readProjectImport, mergeProjectContent, restoreProjectAssets, contentExport, writeProjectExport, backupLocalContent, listContentBackups, readContentBackup } from './project-files.js';
import {
  DEFAULT_GOOGLE_CLIENT_ID, generatePkce, buildAuthUrl, exchangeCode, refreshAccessToken, revokeToken,
  listUserBlogs, getBlogCardStats, listBlogLabels, listPosts as apiListPosts, createPost as apiCreatePost, updatePost as apiUpdatePost,
  deletePost as apiDeletePost, publishPost as apiPublishPost, revertPostToDraft as apiRevertPost,
  listPages as apiListPages, createPage as apiCreatePage, updatePage as apiUpdatePage, deletePage as apiDeletePage,
  publishPage as apiPublishPage, revertPageToDraft as apiRevertPage,
  listComments as apiListComments, deleteComment as apiDeleteComment, importBlogViaApi,
  loadBloggerAuth, saveBloggerConfig, saveBloggerTokens, clearBloggerTokens, withBloggerAuthLock, rotateBloggerSession
} from '../../blogger-api/src/index.js';
// Studio admin bar for previews opened directly in a tab (it never runs inside the Studio's own preview frame).
// The Studio shows previews in a sandboxed frame (no same-origin), where storage access throws. Themes expect it
// to exist, so the frame request (?studioFrame=1) gets an in-memory stand-in injected before any theme code.

// ?diag=1 adds an on-page report for browsers that render differently from desktop Chrome (e.g. an Android WebView):
// engine features, viewport maths and what is on top of the translate panel / side menu.
const DIAG_SCRIPT = `<script>(function(){var d=document,box=d.createElement('div');box.id='bls-diag';box.style.cssText='position:fixed;inset-inline:0;top:0;z-index:2147483647;max-height:330px;overflow:hidden;pointer-events:none;opacity:.94;background:#101418ee;color:#d7f7e4;font:10px/1.35 ui-monospace,monospace;padding:6px 8px;white-space:pre-wrap;direction:ltr;text-align:left';var x=d.createElement('button');x.textContent='x';x.style.cssText='position:absolute;top:2px;right:2px;font:14px sans-serif;pointer-events:auto;padding:2px 10px';x.onclick=function(){box.remove();clearInterval(t)};box.appendChild(x);var pre=d.createElement('pre');pre.style.cssText='margin:0;font:inherit;white-space:pre-wrap';box.appendChild(pre);function sup(c){try{return CSS.supports(c)}catch(e){return 'err'}}function sel(c){try{return CSS.supports('selector('+c+')')}catch(e){return 'err'}}function q(s){return d.querySelector(s)}function n(e){return e?(e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(e.className&&e.className.baseVal===undefined?'.'+String(e.className).trim().split(/\\s+/).slice(0,3).join('.'):'')):'-'}function info(label,e){if(!e)return label+': (not in page)';var r=e.getBoundingClientRect(),c=getComputedStyle(e),cx=Math.round(r.left+r.width/2),cy=Math.round(r.top+r.height/2),top=d.elementsFromPoint?d.elementsFromPoint(cx,cy).slice(0,5).map(n).join(' > '):'?';return label+': rect='+[r.left,r.top,r.width,r.height].map(Math.round)+' pos='+c.position+' z='+c.zIndex+' vis='+c.visibility+' op='+c.opacity+' disp='+c.display+' tf='+c.transform.slice(0,24)+'\\n   at-centre: '+top}function chain(e){var o=[];while(e&&e!==d.documentElement&&o.length<7){var c=getComputedStyle(e);if(c.position!=='static'||c.zIndex!=='auto'||c.transform!=='none'||c.overflow!=='visible'||c.filter!=='none'||c.contain!=='none'||c.willChange!=='auto')o.push(n(e)+'['+[c.position,'z'+c.zIndex,c.transform!=='none'?'tf':'',c.overflow!=='visible'?'ov:'+c.overflow:'',c.filter!=='none'?'filter':'',c.willChange!=='auto'?'wc:'+c.willChange:''].filter(Boolean).join(' ')+']');e=e.parentElement}return o.join(' < ')}function vhProbe(){var o=[];['100vh','100dvh','100svh','100lvh'].forEach(function(u){var e=d.createElement('div');e.style.cssText='position:absolute;visibility:hidden;width:1px;height:'+u;d.body.appendChild(e);o.push(u+'='+e.offsetHeight);e.remove()});return o.join(' ')}function run(){var vv=window.visualViewport,h=d.documentElement,t=q('#forTranslate'),nv=q('#forNavigation');pre.textContent=['BLS DIAGNOSTICS (tap x to close)','UA: '+navigator.userAgent,'units: '+vhProbe()+'','viewport: inner='+innerWidth+'x'+innerHeight+' client='+h.clientWidth+'x'+h.clientHeight+' scroll='+h.scrollWidth+'x'+h.scrollHeight+' dpr='+devicePixelRatio+' vv.scale='+(vv?vv.scale:'?')+' vv='+(vv?Math.round(vv.width)+'x'+Math.round(vv.height):'?'),'html: dir='+h.dir+' class="'+h.className+'" overflow='+getComputedStyle(h).overflow+' margin-top='+getComputedStyle(h).marginTop,'support: has='+sel(':has(a)')+' inset='+sup('inset:0')+' backdrop='+(sup('backdrop-filter:blur(1px)')||sup('-webkit-backdrop-filter:blur(1px)'))+' dvh='+sup('height:100dvh')+' logicalRadius='+sup('border-start-end-radius:4px')+' colorMix='+sup('color:color-mix(in srgb,red,blue)')+' translate='+sup('translate:1px'),'translate checked='+(t?t.checked:'-')+'  nav checked='+(nv?nv.checked:'-'),info('wTrans',q('.wTrans')),'   chain: '+chain(q('.wTrans')),info('mnBr',q('.mnBr')),info('mnMn',q('.mnMn')),'   chain: '+chain(q('.mnMn')),'header: '+info('hdr',q('header')),'bar: '+(q('bls-admin-bar,#bls-admin-bar')?'present':'absent')].join('\\n')}var t=setInterval(run,800);d.addEventListener('click',function(){setTimeout(run,60);setTimeout(run,500)},true);function add(){if(d.body){d.body.appendChild(box);run()}else setTimeout(add,50)}add()})();</script>`;

// Some embedded WebViews (seen in an Android IDE preview pane) report every viewport-height unit (vh/dvh/svh/lvh) as 0 px,
// which collapses everything sized with them (the side menu, the translate panel...). When that happens - or with ?vhfix=1 -
// the units are rewritten to a variable that tracks window.innerHeight. Does nothing in a browser whose vh works.
const VH_SHIM = `<script>(function(){var d=document,forced=/[?&]vhfix=1/.test(location.search),p=d.createElement('div');p.style.cssText='position:absolute;visibility:hidden;width:1px;height:100vh';d.body.appendChild(p);var bad=p.offsetHeight===0;p.remove();if(!bad&&!forced)return;var root=d.documentElement;function setVh(){root.style.setProperty('--bls-vh',(innerHeight/100)+'px')}setVh();addEventListener('resize',setVh);var re=/(-?\\d*\\.?\\d+)(?:d|s|l)?vh\\b/g,sw='calc($1 * var(--bls-vh))';function fix(s){if(s.__blsVh)return;var t=s.textContent;re.lastIndex=0;if(!re.test(t))return;re.lastIndex=0;s.__blsVh=1;s.textContent=t.replace(re,sw)}function scan(n){if(n.nodeType!==1)return;if(n.tagName==='STYLE')fix(n);else if(n.querySelectorAll)n.querySelectorAll('style').forEach(fix);if(n.getAttribute&&/vh/.test(n.getAttribute('style')||''))n.setAttribute('style',n.getAttribute('style').replace(re,sw))}d.querySelectorAll('style').forEach(fix);d.querySelectorAll('[style*=vh]').forEach(scan);new MutationObserver(function(m){m.forEach(function(r){r.addedNodes.forEach(scan)})}).observe(root,{childList:true,subtree:true});root.setAttribute('data-bls-vhfix','1')})();</script>`;
// Skip comments and raw text so an escaped Blogger head marker cannot swallow preview scripts.
function injectPreviewHead(html, markup) {
  let injected = false;
  const result = html.replace(/<!--[\s\S]*?(?:-->|$)|<(script|style|title|textarea)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|<head\b[^>]*>/gi, token => {
    if (injected || !/^<head\b/i.test(token)) return token;
    injected = true;
    return token + markup;
  });
  return injected ? result : markup + html;
}
// Blogger's hosted commenting iframe is not emulated: keep its bootstrap safe
// and expose a truthful local notice instead of initializing a remote service.
const BLOGGER_COMMENT_SHIM = '<script>(function(){if(typeof window.BLOG_CMT_createIframe==="function")return;window.BLOG_CMT_createIframe=function(){var f=document.getElementById("comment-editor");if(!f||f.dataset.blsHostedNotice)return;f.dataset.blsHostedNotice="1";var p=document.createElement("p");p.setAttribute("role","status");p.className="bls-hosted-comment-notice";p.textContent=(document.documentElement.lang||"").toLowerCase().startsWith("ar")?"نموذج تعليقات Blogger المستضاف غير متاح في المعاينة المحلية.":"The hosted Blogger comment form is unavailable in local preview.";f.hidden=true;f.style.display="none";f.after(p);};})();</script>';
const SANDBOX_STORAGE_SHIM = `<script>(function(){function mk(){var d=Object.create(null);return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d=Object.create(null)},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}['localStorage','sessionStorage'].forEach(function(n){try{void window[n]}catch(e){try{Object.defineProperty(window,n,{value:mk(),configurable:true})}catch(x){}}});try{void document.cookie}catch(e){var c='';try{Object.defineProperty(document,'cookie',{get:function(){return c},set:function(v){var p=String(v).split(';')[0];if(p.indexOf('=')>0)c=c?c+'; '+p:p},configurable:true})}catch(x){}}})()</script>`;

const MAX_TEMPLATE_BYTES = 5 * 1024 * 1024;
const MAX_REQUEST_BYTES = MAX_TEMPLATE_BYTES + 128 * 1024;

// The remote editor sends only documented Blogger API fields. In particular,
// local SEO summaries and custom permalink settings are NOT Blogger API fields.
const remoteInputError=field=>Object.assign(new Error('Invalid '+field),{status:400});
const own=(obj,key)=>Object.hasOwn(obj,key);
function validateBloggerDate(value,{future=false}={}){
  const match=typeof value==='string'&&/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-](\d{2}):(\d{2}))$/i.exec(value);
  if(!match)throw remoteInputError(future?'scheduled publication date':'publication date');
  const [year,month,day,hour,min,sec,offsetHour,offsetMin]=match.slice(1).map(Number);
  const maxDay=[31,(year%4===0&&(year%100!==0||year%400===0))?29:28,31,30,31,30,31,31,30,31,30,31][month-1];
  const time=Date.parse(value),now=Date.now();
  if(!year||!maxDay||day<1||day>maxDay||hour>23||min>59||sec>59||offsetHour>23||offsetMin>59||!Number.isFinite(time)||(future?time<=now:time>now))throw remoteInputError(future?'scheduled publication date':'publication date');
  return new Date(time).toISOString();
}
function validatedRemotePayload(input,{kind,creating}){
  if(!input||typeof input!=='object'||Array.isArray(input))throw remoteInputError('Blogger content');
  const payload={};
  if(creating||own(input,'title')){
    if(typeof input.title!=='string'||!input.title.trim()||input.title.length>200)throw remoteInputError(kind+' title');
    payload.title=input.title.trim();
  }
  if(own(input,'body')){
    if(typeof input.body!=='string'||Buffer.byteLength(input.body)>MAX_TEMPLATE_BYTES)throw remoteInputError(kind+' content');
    payload.content=input.body;
  }else if(creating)payload.content='';
  if(kind==='post'){
    if(own(input,'labels')){
      if(!Array.isArray(input.labels)||input.labels.length>100||input.labels.some(label=>typeof label!=='string'||!label.trim()||label.length>200||/[\u0000-\u001f\u007f,]/.test(label)))throw remoteInputError('post labels');
      payload.labels=[...new Set(input.labels.map(label=>label.trim()))];
      if(payload.labels.length>20)throw remoteInputError('post labels (maximum 20)');
    }
    if(own(input,'published'))payload.published=validateBloggerDate(input.published);
    if(own(input,'readerComments')){
      if(!['ALLOW','DONT_ALLOW_SHOW_EXISTING','DONT_ALLOW_HIDE_EXISTING'].includes(input.readerComments))throw remoteInputError('reader comment setting');
      payload.readerComments=input.readerComments;
    }
    if(own(input,'location')){
      const loc=input.location;
      if(loc===null)payload.location=null; // JSON PATCH null deliberately clears the previous location.
      else{
        if(!loc||typeof loc!=='object'||Array.isArray(loc)||typeof loc.lat!=='number'||!Number.isFinite(loc.lat)||Math.abs(loc.lat)>90||typeof loc.lng!=='number'||!Number.isFinite(loc.lng)||Math.abs(loc.lng)>180)throw remoteInputError('post location');
        const location={lat:loc.lat,lng:loc.lng};
        for(const field of ['name','span'])if(own(loc,field)){
          if(typeof loc[field]!=='string'||loc[field].length>200||/[\u0000-\u001f\u007f]/.test(loc[field]))throw remoteInputError('post location '+field);
          location[field]=loc[field].trim();
        }
        payload.location=location;
      }
    }
  }
  if(!Object.keys(payload).length)throw remoteInputError('Blogger content update');
  if(creating&&own(input,'isDraft')&&typeof input.isDraft!=='boolean')throw remoteInputError('draft setting');
  return {payload,isDraft:input.isDraft!==false};
}

// Like Blogger, the request is "mobile" for phone browsers; `?m=1` / `?m=0` force either mode.
export function requestIsMobile(url, request) {
  const forced = url.searchParams.get('m');
  if (forced === '1') return true;
  if (forced === '0') return false;
  return (ua => !/\biPad\b/.test(ua) && /\b(?:iPhone|iPod|Windows Phone|Mobile|Mobi)\b/.test(ua))(String(request.headers['user-agent'] || ''));
}

// Reads locales/*.json (files starting with "_" are internal). A language needs meta.code, a display name and dir.
export async function listLocales(root) {
  const directory = resolve(root, 'locales');
  const languages = [];
  let source = { prefix: [], strings: {} };
  for (const name of (await readdir(directory)).sort()) {
    if (!name.endsWith('.json')) continue;
    let json;
    try { json = JSON.parse(await readFile(resolve(directory, name), 'utf8')); } catch { continue; }
    if (name === '_source.json') { source = { prefix: Array.isArray(json.prefix) ? json.prefix : [], strings: json.strings || {} }; continue; }
    if (name.startsWith('_')) continue;
    const meta = json.meta || {};
    if (meta.code !== name.slice(0, -5) || !/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(meta.code) || typeof json.strings !== 'object') continue;
    languages.push({ code: meta.code, name: String(meta.name || meta.code), nativeName: String(meta.nativeName || meta.name || meta.code), dir: meta.dir === 'rtl' ? 'rtl' : 'ltr' });
  }
  return { languages, source };
}

// Your blog data and active template are working copies (ignored by git, so `git pull` never overwrites them).
// On first start they are created from the shipped defaults.
export async function ensureWorkingFiles(root,{engineRoot=root,templateFile=resolve(root,'fixtures/templates/example.xml')}={}) {
  // Backups remain in the project state directory even when the active XML is external.
  await mkdir(resolve(root,'fixtures/templates'),{recursive:true});
  for (const [from,target] of [['fixtures/defaults/blog.json',resolve(root,'fixtures/data/blog.json')],['fixtures/defaults/theme.xml',templateFile]]) {
    try { await access(target); } catch {
      try { await mkdir(dirname(target), { recursive: true }); await writeFile(target,await readFile(resolve(engineRoot,from)),{flag:'wx',mode:0o600}); }
      catch (error) { if (error.code !== 'EEXIST' && error.code !== 'ENOENT') throw error; }
    }
  }
  // Demo assets are immutable release inputs, not a developer's mutable import cache.
  const shippedAssets=resolve(engineRoot,'fixtures/defaults/assets'),workingAssets=resolve(root,'fixtures/data/assets');
  let entries=[];try{entries=await readdir(shippedAssets,{withFileTypes:true});}catch(e){if(e.code!=='ENOENT')throw e;}
  if(entries.length){
    await mkdir(workingAssets,{recursive:true});
    for(const entry of entries){
      if(!entry.isFile()||!(/^[a-f0-9]{20}\.(?:svg|png|jpe?g|webp|avif|gif)$/i.test(entry.name)))continue;
      try{await writeFile(resolve(workingAssets,entry.name),await readFile(resolve(shippedAssets,entry.name)),{flag:'wx',mode:0o600});}catch(e){if(e.code!=='EEXIST')throw e;}
    }
  }
}

export async function startServer({ port = 4173, host = '127.0.0.1', root = process.cwd(), engineRoot = root, templateFile = resolve(root,'fixtures/templates/example.xml'), authDirectory = resolve(root,'.bls-auth'), libraryPath = 'plugin-library/', projectDirectory = null, offline = process.env.BLS_OFFLINE !== '0', allowCdnScripts = process.env.BLS_ALLOW_CDN_SCRIPTS === '1', allowLanApi = process.env.BLS_ALLOW_LAN_API === '1', fetchAsset, warmAssets = true, startupVersion, welcomeAtRoot = true } = {}) {
  // Resolve only the explicitly selected workspace boundaries once. macOS
  // may expose /var via /private/var, and Windows may report a short 8.3 home
  // alias. Keep relative child paths lexical so managed symlinks still fail
  // the strict realpath/lstat checks in recovery, workspace and file APIs.
  const suppliedRoot=resolve(root),suppliedProject=projectDirectory===null?null:resolve(projectDirectory);
  await mkdir(suppliedRoot,{recursive:true});
  const canonicalRoot=await realpath(suppliedRoot);
  const canonicalProject=suppliedProject===null?null:await realpath(suppliedProject);
  const rebase=(file)=>{
    if(file===null)return null;
    const absolute=resolve(file);
    for(const [before,after] of [[suppliedRoot,canonicalRoot],[suppliedProject,canonicalProject]]){
      if(before===null)continue;
      const rel=relative(before,absolute);
      if(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep))return resolve(after,rel);
    }
    return absolute;
  };
  templateFile=rebase(templateFile);authDirectory=rebase(authDirectory);
  engineRoot=rebase(engineRoot);root=canonicalRoot;projectDirectory=canonicalProject;
  const frameFeedToken = randomUUID();
  const themeDrafts = new Map(); // short-lived, one-use, host-bound in-memory render candidates
  const adminBarScript = `<script>(${adminBarClient.toString()})(${JSON.stringify(frameFeedToken)})</script>`;
  await ensureWorkingFiles(root,{engineRoot,templateFile});
  const assets=createAssetCache({directory:resolve(root,'.bls-cache/assets-v1'), offline, fetchAsset});
  const template = resolve(templateFile);
  const data = resolve(root, 'fixtures/data/blog.json');
  const contentDir=dirname(data);
  const dashboard = resolve(engineRoot, 'apps/dashboard/index.html');
  const workspacesDir = resolve(root, '.bls-workspaces');
  const authDir = authDirectory===null?null:resolve(authDirectory);
  const languagePacks=await createLanguagePackStore({root,engineRoot,authDirectory:authDir,listBuiltins:listLocales});
  const pendingOAuth = new Map();
  let blogCacheToken=null;
  const blogMetadata=new Map(),blogStatsCache=new Map(),blogStatsPending=new Map(),blogLabelsCache=new Map(),blogLabelsPending=new Map();
  const resetBlogCache=token=>{if(blogCacheToken!==token){blogCacheToken=token;blogMetadata.clear();blogStatsCache.clear();blogStatsPending.clear();blogLabelsCache.clear();blogLabelsPending.clear();}};
  // Recover only from the currently selected project. Detached legacy projects
  // keep the original paths for compatibility; named projects have separate
  // recovery storage so a restore cannot silently replace another blog.
  const recoveryPaths = async()=>{
    const dir=await workspaceRecoveryDirectory(workspacesDir);
    const folder=dir||resolve(root,'fixtures/templates');
    return {templateBackup:resolve(folder,'example.before-import.xml'),
      customizeBackup:resolve(folder,'example.before-customize.xml'),
      layoutBackup:resolve(folder,'example.before-layout.xml'),
      historyDir:dir||resolve(root,'.bls-history'),contentBackupsDir:dir||contentDir};
  };
  // Bind the quick appearance rollback to both sides of the saved XML
  // transaction. A later layout, import, or raw-code save must never be
  // silently reverted by the quick button. Older, unbound backups remain
  // explicitly recoverable as full-file restores after separate consent.
  const customizationDigest=xml=>createHash('sha256').update(xml,'utf8').digest('hex');
  async function appearanceRecovery(current,backupPath){
    let xml;
    try{xml=await readRecoveryXml(backupPath);}
    catch(error){if(error.code==='ENOENT')return {status:'none'};return {status:'invalid'};}
    const before=customizationDigest(xml);
    const backupRevision=customizationDigest(backupPath+'\0'+before);
    if(current===xml)return {status:'restored',backupRevision,xml};
    let metadata;
    try{
      const raw=await readRecoveryXml(backupPath+'.json');
      metadata=raw.length<=512?JSON.parse(raw):null;
    }catch(error){
      if(error.code==='ENOENT')return {status:'legacy',backupRevision,xml};
      return {status:'invalid',backupRevision,xml};
    }
    if(!metadata||metadata.before!==before||!/^[a-f0-9]{64}$/.test(metadata.after||''))return {status:'invalid',backupRevision,xml};
    return {status:metadata.after===customizationDigest(current)?'ready':'stale',backupRevision,xml};
  }
  async function appearanceRecoveryReport(current,backupPath){
    const {status,backupRevision}=await appearanceRecovery(current,backupPath);
    return {revision:revisionOf(current),canRestore:status!=='none'&&status!=='invalid',restoreStatus:status,backupRevision};
  }
  const clients = new Set();
  let version = 0;
  let writeQueue = Promise.resolve();
  let translationSession=null,translationQueue=Promise.resolve(),translationClosed=false,translationEpoch=0;
  const stopTranslation=()=>{translationSession?.close();translationSession=null;};
  const save = operation => { const job = writeQueue.then(operation); writeQueue = job.catch(() => {}); return job; };
  const sendJSON = (response, code, payload, headers={}) => { response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers }); response.end(JSON.stringify(payload)); };
  const readDatabase = async () => JSON.parse(await readFile(data, 'utf8'));
  const loadFixture = async name => {
    try { return JSON.parse(await readFile(resolve(engineRoot, 'fixtures/defaults',name),'utf8')); }
    catch { return null; } // Older/custom workspaces may ship no demo fixtures.
  };
  const [demoArabic,demoEnglish]=await Promise.all([loadFixture('blog.json'),loadFixture('blog.en.json')]);
  const getPreview = async url => localizePreview(await readDatabase(),previewLanguage(url.searchParams.get('__bls_lang')),demoArabic,demoEnglish);
  const persist = async (db,{syncWorkspace=true}={}) => {
    const temporary = data + '.' + randomUUID() + '.tmp';
    try { await writeFile(temporary, JSON.stringify(db, null, 2) + '\n', { flag: 'wx' }); await rename(temporary, data); }
    catch (error) { await unlink(temporary).catch(() => {}); throw error; }
    if(syncWorkspace)await syncActiveWorkspace(workspacesDir, { database: db }).catch(() => {});
  };
  const readBody = async request => { const chunks = []; let bytes = 0; for await (const chunk of request) { bytes += chunk.length; if (bytes > MAX_REQUEST_BYTES) throw Object.assign(new Error('Request too large (5 MB XML max)'), { status: 413 }); chunks.push(chunk); } try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); } };
  const readRecoveryInput=async request=>{
    const hasBody=Number(request.headers['content-length'])>0||Boolean(request.headers['transfer-encoding']);
    const input=hasBody?await readBody(request):{};
    if(!input||typeof input!=='object'||Array.isArray(input)||(input.revision!==undefined&&typeof input.revision!=='string'))throw Object.assign(new Error('Invalid restore request'),{status:400});
    return input;
  };
  const assertRecoveryRevision=(current,input)=>{
    if(input.revision!==undefined&&revisionOf(current)!==input.revision)throw Object.assign(new Error('The template changed on disk after recovery was loaded. Reload and try again.'),{status:409});
  };
  const cleanText = (value, name, max = 500) => { if (typeof value !== 'string' || !value.trim() || value.length > max) throw Object.assign(new Error('Invalid ' + name), { status: 400 }); return value.trim(); };
  const dateOnly = value => typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
  const validatePost = (input, posts, previous = null) => {
    const bad=field=>Object.assign(new Error('Invalid '+field),{status:400});
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad('post');
    const title=cleanText(input.title,'title',200);
    if(typeof input.summary!=='string'||input.summary.length>5000)throw bad('summary');
    if(!Array.isArray(input.labels)||input.labels.length>20||!input.labels.every(v=>typeof v==='string'&&v.length<=60))throw bad('labels');
    if(!dateOnly(input.published))throw bad('published date');
    if(input.body!==undefined&&(typeof input.body!=='string'||input.body.length>100000))throw bad('body');
    const url=cleanText(input.url,'url',200);
    const bloggerPermalink=/^\/\d{4}\/(?:0[1-9]|1[0-2])\/[a-z0-9_%+~.-]+\.html$/i.test(url);
    const allowedBloggerPermalink = bloggerPermalink && (!previous || url === previous.url);
    if((!/^\/posts\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(url)&&!allowedBloggerPermalink)||posts.some(p=>p.url===url&&p.id!==previous?.id))throw bad('or duplicate post URL');
    const status = input.status === undefined ? undefined : (['published','draft','scheduled','private'].includes(input.status) ? input.status : (() => { throw bad('status'); })());
    const draft = input.draft === undefined ? (status === undefined ? undefined : status === 'draft') : Boolean(input.draft);
    const isPrivate = input.isPrivate === undefined ? (status === undefined ? undefined : status === 'private') : Boolean(input.isPrivate);
    const allowComments = input.allowComments === undefined ? undefined : Boolean(input.allowComments);
    let featuredImage;
    if (input.featuredImage !== undefined) {
      if (typeof input.featuredImage !== 'string' || input.featuredImage.length > 1000) throw bad('featuredImage');
      featuredImage = input.featuredImage.trim();
    }
    let author;
    if (input.author !== undefined) {
      if (typeof input.author === 'string' && input.author.length <= 120) author = input.author.trim();
      else if (input.author && typeof input.author === 'object' && typeof input.author.name === 'string' && input.author.name.length <= 120) author = input.author;
      else throw bad('author');
    }
    // Old clients supply the calendar day only. Keep exact imported timestamps
    // when unchanged; an explicit clock value can opt into an ISO offset.
    const oldDate=typeof previous?.published==='string'?previous.published.slice(0,10):null;
    let published=oldDate===input.published?previous.published:input.published;
    if(input.publishedAt!==undefined){
      if(input.publishedAt==='')published=input.published;
      else if(typeof input.publishedAt==='string'&&input.publishedAt.slice(0,10)===input.published&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:00(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i.test(input.publishedAt)&&Number.isFinite(Date.parse(input.publishedAt)))published=input.publishedAt;
      else throw bad('publication time');
    }
    if(input.metaDescription!==undefined&&(typeof input.metaDescription!=='string'||input.metaDescription.length>500))throw bad('metaDescription');
    const summary=input.summary;
    const snippet=previous&&summary!==(previous.summary||'')?{snippet:summary||undefined}:{};
    return {title,summary,...snippet,...(input.metaDescription!==undefined?{metaDescription:input.metaDescription}:{}),labels:input.labels.map(v=>v.trim()).filter(Boolean),published,url,
      ...(input.body!==undefined?{body:input.body}:{}),
      ...(status!==undefined?{status}:{}),
      ...(draft!==undefined?{draft}:{}),
      ...(isPrivate!==undefined?{isPrivate}:{}),
      ...(allowComments!==undefined?{allowComments}:{}),
      ...(featuredImage!==undefined?{featuredImage}:{}),
      ...(author!==undefined?{author}:{})};
  };
  const validatePage=(input,pages,previous=null)=>{
    const title=cleanText(input?.title,'page title',200);
    const url=cleanText(input?.url,'page URL',200);
    if(!/^\/p\/[a-z0-9][a-z0-9_-]*(?:\.html)?$/i.test(url))throw Object.assign(new Error('Page URL must look like /p/about.html'),{status:400});
    if(pages.some(p=>p.url===url&&p!==previous))throw Object.assign(new Error('Duplicate page URL'),{status:400});
    if(input.body!==undefined&&(typeof input.body!=='string'||input.body.length>100000))throw Object.assign(new Error('Invalid body'),{status:400});
    if(input.draft!==undefined&&typeof input.draft!=='boolean')throw Object.assign(new Error('Invalid draft status'),{status:400});
    if(input.metaDescription!==undefined&&(typeof input.metaDescription!=='string'||input.metaDescription.length>500))throw Object.assign(new Error('Invalid metaDescription'),{status:400});
    return {title,url,body:input.body??previous?.body??'',draft:input.draft??previous?.draft??false,...(input.metaDescription!==undefined?{metaDescription:input.metaDescription}:{})};
  };
  const readTemplateReport = xml => {
    if (typeof xml !== 'string' || !xml.trim() || Buffer.byteLength(xml) > MAX_TEMPLATE_BYTES) {
      throw Object.assign(new Error('Invalid XML or file too large (5 MB max)'), { status:400 });
    }
    let report;
    try { report = scanTemplate(xml); }
    catch(error) {
      if (error.name !== 'XmlSyntaxError') throw error;
      throw Object.assign(error, {status:400, issue:describeTemplateIssue(error)});
    }
    if (!report.identity.completeDocument) {
      const message='Expected a complete Blogger XML file with one <html> root; this looks like a fragment or another document type.';
      throw Object.assign(new Error(message), {status:400, issue:{ category:'incomplete-document', message }});
    }
    return report;
  };
  const previewScope = (db, previewUrl, req, xml, origin, labelAliases) => createPageScope(db, previewUrl.pathname, {
    mobile:requestIsMobile(previewUrl, req), preview:previewUrl.searchParams.get('preview') === '1',
    view:previewUrl.searchParams.get('view') === 'x-content-pagination' ? undefined : previewUrl.searchParams.get('view') || undefined,
    origin, query:previewUrl.searchParams.get('q'), params:previewUrl.searchParams, labelAliases,
    defaultPageSize:xml.includes("class='blog-posts'") && xml.includes("aria-label='Load More Posts'") ? 7 : undefined
  });
  const loopback = hostHeader => /^(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/.test(String(hostHeader || '')) ? `http://${hostHeader}` : undefined;
  const resolvePreviewOrigin = hostHeader => {
    const value = String(hostHeader || '');
    const local = loopback(value);
    if (local) return local;
    if (host !== '0.0.0.0') return undefined;
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3}):(\d{1,5})$/.exec(value);
    if (!m) return undefined;
    const octets = m.slice(1, 5).map(Number);
    const portNum = Number(m[5]);
    if (octets.some(o => o > 255) || portNum < 1 || portNum > 65535) return undefined;
    return `http://${value}`;
  };
  const notify = () => { version++; for (const response of clients) response.write(`data: ${version}\n\n`); };
  // Watch the parent directories: atomic saves (write temp + rename) replace the file's
  // inode, which silently ends a watcher attached to the file itself.
  let pending = null, watchersClosed=false;
  const watchReads=new Set();
  let notifiedTemplateFingerprint = null;
  const replaceTemplateUnlocked = async (xml, expectedRevision, {syncWorkspace=true,emit=true,recordRecovery=true}={}) => {
    const original = await readFile(template, 'utf8');
    if (expectedRevision !== undefined && expectedRevision !== revisionOf(original)) {
      throw Object.assign(new Error('The active template changed. Reload the templates panel and try again.'), {status:409});
    }
    if (original === xml) return { changed:false, revision:revisionOf(original), version };
    const tmp = template + '.' + randomUUID() + '.tmp';
    const paths=recordRecovery?await recoveryPaths():null;
    const tmpBackup = paths?paths.templateBackup + '.' + randomUUID() + '.tmp':null;
    try {
      await writeFile(tmp, xml, { flag:'wx' });
      if(paths){
        await writeFile(tmpBackup, original, { flag:'wx' });
        await rename(tmpBackup, paths.templateBackup);
      }
      await rename(tmp, template);
    } finally {
      await Promise.all([unlink(tmp).catch(()=>{}), tmpBackup?unlink(tmpBackup).catch(()=>{}):null]);
    }
    if(paths)await recordSnapshot(paths.historyDir, original, 'import').catch(() => {});
    if(syncWorkspace)await syncActiveWorkspace(workspacesDir, { xml }).catch(() => {});
    notifiedTemplateFingerprint = revisionOf(xml);
    if(emit)notify();
    return { changed:true, revision:revisionOf(xml), version };
  };
  const replaceTemplate = (xml,expectedRevision) => save(()=>replaceTemplateUnlocked(xml,expectedRevision));
  const watched = new Set([template, data].map(file => basename(file)));
  const debouncedNotify = () => { if(watchersClosed)return;clearTimeout(pending); pending = setTimeout(notify, 60); };
  const notifyWatch = (directory, name) => {
    if(watchersClosed)return;
    if (directory !== dirname(template) || name !== basename(template)) { debouncedNotify(); return; }
    const timer=setTimeout(()=>{
      watchReads.delete(timer);
      if(watchersClosed)return;
      // Read between queued writes, not while an atomic replacement is running.
      save(async()=>{
        if(watchersClosed)return;
        try {
          if (notifiedTemplateFingerprint === revisionOf(await readFile(template, 'utf8'))) return;
        } catch { /* a removed template must also refresh the preview */ }
        debouncedNotify();
      }).catch(()=>{});
    },60);
    watchReads.add(timer);timer.unref();
  };
  const watchers = [];
  for(const directory of new Set([template,data].map(dirname))){
    let fallback=false;
    const poll=()=>{
      if(fallback||watchersClosed)return;fallback=true;
      for(const file of [template,data].filter(f=>dirname(f)===directory)){
        const listener=(current,previous)=>{if(current.mtimeMs!==previous.mtimeMs||current.size!==previous.size)notifyWatch(directory,basename(file));};
        watchFile(file,{persistent:false,interval:1000},listener);watchers.push({close:()=>unwatchFile(file,listener)});
      }
    };
    try{
      const watcher=watch(directory,{persistent:false},(_event,name)=>{if(!name||watched.has(String(name)))notifyWatch(directory,String(name||''));});
      watcher.on('error',()=>{watcher.close();poll();});watchers.push(watcher);
    }catch{poll();}
  }
  const stopWatchers=()=>{
    if(watchersClosed)return;
    watchersClosed=true;clearTimeout(pending);
    for(const timer of watchReads)clearTimeout(timer);
    watchReads.clear();watchers.forEach(w=>w.close());
  };
  const server = http.createServer(async (request, response) => {
    let url;
    try{
      if(typeof request.url!=='string'||!request.url.startsWith('/')||request.url.startsWith('//')||request.url.startsWith('/\\'))throw new Error('Invalid request target');
      url=new URL(request.url,'http://127.0.0.1');
    }catch{sendJSON(response,400,{error:'Invalid request target'});return;}
    // Opaque preview documents can read only narrowly scoped public preview data.
    const previewRead = request.method==='GET' && request.headers.origin==='null' &&
      Boolean(resolvePreviewOrigin(request.headers.host)) && url.searchParams.getAll('__bls_read').length===1 &&
      url.searchParams.get('__bls_read')===frameFeedToken;
    const previewHeaders = previewRead ? {'Access-Control-Allow-Origin':'null',Vary:'Origin'} : {};
    // Locale catalogs contain only static strings, never workspace or account data.
    const localeHeaders = request.headers.origin==='null' && resolvePreviewOrigin(request.headers.host) ?
      {'Access-Control-Allow-Origin':'null',Vary:'Origin'} : {};
    if (url.pathname.startsWith('/__studio/cache/')) {
      const id=url.pathname.slice('/__studio/cache/'.length);
      if (!['GET','HEAD'].includes(request.method)) { response.writeHead(405,{Allow:'GET, HEAD'});response.end();return; }
      const asset=await assets.get(id);
      if (!asset) {
        const upstream=assets.onlineFallback(id);
        response.writeHead(upstream?302:404,{'Cache-Control':'no-store','Referrer-Policy':'no-referrer',...(upstream?{Location:upstream}:{})});
        response.end();return;
      }
      response.writeHead(200,{'Content-Type':asset.type,'Content-Length':asset.bytes.length,'X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=300',...(asset.type==='font/woff2'?{'Access-Control-Allow-Origin':'*'}:{})});
      response.end(request.method==='HEAD'?undefined:asset.bytes);return;
    }
    // ── Interface languages: every locales/<code>.json is picked up automatically ──
    if (url.pathname === '/__studio/i18n.js') {
      try { response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); response.end(await readFile(resolve(engineRoot, 'apps/shared/i18n.js'))); }
      catch { response.writeHead(404); response.end('Not found'); }
      return;
    }
    const module = /^\/__studio\/modules\/(feed-inspector|resource-inspector|studio-extras|layout-widget-editor|local-content-editor)\.js$/.exec(url.pathname);
    if (module) {
      if (!['GET','HEAD'].includes(request.method)) {response.writeHead(405,{Allow:'GET, HEAD'});response.end();return;}
      try {
        const js=await readFile(resolve(engineRoot,'apps/modules',module[1]+'.js'));
        response.writeHead(200,{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
        response.end(request.method==='HEAD'?undefined:js);
      } catch {response.writeHead(404);response.end('Not found');}
      return;
    }
    const bundledAsset = vendorAsset(url.pathname);
    if (bundledAsset && ['GET','HEAD'].includes(request.method)) {
      try {
        const bytes = await readFile(resolve(engineRoot, 'apps/vendor', bundledAsset.path));
        response.writeHead(200, { 'Content-Type': bundledAsset.type, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*', 'Content-Length': bytes.length });
        response.end(request.method === 'HEAD' ? undefined : bytes);
      } catch { response.writeHead(404); response.end('Bundled library not available'); }
      return;
    }
    if (url.pathname === '/__studio/api/locales' && request.method==='GET') {
      try { sendJSON(response, 200, await languagePacks.catalog(),localeHeaders); } catch { sendJSON(response, 500, { error: 'Could not read locales' }); }
      return;
    }
    const localeFile = /^\/__studio\/locales\/([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?)\.json$/.exec(url.pathname);
    if (localeFile && request.method==='GET') {
      try {
        sendJSON(response,200,await languagePacks.locale(localeFile[1]),localeHeaders);
      } catch { sendJSON(response, 404, { error: 'Unknown language' }); }
      return;
    }
    // Images copied locally by `npm run import` (file names are content hashes: nothing else is served).
    const asset = fileAsset.exec(url.pathname);
    if (asset) {
      try {
        const bytes = await readFile(resolve(root, 'fixtures/data/assets', asset[1]));
        const types = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif' };
        response.writeHead(200, { 'Content-Type': types[asset[1].split('.')[1]], 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
        response.end(bytes);
      } catch { response.writeHead(404); response.end('Not found'); }
      return;
    }
    // Local stand-in images for mock posts that have none (no network needed).
    const placeholder = placeholderAsset.exec(url.pathname);
    if (placeholder) {
      const palettes = [['#4f7cff','#7a5cff'],['#16a085','#2ecc71'],['#e67e22','#f1c40f'],['#e74c3c','#ff7aa8'],['#2c3e50','#4ca1af'],['#8e44ad','#c471ed']];
      const [from, to] = palettes[Number(placeholder[1]) % palettes.length];
      const ratio = /^(\d{1,5}):(\d{1,5})$/.exec(url.searchParams.get('ratio') || '');
      const W = 1280, H = ratio && Number(ratio[1]) && Number(ratio[2]) ? Math.min(2560, Math.max(120, Math.round(W * Number(ratio[2]) / Number(ratio[1])))) : 720;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/><circle cx="${W * .79}" cy="${H * .24}" r="${H * .21}" fill="#fff" fill-opacity=".14"/><circle cx="${W * .19}" cy="${H * .88}" r="${H * .32}" fill="#fff" fill-opacity=".10"/></svg>`;
      response.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
      response.end(svg);
      return;
    }
    if (url.pathname.startsWith('/__studio/api/')) {
      const origin = request.headers.origin;
      const port = server.address().port;
      const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`];
      const hostHeader = request.headers.host;
      // Even explicitly enabled LAN management must reject opaque and foreign origins.
      const peer=String(request.socket.remoteAddress||'');
      const peerIsLoopback=peer==='::1'||/^(?:\:\:ffff\:)?127\./i.test(peer);
      const localHost = peerIsLoopback&&allowedHosts.includes(hostHeader);
      const lanHost = allowLanApi && !allowedHosts.includes(hostHeader)&&resolvePreviewOrigin(hostHeader) && String(hostHeader).endsWith(':'+port);
      const callback=url.pathname==='/__studio/api/blogger/callback'&&request.method==='GET';
      const fetchSite=request.headers['sec-fetch-site'];
      if ((!localHost&&!lanHost) || (origin && origin !== `http://${hostHeader}`) || (!callback&&(fetchSite==='cross-site'||fetchSite==='same-site'))) { sendJSON(response, 403, { error: 'Local access only' }); return; }
      // Even trusted LAN management does not expose account credentials,
      // private Blogger reads or hosted mutations to another device.
      if(url.pathname.startsWith('/__studio/api/blogger/')&&!localHost){sendJSON(response,403,{error:'Blogger account features require local loopback access.'});return;}
      if (!['GET', 'POST', 'PUT', 'DELETE'].includes(request.method)) { sendJSON(response, 405, { error: 'Method not allowed' }); return; }
      try {
        if(url.pathname==='/__studio/api/translation-preview/start'||url.pathname==='/__studio/api/translation-preview/stop'){
          if(!localHost){sendJSON(response,403,{error:'Translation preview requires local loopback access.'});return;}
          if(request.method!=='POST'||!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type']||'')){sendJSON(response,405,{error:'Translation preview requires an explicit local POST.'});return;}
          const input=await readBody(request);
          if(url.pathname.endsWith('/stop')){
            const job=translationQueue.then(stopTranslation);translationQueue=job.catch(()=>{});await job;sendJSON(response,200,{active:false});return;
          }
          if(offline){sendJSON(response,409,{error:'Translation preview requires Online mode.'});return;}
          if(input?.confirmed!==true||typeof input.path!=='string'||input.path.length>2048){sendJSON(response,400,{error:'Confirm translation preview before opening it.'});return;}
          const job=translationQueue.then(async()=>{
            if(translationClosed)throw Object.assign(new Error('Translation preview unavailable.'),{status:503});
            const path=parsePreviewPath(input.path,'http://127.0.0.1');
            const snapshot=await save(async()=>{
              const [xml,{database}]=await Promise.all([readFile(template,'utf8'),getPreview(path)]);
              if(input.useDemo===true){
                if(!demoArabic)throw Object.assign(new Error('Demo content is unavailable.'),{status:404});
                const demo=localizePreview(demoArabic,previewLanguage(path.searchParams.get('__bls_lang')),demoArabic,demoEnglish).database;
                return {xml,database:demo,path:path.searchParams.has('m')?'/?m='+ (path.searchParams.get('m')==='0'?'0':'1'):'/',epoch:translationEpoch};
              }
              if(!canTranslatePublishedBlog(database.blog))throw Object.assign(new Error('Use demo content for a private or unverified imported blog.'),{status:403});
              return {xml,database,path:input.path,epoch:translationEpoch};
            });
            if(translationClosed||snapshot.epoch!==translationEpoch)throw Object.assign(new Error('Workspace changed; prepare translation preview again.'),{status:409});
            const session=await startTranslationPreview({template:snapshot.xml,database:snapshot.database,projectRoot:root,assetDirectory:resolve(root,'fixtures/data/assets'),engineRoot,initialPath:snapshot.path,adminHost:hostHeader});
            if(translationClosed||snapshot.epoch!==translationEpoch){session.close();throw Object.assign(new Error('Workspace changed; prepare translation preview again.'),{status:409});}
            stopTranslation();translationSession=session;return {active:true,url:session.url};
          });
          translationQueue=job.catch(()=>{});sendJSON(response,200,await job);return;
        }
        if(url.pathname.startsWith('/__studio/api/language-packs')){
          if(!localHost){sendJSON(response,403,{error:'Language pack management requires local loopback access.'});return;}
          const suffix=url.pathname.slice('/__studio/api/language-packs'.length);
          if(suffix===''&&request.method==='GET'){sendJSON(response,200,await languagePacks.list());return;}
          if(suffix==='/export'&&request.method==='GET'){sendJSON(response,200,await languagePacks.exported(url.searchParams.get('code')));return;}
          if(suffix==='/template'&&request.method==='GET'){sendJSON(response,200,await languagePacks.template());return;}
          if(['/inspect','/install','/remove'].includes(suffix)&&request.method==='POST'){
            if(!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type']||'')){sendJSON(response,415,{error:'Language packs require JSON.'});return;}
            const input=await readBody(request);
            const result=suffix==='/inspect'?await languagePacks.inspect(input?.pack):suffix==='/install'?await languagePacks.install(input?.pack,input?.confirmed):await languagePacks.remove(input?.code,input?.confirmed);
            sendJSON(response,200,result);return;
          }
          sendJSON(response,405,{error:'Method not allowed'});return;
        }
        if (url.pathname === '/__studio/api/resources' && request.method === 'GET') {
          const base=loopback(hostHeader);
          const page=parsePreviewPath(url.searchParams.get('path')||'/',base);
          const [xml,{database,labelAliases}]=await Promise.all([readFile(template,'utf8'),getPreview(page)]);
          const scope=previewScope(database,page,request,xml,base,labelAliases);
          const diagnostics=[],scriptNotes=[];
          const html=renderTemplate(xml,scope,{lenient:true,diagnostics,localCaptionImages:database.localCaptionImages,
            previewDocumentLanguage:previewLanguage(page.searchParams.get('__bls_lang')),
            onScriptPolicy:(outcome,locate,src)=>{
              if((outcome==='omitted'||outcome==='blogger-hosted')&&scriptNotes.length<300)scriptNotes.push({outcome,location:locate(),src});
            }
          });
          const report=await inspectResources(html,{root,engineRoot,page,assets,scriptNotes});
          sendJSON(response,200,{path:page.pathname+page.search,device:scope.blog.isMobile?'mobile':'desktop',
            language:scope.blog.language||'en',pageStatus:scope.view.isError?404:200,templateRevision:revisionOf(xml),
            renderWarnings:diagnostics.length,...report});return;
        }
        if ((url.pathname === '/__studio/api/theme' || url.pathname === '/__studio/api/theme/recovery') && request.method === 'GET') {
          const report=await save(async()=>{
            const {customizeBackup}=await recoveryPaths(),current=await readFile(template,'utf8');
            const recovery=await appearanceRecoveryReport(current,customizeBackup);
            return url.pathname.endsWith('/recovery')?recovery:{...inspectTheme(current),...recovery};
          });
          sendJSON(response,200,report);return;
        }
        if (url.pathname === '/__studio/api/theme/preview' && request.method === 'POST') {
          if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type']||'')) {sendJSON(response,415,{error:'Theme preview requires JSON'});return;}
          const input=await readBody(request),original=await readFile(template,'utf8');
          let next;try{if(revisionOf(original)!==input?.revision)throw new Error('Template changed; reload customization first');next=input?.changes&&typeof input.changes==='object'&&!Array.isArray(input.changes)&&!Object.keys(input.changes).length&&input.additionalCss===undefined?{xml:original}:changeTheme(original,input?.revision,input?.changes,input?.additionalCss);}catch(error){throw Object.assign(error,{status:error.message==='Template changed; reload customization first'?409:422});}
          const now=Date.now();
          for(const [id,draft] of themeDrafts)if(draft.expires<=now)themeDrafts.delete(id);
          while(themeDrafts.size>=4)themeDrafts.delete(themeDrafts.keys().next().value);
          const token=randomUUID();themeDrafts.set(token,{xml:next.xml,revision:input.revision,host:hostHeader,peer,expires:now+60000});
          sendJSON(response,200,{token});return;
        }
        if (url.pathname === '/__studio/api/theme' && request.method === 'PUT') {
          const input = await readBody(request);
          const result = await save(async () => {
            const original = await readFile(template, 'utf8');
            let next;try{next=changeTheme(original,input?.revision,input?.changes,input?.additionalCss);}catch(error){throw Object.assign(error,{status:error.message==='Template changed; reload customization first'?409:422});}
            if (next.xml === original) return { revision: next.revision };
            const tmp = template + '.' + randomUUID() + '.tmp';
            const {customizeBackup,historyDir}=await recoveryPaths();
            const tmpBackup = customizeBackup + '.' + randomUUID() + '.tmp',tmpMetadata=tmpBackup+'.json';
            try {
              await writeFile(tmpBackup, original, { flag: 'wx', mode:0o600 });
              await writeFile(tmpMetadata, JSON.stringify({before:customizationDigest(original),after:customizationDigest(next.xml)}), { flag: 'wx', mode:0o600 });
              await writeFile(tmp, next.xml, { flag: 'wx' });
              await rename(tmpBackup, customizeBackup);
              await rename(tmpMetadata, customizeBackup+'.json');
              await rename(tmp, template);
            } finally { await Promise.all([unlink(tmp).catch(() => {}), unlink(tmpBackup).catch(() => {}),unlink(tmpMetadata).catch(()=>{})]); }
            await recordSnapshot(historyDir, original, 'theme').catch(() => {});
            await syncActiveWorkspace(workspacesDir, { xml: next.xml }).catch(() => {});
            return { revision: next.revision };
          });
          notify(); sendJSON(response, 200, {ok:true, ...result}); return;
        }
        if (url.pathname === '/__studio/api/theme/restore' && request.method === 'POST') {
          const input=await readRecoveryInput(request);
          const result = await save(async () => {
            const current=await readFile(template,'utf8');assertRecoveryRevision(current,input);
            const {customizeBackup,historyDir}=await recoveryPaths();
            const recovery=await appearanceRecovery(current,customizeBackup),backup=recovery.xml;
            if(recovery.status==='none')throw Object.assign(new Error('No theme customization backup yet'),{status:404});
            if(recovery.status==='invalid')throw Object.assign(new Error('Appearance backup cannot be verified'),{status:409});
            if(recovery.status==='stale')throw Object.assign(new Error('Later template edits prevent quick appearance restore. Use template history.'),{status:409});
            if(input.revision!==revisionOf(current)||input.backupRevision!==recovery.backupRevision)throw Object.assign(new Error('Appearance backup changed. Reload customization and try again.'),{status:409});
            if(recovery.status==='legacy'&&!(input.allowLegacy===true&&input.revision===revisionOf(current)&&input.backupRevision===recovery.backupRevision))throw Object.assign(new Error('Confirm restoration of the full legacy appearance backup.'),{status:409});
            try{scanTemplate(backup);}catch(error){throw Object.assign(new Error('Backup is not valid XML: ' + error.message),{status:422});}
            if(current===backup)return {revision:revisionOf(current)};
            // Refuse to replace the working XML unless an exact readable copy
            // is recoverable from history, including legacy backup restores.
            try{
              const snapshot=await recordSnapshot(historyDir,current,'theme');
              if(!snapshot||await readSnapshot(historyDir,snapshot.id)!==current)throw new Error('Snapshot verification failed');
            }catch{throw Object.assign(new Error('Current template could not be backed up'),{status:409});}
            const tmp = template + '.' + randomUUID() + '.tmp';
            try { await writeFile(tmp, backup, { flag: 'wx' }); await rename(tmp, template); }
            finally { await unlink(tmp).catch(() => {}); }
            await syncActiveWorkspace(workspacesDir, { xml: backup }).catch(() => {});
            return { revision: revisionOf(backup) };
          });
          notify(); sendJSON(response, 200, { ok: true, ...result }); return;
        }
        if (url.pathname === '/__studio/api/template' && request.method === 'GET') {
          const xml = await readFile(template, 'utf8'),revision=revisionOf(xml);
          // The raw editor needs XML only on a changed revision. Keep the
          // original full/report response by default for existing clients.
          if(url.searchParams.get('report')==='0'){
            sendJSON(response,200,url.searchParams.get('revision')===revision?{revision,unchanged:true}:{xml,revision});return;
          }
          sendJSON(response, 200, { xml, revision,report: scanTemplate(xml) }); return;
        }
        if (url.pathname === '/__studio/api/template/presets' && request.method === 'GET') {
          const report=await save(async()=>{
            const active=await readFile(template,'utf8'),{templateBackup}=await recoveryPaths();
            return {presets:await listTemplatePresets(engineRoot,active),revision:revisionOf(active),canRestore:await hasRecoveryXml(templateBackup),cleaning:await cleaningStatus(engineRoot,active)};
          });
          sendJSON(response,200,report);return;
        }
        if (url.pathname === '/__studio/api/template/cleaning.xml' && request.method === 'GET') {
          const { xml } = await readTemplatePreset(engineRoot, 'cleaning');
          response.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Content-Disposition': 'attachment; filename="blogger-cleaning.xml"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
          response.end(xml); return;
        }
        const selectedPath = input => parsePreviewPath(input?.path ?? '/', loopback(request.headers.host) || 'http://localhost');
        const inspectRendered = (render, scope, options) => {
          try { render(scope,options); return {ok:true}; }
          catch(error) { return {ok:false,error:error.message,issue:describeTemplateIssue(error),
            ...(error.expression !== undefined ? {expression:error.expression,expressionOffset:error.offset} : {}),
            ...(error.templateLocation ? {location:error.templateLocation} : {})}; }
        };
        if (url.pathname === '/__studio/api/template/analyze' && request.method === 'POST') {
          const input = await readBody(request);
          let report;
          try { report = readTemplateReport(input?.xml); }
          catch(error) {
            if (!error.issue) throw error;
            sendJSON(response,error.status,{error:error.message,issue:error.issue});return;
          }
          const actualPath = selectedPath(input);
          const {database:db,labelAliases}=await getPreview(actualPath);
          const render = createTemplateRenderer(input.xml);
          const rootUrl = new URL('/',actualPath);
          const home = createPageScope(db, '/');
          const activeScope = previewScope(db,actualPath,request,input.xml,loopback(request.headers.host),labelAliases);
          const preview = inspectRendered(render,home);
          const current = {...inspectRendered(render,activeScope),path:actualPath.pathname+actualPath.search,
            mode:activeScope.blog.isMobile?'mobile':'desktop'};
          // Existing file imports can explicitly opt into a partial preview.
          let partial;
          try {
            const diagnostics = [];
            const homePartial = render(home, {lenient:true, diagnostics});
            const pagePartial = actualPath.pathname+actualPath.search===rootUrl.pathname ? homePartial : render(activeScope,{lenient:true,diagnostics});
            partial = {ok:homePartial.trim().length>0&&pagePartial.trim().length>0,diagnostics:diagnostics.slice(0,50),diagnosticCount:diagnostics.length};
          } catch(error) {partial={ok:false,error:error.message};}
          sendJSON(response,200,{report,preview,current,partial,coverage:analyzeTemplateCoverage(input.xml,db,report,render)});return;
        }
        if ((url.pathname === '/__studio/api/template/import' || url.pathname === '/__studio/api/template/presets/switch') && request.method === 'POST') {
          const input = await readBody(request), isPreset = url.pathname.endsWith('/switch');
          if (input?.revision !== undefined && typeof input.revision !== 'string') throw Object.assign(new Error('Invalid template revision'), {status:400});
          const {xml,preset} = isPreset ? await readTemplatePreset(engineRoot,input?.id) : {xml:input?.xml};
          let report;
          try {report=readTemplateReport(xml);}
          catch(error) {
            if (!error.issue) throw error;
            sendJSON(response,error.status,{error:error.message,issue:error.issue});return;
          }
          const actualPath=selectedPath(input);
          const {database:db,labelAliases}=await getPreview(actualPath);
          const render=createTemplateRenderer(xml);
          const previewOptions=!isPreset&&input?.allowPartial===true?{lenient:true,diagnostics:[]}:{};
          for (const scope of [createPageScope(db,'/'),previewScope(db,actualPath,request,xml,loopback(request.headers.host),labelAliases)]){
            const checked=inspectRendered(render,scope,previewOptions);
            if(!checked.ok){sendJSON(response,422,{error:'Preview failed: '+checked.error,issue:checked.issue});return;}
          }
          const result=await replaceTemplate(xml,input?.revision);
          sendJSON(response,200,{ok:true,...result,report,...(preset?{preset}:{})});return;
        }
        if (url.pathname === '/__studio/api/template/restore' && request.method === 'POST') {
          const input=await readBody(request);
          const result=await save(async()=>{
            const {templateBackup}=await recoveryPaths();
            let xml;
            try { xml=await readRecoveryXml(templateBackup); }
            catch(error) {
              if(error.code==='ENOENT') throw Object.assign(new Error('No previous template to restore'),{status:404});
              throw error;
            }
            readTemplateReport(xml);
            return replaceTemplateUnlocked(xml,input?.revision);
          });
          sendJSON(response,200,{ok:true,...result});return;
        }
        if (url.pathname === '/__studio/api/layout' && request.method === 'GET') {
          const report=await save(async()=>{
            const xml=await readFile(template,'utf8'),revision=revisionOf(xml);
            // The tools selector can reuse its exact revision snapshot; all
            // normal layout callers still receive complete recovery metadata.
            if(url.searchParams.get('choicesRevision')===revision)return {revision,unchanged:true};
            let layout;try{layout=analyzeLayout(xml);}catch(error){throw Object.assign(new Error('Template XML is invalid: '+error.message),{status:422});}
            const {layoutBackup}=await recoveryPaths();
            return {revision,canRestore:await hasRecoveryXml(layoutBackup),...layout};
          });
          sendJSON(response,200,report);return;
        }
        if (url.pathname === '/__studio/api/layout' && request.method === 'PUT') {
          const input = await readBody(request);
          if (!input || typeof input !== 'object' || typeof input.revision !== 'string') throw Object.assign(new Error('Missing layout revision'), {status:400});
          const result = await save(async () => {
            const original = await readFile(template, 'utf8');
            if (revisionOf(original) !== input.revision) throw Object.assign(new Error('The template changed on disk after the layout was loaded. Reload the layout and try again.'), {status:409});
            let applied; try { applied = applyLayout(original, input); } catch (error) { throw Object.assign(new Error(error.message), {status: error instanceof LayoutError ? error.status : 422}); }
            if (!applied.changed) return { changed:false, revision: input.revision };
            // A template that only renders leniently (partial import) is checked leniently; otherwise keep the strict check.
            const db = await readDatabase();
            let strict = true; try { renderTemplate(original, createPageScope(db, '/')); } catch { strict = false; }
            try { renderTemplate(applied.xml, createPageScope(db, '/'), strict ? {} : {lenient:true, diagnostics:[]}); }
            catch (error) { throw Object.assign(new Error('Preview failed: ' + error.message), {status:422}); }
            const {layoutBackup,historyDir}=await recoveryPaths();
            const tmp = template + '.' + randomUUID() + '.tmp',tmpBackup=layoutBackup+'.'+randomUUID()+'.tmp';
            try { await writeFile(tmp, applied.xml, {flag:'wx'}); await writeFile(tmpBackup, original, {flag:'wx'}); await rename(tmpBackup,layoutBackup); await rename(tmp, template); }
            finally { await Promise.all([unlink(tmp).catch(()=>{}),unlink(tmpBackup).catch(()=>{})]); }
            await recordSnapshot(historyDir, original, 'layout').catch(() => {});
            await syncActiveWorkspace(workspacesDir, { xml: applied.xml }).catch(() => {});
            return { changed:true, revision: revisionOf(applied.xml) };
          });
          notify(); sendJSON(response, 200, { ok:true, ...result }); return;
        }
        if (url.pathname === '/__studio/api/layout/restore' && request.method === 'POST') {
          const input=await readRecoveryInput(request);
          await save(async () => {
            const current=await readFile(template,'utf8');assertRecoveryRevision(current,input);
            const {layoutBackup,historyDir}=await recoveryPaths();
            let backup; try { backup = await readRecoveryXml(layoutBackup); } catch(error) {if(error.code==='ENOENT')throw Object.assign(new Error('No layout backup yet'), {status:404});throw error; }
            try { scanTemplate(backup); } catch (error) { throw Object.assign(new Error('Backup is not valid XML: ' + error.message), {status:422}); }
            const tmp=template+'.'+randomUUID()+'.tmp';
            if(current===backup)return;
            try{await writeFile(tmp,backup,{flag:'wx',mode:0o600});await rename(tmp,template);}
            finally{await unlink(tmp).catch(()=>{});}
            await recordSnapshot(historyDir,current,'layout').catch(()=>{});
            await syncActiveWorkspace(workspacesDir,{xml:backup}).catch(()=>{});
          });
          notify(); sendJSON(response, 200, { ok:true }); return;
        }
        if (url.pathname === '/__studio/api/preview-data' && request.method === 'GET') {
          const {database:db}=await getPreview(url);
          sendJSON(response,200,{language:db.blog?.language||'en',
            posts:(db.posts||[]).map(({id,url,title,labels,published,draft,status,isPrivate})=>({id,url,title,labels,published,draft,status,isPrivate})),
            pages:(db.pages||[]).map(({url,draft})=>({url,draft}))});return;
        }
        if (url.pathname === '/__studio/api/data' && request.method === 'GET') { sendJSON(response, 200, await readDatabase()); return; }
        if (url.pathname === '/__studio/api/blog' && request.method === 'PUT') {
          const input = await readBody(request);
          const result = await save(async () => {
            const db = await readDatabase();
            if (!input || typeof input !== 'object') throw Object.assign(new Error('Invalid blog'), {status:400});
            const next = {
              ...db.blog,
              title: cleanText(input.title, 'blog title', 200),
              description: typeof input.description === 'string' && input.description.length <= 1000 ? input.description : (() => { throw Object.assign(new Error('Invalid description'), {status:400}); })(),
              url: cleanText(input.url, 'blog URL', 300),
              language: cleanText(input.language, 'language', 30)
            };
            if (!/^https?:\/\//.test(next.url)) throw Object.assign(new Error('Invalid blog URL'), {status:400});
            if (input.metaDescription !== undefined) {
              if (typeof input.metaDescription !== 'string' || input.metaDescription.length > 500) throw Object.assign(new Error('Invalid metaDescription'), {status:400});
              next.metaDescription = input.metaDescription.trim();
            }
            if (input.authorName !== undefined) {
              if (typeof input.authorName !== 'string' || input.authorName.length > 120) throw Object.assign(new Error('Invalid authorName'), {status:400});
              next.authorName = input.authorName.trim();
            }
            if (input.jumpLinkMessage !== undefined) {
              if (typeof input.jumpLinkMessage !== 'string' || input.jumpLinkMessage.length > 80) throw Object.assign(new Error('Invalid jumpLinkMessage'), {status:400});
              next.jumpLinkMessage = input.jumpLinkMessage.trim();
            }
            if (input.postsPerPage !== undefined) {
              if (input.postsPerPage === '') delete next.postsPerPage;
              else {
                const n = Number(input.postsPerPage);
                if (!Number.isInteger(n) || n < 1 || n > 100) throw Object.assign(new Error('Invalid postsPerPage (1-100)'), {status:400});
                next.postsPerPage = n;
              }
            }
            db.blog = next;
            await persist(db);
            return db.blog;
          });
          notify(); sendJSON(response, 200, result); return;
        }
        // Unsaved content preview. Only read the current template and a fresh
        // database snapshot; never persist the candidate, execute scripts, or
        // contact Blogger. The dashboard displays a network-disabled snapshot.
        if (url.pathname === '/__studio/api/content/preview' && request.method === 'POST') {
          if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type']||'')) {sendJSON(response,415,{error:'Content preview requires JSON'});return;}
          const input=await readBody(request);
          if(!input||!['post','page'].includes(input.kind)||!input.content||typeof input.content!=='object'||Array.isArray(input.content)||!(input.id==null||typeof input.id==='string'))throw Object.assign(new Error('Invalid content preview'),{status:400});
          const result=await save(async()=>{
            const [xml,db]=await Promise.all([readFile(template,'utf8'),readDatabase()]);
            const post=input.kind==='post',list=post?db.posts:(db.pages??=[]);
            const index=input.id==null?-1:list.findIndex(item=>String(item.id)===input.id);
            if(input.id!=null&&(index<0||list.some((item,i)=>i!==index&&String(item.id)===input.id)))throw Object.assign(new Error('Content changed; reopen the editor'),{status:409});
            const previous=index<0?null:list[index];
            const fields=post?validatePost(input.content,list,previous):validatePage(input.content,list,previous);
            const item={...(previous||{id:randomUUID()}),...fields};
            if(index<0)list.push(item);else list[index]=item;
            const base=resolvePreviewOrigin(request.headers.host);
            const page=new URL(item.url,base||'http://localhost');page.searchParams.set('preview','1');
            if(input.mobile===true)page.searchParams.set('m','1');
            const lang=previewLanguage(input.language);
            const scope=previewScope(db,page,request,xml,base);
            if(scope.view.isError)throw Object.assign(new Error('Content preview unavailable'),{status:422});
            const html=renderTemplate(xml,scope,{lenient:true,diagnostics:[],localCaptionImages:db.localCaptionImages,previewDocumentLanguage:lang,allowCdnScripts:false,allowTranslate:false});
            return {html,language:lang||scope.blog.language||'en',direction:String(lang||scope.blog.language||'en').toLowerCase().startsWith('ar')?'rtl':scope.blog.languageDirection||'ltr'};
          });
          sendJSON(response,200,result);return;
        }
        if (url.pathname === '/__studio/api/posts' && request.method === 'POST') {
          const input = await readBody(request);
          const result = await save(async () => { const db = await readDatabase(); const fields = validatePost(input, db.posts); const post = { id: randomUUID(), ...fields }; db.posts.push(post); await persist(db); return post; }); notify(); sendJSON(response, 201, result); return;
        }
        const match = /^\/__studio\/api\/posts\/([^/]+)$/.exec(url.pathname);
        if (match && ['PUT','DELETE'].includes(request.method)) {
          const input = request.method === 'PUT' ? await readBody(request) : null;
          const result = await save(async () => { const db = await readDatabase(); const id=decodeURIComponent(match[1]);const index=db.posts.findIndex(p=>String(p.id)===id);if(index<0)throw Object.assign(new Error('Post not found'),{status:404});if(db.posts.some((p,i)=>i!==index&&String(p.id)===id))throw Object.assign(new Error('Ambiguous post ID; repair duplicate identifiers before editing'),{status:409});const previous=db.posts[index]; if (request.method === 'PUT') db.posts[index] = { ...previous, ...validatePost(input, db.posts, previous) }; else db.posts.splice(index, 1); await persist(db); return { id: previous.id, deleted: request.method === 'DELETE' }; }); notify(); sendJSON(response, 200, result); return;
        }
        // Static Pages CRUD
        if (url.pathname === '/__studio/api/pages' && request.method === 'GET') {
          const db = await readDatabase(); sendJSON(response, 200, { pages: Array.isArray(db.pages) ? db.pages : [] }); return;
        }
        if (url.pathname === '/__studio/api/pages' && request.method === 'POST') {
          const input = await readBody(request);
          const result = await save(async () => {
            const db = await readDatabase();
            db.pages = Array.isArray(db.pages) ? db.pages : [];
            const page={id:randomUUID(),...validatePage(input,db.pages),published:new Date().toISOString().slice(0,10)};
            db.pages.push(page); await persist(db); return page;
          });
          notify(); sendJSON(response, 201, result); return;
        }
        const pageMatch = /^\/__studio\/api\/pages\/([^/]+)$/.exec(url.pathname);
        if (pageMatch && ['PUT','DELETE'].includes(request.method)) {
          const input = request.method === 'PUT' ? await readBody(request) : null;
          const result = await save(async () => {
            const db = await readDatabase();
            db.pages = Array.isArray(db.pages) ? db.pages : [];
            const targetId = decodeURIComponent(pageMatch[1]);
            const idx = db.pages.findIndex(p => String(p.id) === targetId);
            if (idx < 0) throw Object.assign(new Error('Page not found'), {status:404});
            if(db.pages.some((p,i)=>i!==idx&&String(p.id)===targetId))throw Object.assign(new Error('Ambiguous page ID; repair duplicate identifiers before editing'),{status:409});
            if (request.method === 'DELETE') { const [removed] = db.pages.splice(idx, 1); await persist(db); return { id: removed.id, deleted: true }; }
            db.pages[idx]={...db.pages[idx],...validatePage(input,db.pages,db.pages[idx])};
            await persist(db); return db.pages[idx];
          });
          notify(); sendJSON(response, 200, result); return;
        }
        // Comments CRUD (supports threaded replies via inReplyTo)
        if (url.pathname === '/__studio/api/comments' && request.method === 'GET') {
          const db = await readDatabase(); sendJSON(response, 200, { comments: Array.isArray(db.comments) ? db.comments : [] }); return;
        }
        if (url.pathname === '/__studio/api/comments' && request.method === 'POST') {
          const input = await readBody(request);
          const result = await save(async () => {
            const db = await readDatabase();
            db.comments = Array.isArray(db.comments) ? db.comments : [];
            const postId = cleanText(String(input?.postId || ''), 'postId', 120);
            if (!db.posts.some(p => String(p.id) === postId)) throw Object.assign(new Error('Target post not found'), {status:404});
            const author = cleanText(typeof input?.author === 'string' ? input.author : input?.author?.name || 'Reader', 'author', 120);
            const body = cleanText(input?.body, 'comment body', 5000);
            const inReplyTo = input?.inReplyTo ? String(input.inReplyTo).slice(0, 120) : undefined;
            const comment = { id: randomUUID(), postId, ...(inReplyTo ? { inReplyTo } : {}), author, body, published: new Date().toISOString() };
            db.comments.push(comment); await persist(db); return comment;
          });
          notify(); sendJSON(response, 201, result); return;
        }
        const commentMatch = /^\/__studio\/api\/comments\/([^/]+)$/.exec(url.pathname);
        if (commentMatch && ['PUT','DELETE'].includes(request.method)) {
          const input = request.method === 'PUT' ? await readBody(request) : null;
          const result = await save(async () => {
            const db = await readDatabase();
            db.comments = Array.isArray(db.comments) ? db.comments : [];
            const targetId = decodeURIComponent(commentMatch[1]);
            const idx = db.comments.findIndex(c => String(c.id) === targetId);
            if (idx < 0) throw Object.assign(new Error('Comment not found'), {status:404});
            if (request.method === 'PUT') {
              const author = cleanText(typeof input?.author === 'string' ? input.author : input?.author?.name || db.comments[idx].author || 'Reader', 'author', 120);
              const body = cleanText(input?.body, 'comment body', 5000);
              db.comments[idx] = { ...db.comments[idx], author, body, updated: new Date().toISOString() };
              await persist(db); return db.comments[idx];
            }
            db.comments = db.comments.filter(c => String(c.id) !== targetId && String(c.inReplyTo || '') !== targetId);
            await persist(db); return { id: targetId, deleted: true };
          });
          notify(); sendJSON(response, 200, result); return;
        }
        // Blogger Upload Validator, XML Export, Raw XML Save, Diff, and History
        if (url.pathname === '/__studio/api/template/validate' && request.method === 'GET') {
          const xml = await readFile(template, 'utf8');
          sendJSON(response, 200, validateForBlogger(xml)); return;
        }
        if (url.pathname === '/__studio/api/template/quality' && request.method === 'GET') {
          const base = resolvePreviewOrigin(hostHeader) || `http://127.0.0.1:${port}`;
          const page = parsePreviewPath(url.searchParams.get('path') || '/', base);
          const [xml, { database, labelAliases }] = await Promise.all([readFile(template, 'utf8'), getPreview(page)]);
          const scope = previewScope(database, page, request, xml, base, labelAliases);
          const html = renderTemplate(xml, scope, {
            previewDocumentLanguage: previewLanguage(page.searchParams.get('__bls_lang')),
            lenient: true,
            diagnostics: [],
            localCaptionImages: database.localCaptionImages
          });
          sendJSON(response, 200, { path: page.pathname + page.search, ...auditTemplateQuality(html, xml) }); return;
        }
        if (url.pathname === '/__studio/api/template/audit' && request.method === 'GET') {
          const base = resolvePreviewOrigin(hostHeader) || `http://127.0.0.1:${port}`;
          const device = url.searchParams.get('device') === 'desktop' ? 'desktop' : 'mobile';
          const page = parsePreviewPath(url.searchParams.get('path') || '/', base);
          if (device === 'mobile') page.searchParams.set('m', '1'); else page.searchParams.set('m', '0');
          const [xml, { database, labelAliases }] = await Promise.all([readFile(template, 'utf8'), getPreview(page)]);
          const scope = createPageScope(database, page.pathname, {
            mobile: device === 'mobile',
            preview: page.searchParams.get('preview') === '1',
            origin: base,
            query: page.searchParams.get('q'),
            params: page.searchParams,
            labelAliases,
            defaultPageSize: xml.includes("class='blog-posts'") && xml.includes("aria-label='Load More Posts'") ? 7 : undefined
          });
          const html = renderTemplate(xml, scope, {
            previewDocumentLanguage: previewLanguage(page.searchParams.get('__bls_lang')),
            lenient: true,
            diagnostics: [],
            localCaptionImages: database.localCaptionImages
          });
          sendJSON(response, 200, auditPageLocal(html, xml, { device, path: page.pathname })); return;
        }
        if (url.pathname === '/__studio/api/template/export' && request.method === 'GET') {
          const xml = await readFile(template, 'utf8');
          response.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Content-Disposition': 'attachment; filename="blogger-theme.xml"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
          response.end(xml); return;
        }
        if (url.pathname === '/__studio/api/template/raw' && request.method === 'PUT') {
          const input = await readBody(request);
          const xml = input?.xml;
          readTemplateReport(xml);
          const result = await replaceTemplate(xml, input?.revision);
          sendJSON(response, 200, { ok: true, ...result, validation: validateForBlogger(xml) }); return;
        }
        if (url.pathname === '/__studio/api/history' && request.method === 'GET') {
          sendJSON(response,200,{snapshots:await save(async()=>listSnapshots((await recoveryPaths()).historyDir))});return;
        }
        if (url.pathname === '/__studio/api/template/diff' && request.method === 'GET') {
          const id = url.searchParams.get('id') || '';
          const report=await save(async()=>{
            const {historyDir}=await recoveryPaths(),before=await readSnapshot(historyDir,id);
            if(before===null)throw Object.assign(new Error('Snapshot not found'),{status:404});
            return {id,...diffLines(before,await readFile(template,'utf8'))};
          });
          sendJSON(response,200,report);return;
        }
        if (url.pathname === '/__studio/api/history/restore' && request.method === 'POST') {
          const input = await readBody(request);
          const result=await save(async()=>{
            const {historyDir}=await recoveryPaths();
            const snapshot=await readSnapshot(historyDir,input?.id);
            if(snapshot===null)throw Object.assign(new Error('Snapshot not found'),{status:404});
            readTemplateReport(snapshot);
            return replaceTemplateUnlocked(snapshot,input?.revision);
          });
          sendJSON(response, 200, { ok: true, ...result }); return;
        }
        // Layout Widget Add / Delete / Duplicate
        if (url.pathname === '/__studio/api/layout/widget/add' && request.method === 'POST') {
          const input = await readBody(request);
          const result = await save(async () => {
            const original = await readFile(template, 'utf8');
            if (input?.revision && revisionOf(original) !== input.revision) throw Object.assign(new Error('Template changed; reload layout'), {status:409});
            let added; try { added = addWidget(original, input); } catch (e) { throw Object.assign(new Error(e.message), {status: e instanceof LayoutError ? e.status : 400}); }
            const {layoutBackup,historyDir}=await recoveryPaths();
            const tmp = template + '.' + randomUUID() + '.tmp',tmpBackup=layoutBackup+'.'+randomUUID()+'.tmp';
            try { await writeFile(tmp, added.xml, {flag:'wx'}); await writeFile(tmpBackup, original, {flag:'wx'}); await rename(tmpBackup,layoutBackup); await rename(tmp, template); }
            finally { await Promise.all([unlink(tmp).catch(()=>{}),unlink(tmpBackup).catch(()=>{})]); }
            await recordSnapshot(historyDir, original, 'layout').catch(() => {});
            await syncActiveWorkspace(workspacesDir, { xml: added.xml }).catch(() => {});
            return { id: added.id, revision: added.revision };
          });
          notify(); sendJSON(response, 200, { ok: true, ...result }); return;
        }
        if (url.pathname === '/__studio/api/layout/widget/delete' && request.method === 'POST') {
          const input = await readBody(request);
          const result = await save(async () => {
            const original = await readFile(template, 'utf8');
            if (input?.revision && revisionOf(original) !== input.revision) throw Object.assign(new Error('Template changed; reload layout'), {status:409});
            let del; try { del = deleteWidget(original, input?.id); } catch (e) { throw Object.assign(new Error(e.message), {status: e instanceof LayoutError ? e.status : 400}); }
            const {layoutBackup,historyDir}=await recoveryPaths();
            const tmp = template + '.' + randomUUID() + '.tmp',tmpBackup=layoutBackup+'.'+randomUUID()+'.tmp';
            try { await writeFile(tmp, del.xml, {flag:'wx'}); await writeFile(tmpBackup, original, {flag:'wx'}); await rename(tmpBackup,layoutBackup); await rename(tmp, template); }
            finally { await Promise.all([unlink(tmp).catch(()=>{}),unlink(tmpBackup).catch(()=>{})]); }
            await recordSnapshot(historyDir, original, 'layout').catch(() => {});
            await syncActiveWorkspace(workspacesDir, { xml: del.xml }).catch(() => {});
            return { deletedId: del.deletedId, revision: del.revision };
          });
          notify(); sendJSON(response, 200, { ok: true, ...result }); return;
        }
        if (url.pathname === '/__studio/api/layout/widget/duplicate' && request.method === 'POST') {
          const input = await readBody(request);
          const result = await save(async () => {
            const original = await readFile(template, 'utf8');
            if (input?.revision && revisionOf(original) !== input.revision) throw Object.assign(new Error('Template changed; reload layout'), {status:409});
            let dup; try { dup = duplicateWidget(original, input?.id, {respectConstraints:input?.respectConstraints}); } catch (e) { throw Object.assign(new Error(e.message), {status: e instanceof LayoutError ? e.status : 400}); }
            const {layoutBackup,historyDir}=await recoveryPaths();
            const tmp = template + '.' + randomUUID() + '.tmp',tmpBackup=layoutBackup+'.'+randomUUID()+'.tmp';
            try { await writeFile(tmp, dup.xml, {flag:'wx'}); await writeFile(tmpBackup, original, {flag:'wx'}); await rename(tmpBackup,layoutBackup); await rename(tmp, template); }
            finally { await Promise.all([unlink(tmp).catch(()=>{}),unlink(tmpBackup).catch(()=>{})]); }
            await recordSnapshot(historyDir, original, 'layout').catch(() => {});
            await syncActiveWorkspace(workspacesDir, { xml: dup.xml }).catch(() => {});
            return { id: dup.id, revision: dup.revision };
          });
          notify(); sendJSON(response, 200, { ok: true, ...result }); return;
        }
        // Workspaces CRUD / Switch
        if (url.pathname === '/__studio/api/workspaces' && request.method === 'GET') {
          sendJSON(response, 200, { workspaces: await listWorkspaces(workspacesDir) }); return;
        }
        if (url.pathname === '/__studio/api/workspaces' && request.method === 'POST') {
          const input = await readBody(request);
          const meta=await save(async()=>{
            const [xml,db]=await Promise.all([readFile(template,'utf8'),readDatabase()]);
            return createWorkspace(workspacesDir,{id:input?.id,name:input?.name,xml,database:db});
          });
          sendJSON(response,201,{ok:true,workspace:meta});return;
        }
        if (url.pathname === '/__studio/api/workspaces/switch' && request.method === 'POST') {
          const input=await readBody(request);
          // Keep the selection, XML and content transition in a single write
          // operation. No other queued editor/import request can write to the
          // wrong workspace between those steps.
          const meta=await save(async()=>{
            const ws=await readWorkspace(workspacesDir,input?.id);
            const previousId=await getActiveWorkspaceId(workspacesDir);
            const [previousXml,previousDb]=await Promise.all([readFile(template,'utf8'),readDatabase()]);
            if(previousId===ws.meta.id){
              // The working copy is authoritative, including external editor saves.
              if(!await syncActiveWorkspace(workspacesDir,{xml:previousXml,database:previousDb}))throw Object.assign(new Error('Unable to save the active workspace; no switch was made'),{status:409});
              return ws.meta;
            }
            readTemplateReport(ws.xml);
            if(previousId&&!await syncActiveWorkspace(workspacesDir,{xml:previousXml,database:previousDb}))throw Object.assign(new Error('Unable to save the active workspace; no switch was made'),{status:409});
            // The initial unsaved working copy is not a named workspace. Keep
            // its prior XML and content recoverable on disk before replacing
            // them, without displaying those records in the selected project.
            if(!previousId&&(previousXml!==ws.xml||JSON.stringify(previousDb)!==JSON.stringify(ws.database))){
              const {historyDir,contentBackupsDir}=await recoveryPaths();
              if(previousXml!==ws.xml)await recordSnapshot(historyDir,previousXml,'switch');
              if(JSON.stringify(previousDb)!==JSON.stringify(ws.database))await backupLocalContent(contentBackupsDir,previousDb);
            }
            let templateChanged=false,dataChanged=false;
            try{
              const result=await replaceTemplateUnlocked(ws.xml,revisionOf(previousXml),{syncWorkspace:false,emit:false,recordRecovery:false});
              templateChanged=result.changed;
              await persist(ws.database,{syncWorkspace:false});dataChanged=true;
              await setActiveWorkspaceId(workspacesDir,ws.meta.id);
            }catch(error){
              // A failed second write should not leave a partly switched working copy.
              // Refuse to overwrite newer edits if the active file changed externally.
              if(templateChanged)await replaceTemplateUnlocked(previousXml,revisionOf(ws.xml),{syncWorkspace:false,emit:false,recordRecovery:false}).catch(()=>{});
              if(dataChanged)await persist(previousDb,{syncWorkspace:false}).catch(()=>{});
              throw error;
            }
            translationEpoch++;stopTranslation();
            return ws.meta;
          });
          notify();sendJSON(response,200,{ok:true,workspace:meta});return;
        }
        const wsMatch = /^\/__studio\/api\/workspaces\/([^/]+)$/.exec(url.pathname);
        if (wsMatch && request.method === 'DELETE') {
          const result=await save(async()=>{
            const deleted=await deleteWorkspace(workspacesDir,decodeURIComponent(wsMatch[1]));
            if(deleted.activeDetached){translationEpoch++;stopTranslation();}
            return deleted;
          });
          sendJSON(response,200,result);return;
        }
        // Direct filesystem I/O is only available for the user's explicitly selected CLI project.
        // Even when LAN admin APIs are enabled, this file interface is loopback-only.
        if(url.pathname==='/__studio/api/project-files'&&request.method==='GET'){
          if(!projectDirectory){sendJSON(response,200,{enabled:false});return;}
          if(!localHost)throw Object.assign(new Error('Project files require local loopback access'),{status:403});
          const {themeRevision,contentBackups}=await save(async()=>({themeRevision:revisionOf(await readFile(template,'utf8')),contentBackups:await listContentBackups((await recoveryPaths()).contentBackupsDir)}));
          const data=await listProjectFiles(projectDirectory,template);
          sendJSON(response,200,{enabled:true,...data,themeRevision,contentBackups});return;
        }
        if(url.pathname==='/__studio/api/project-files/import'&&request.method==='POST'){
          if(!projectDirectory||!localHost)throw Object.assign(new Error('Open Studio from a project folder with bls start'),{status:403});
          const input=await readBody(request);
          const selected=await readProjectImport(projectDirectory,input?.path,input?.stamp,template);
          if(selected.kind==='theme'){
            if(typeof input?.revision!=='string')throw Object.assign(new Error('Refresh the project file list before importing'),{status:409});
            const report=readTemplateReport(selected.xml);
            const renderer=createTemplateRenderer(selected.xml),db=await readDatabase();
            try{renderer(createPageScope(db,'/'),{lenient:true,diagnostics:[]});}
            catch(e){throw Object.assign(new Error('Preview failed: '+e.message),{status:422});}
            const result=await replaceTemplate(selected.xml,input.revision);
            sendJSON(response,200,{ok:true,kind:'theme',...result,report});return;
          }
          if(selected.kind==='plugin'){
            if(!['archive','install'].includes(input?.mode))throw Object.assign(new Error('Choose save or install'),{status:400});
            const result=await save(async()=>{
              const archive=await archivePlugin(root,selected.input);
              if(input.mode==='archive')return {archive};
              const plugin=await installPlugin(root,selected.input);
              return {archive,plugin};
            });
            sendJSON(response,201,{ok:true,kind:'plugin',...result});return;
          }
          const result=await save(async()=>{
            const previous=await readDatabase();
            const merged=mergeProjectContent(previous,selected.kind,selected.content,input?.mode);
            const assetReport=await restoreProjectAssets(selected.source,selected.content.assets,resolve(root,'fixtures/data/assets'),selected.content.data);
            if(selected.kind==='blog'||merged.added){
              await backupLocalContent((await recoveryPaths()).contentBackupsDir,previous);
              await persist(merged.database);
            }
            return {added:merged.added,skipped:merged.skipped,assets:assetReport,posts:merged.database.posts.length,pages:merged.database.pages?.length??0};
          });
          notify();sendJSON(response,200,{ok:true,kind:selected.kind,...result});return;
        }
        if(url.pathname==='/__studio/api/project-files/restore-content'&&request.method==='POST'){
          if(!projectDirectory||!localHost)throw Object.assign(new Error('Open Studio from a project folder with bls start'),{status:403});
          const input=await readBody(request);
          const result=await save(async()=>{
            const {contentBackupsDir}=await recoveryPaths();
            const restored=await readContentBackup(contentBackupsDir,input?.id,input?.stamp);
            await backupLocalContent(contentBackupsDir,await readDatabase());
            await persist(restored);return {posts:restored.posts.length,pages:restored.pages.length,comments:restored.comments.length};
          });
          notify();sendJSON(response,200,{ok:true,kind:'blog',...result});return;
        }
        if(url.pathname==='/__studio/api/project-files/export'&&request.method==='POST'){
          if(!projectDirectory||!localHost)throw Object.assign(new Error('Open Studio from a project folder with bls start'),{status:403});
          const input=await readBody(request),kind=input?.kind;
          const exported=await save(async()=>{
            if(kind==='theme')return writeProjectExport(projectDirectory,'theme','xml',await readFile(template));
            if(kind==='plugin-library')return writeProjectExport(projectDirectory,kind,'zip',await backupLibrary(root));
            return contentExport(projectDirectory,kind,await readDatabase(),resolve(root,'fixtures/data/assets'));
          });
          sendJSON(response,201,{ok:true,kind,...exported});return;
        }
        // Plugins Registry & safe local UI module loader
        if (url.pathname === '/__studio/api/plugins' && request.method === 'GET') {
          sendJSON(response, 200, { plugins: await listPlugins(root) }); return;
        }
        if(url.pathname==='/__studio/api/plugins/example.zip'&&request.method==='GET'){
          const bytes=await readFile(resolve(engineRoot,'examples/plugins/studio-theme-stats.zip'));
          response.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="studio-theme-stats.zip"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
          response.end(bytes);return;
        }
        if (url.pathname === '/__studio/api/plugins/import' && request.method === 'POST') {
          const input=await readBody(request);
          const plugin=await save(async()=>{
            // ZIP imports are archived byte-for-byte before installation. Folder imports retain their existing limits.
            if(input?.kind==='zip')await archivePlugin(root,input);
            return installPlugin(root,input);
          });
          sendJSON(response,201,{plugin});return;
        }
        // Both plugin panels render one coherent snapshot, serialized with mutations.
        if(url.pathname==='/__studio/api/plugins/snapshot'&&request.method==='GET'){
          const snapshot=await save(async()=>{
            const plugins=await listPlugins(root);
            try{
              const revision=await pluginLibraryRevision(root);
              return {plugins,...await listPluginLibrary(root,plugins),revision,libraryPath};
            }catch(error){return {plugins,libraryError:error.message};}
          });
          sendJSON(response,200,snapshot);return;
        }
        if(url.pathname==='/__studio/api/plugin-library/revision'&&request.method==='GET'){
          sendJSON(response,200,{revision:await pluginLibraryRevision(root)});return;
        }
        // Local archive storage is separate from installed plugins and permission state.
        if(url.pathname==='/__studio/api/plugin-library'&&request.method==='GET'){
          sendJSON(response,200,{...await listPluginLibrary(root),libraryPath});return;
        }
        if(url.pathname==='/__studio/api/plugin-library/import'&&request.method==='POST'){
          const input=await readBody(request);
          sendJSON(response,201,{archive:await save(()=>archivePlugin(root,input))});return;
        }
        if(url.pathname==='/__studio/api/plugin-library/backup.zip'&&request.method==='GET'){
          const bytes=await backupLibrary(root);
          response.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="studio-plugin-library.zip"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
          response.end(bytes);return;
        }
        const libraryAction=/^\/__studio\/api\/plugin-library\/([^/]+)\/(install|download|remove)$/.exec(url.pathname);
        if(libraryAction){
          const name=decodeURIComponent(libraryAction[1]),action=libraryAction[2];
          if(action==='download'&&request.method==='GET'){
            const {archive,bytes}=await getLibraryArchive(root,name,url.searchParams.get('sha256')??undefined);
            response.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="'+archive.id+'-'+archive.version+'-plugin.zip"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
            response.end(bytes);return;
          }
          if((action==='install'||action==='remove')&&request.method==='POST'){
            const input=await readBody(request);
            if(action==='install'){sendJSON(response,201,{plugin:await save(()=>installLibraryArchive(root,name,input?.sha256))});return;}
            sendJSON(response,200,await save(()=>removeLibraryArchive(root,name,input?.sha256)));return;
          }
        }
        const pluginAction = /^\/__studio\/api\/plugins\/([^/]+)\/(state|frame)$/.exec(url.pathname);
        if(pluginAction){
          const id=decodeURIComponent(pluginAction[1]);
          if(pluginAction[2]==='state'&&request.method==='PUT'){
            const input=await readBody(request);
            sendJSON(response,200,{plugin:await save(()=>setPluginEnabled(root,id,input))});return;
          }
          if(pluginAction[2]==='frame'&&request.method==='GET'){
            // A browser must launch the plugin inside Studio's restrictive
            // parent frame policy, not as a standalone executable document.
            const destination=request.headers['sec-fetch-dest'];
            if(destination&&destination!=='iframe'&&destination!=='frame')throw Object.assign(new Error('Open this plugin from the Studio extension panel.'),{status:403});
            const plugin=await launchPlugin(root,id),context={};
            if(plugin.manifest.permissions.includes('theme.read'))context['theme.read']={xml:await readFile(template,'utf8')};
            if(plugin.manifest.permissions.includes('blog.summary')){
              const db=await readDatabase();
              context['blog.summary']={title:String(db.blog?.title??''),language:String(db.blog?.language??''),posts:(db.posts??[]).length,pages:(db.pages??[]).length,comments:(db.comments??[]).length};
            }
            const requestedLanguage=url.searchParams.get('lang')||'en';
            const locale=requestedLanguage==='ar'||requestedLanguage==='en'
              ?{meta:{code:requestedLanguage,dir:requestedLanguage==='ar'?'rtl':'ltr'}}
              :await languagePacks.locale(requestedLanguage).catch(()=>null);
            const frame=pluginFrame(plugin,context,{dark:url.searchParams.get('theme')==='dark',lang:locale?.meta?.code||'en',dir:locale?.meta?.dir==='rtl'?'rtl':'ltr'});
            response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':frame.csp,'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=()'});
            response.end(frame.html);return;
          }
        }
        const pluginDelete=/^\/__studio\/api\/plugins\/([^/]+)$/.exec(url.pathname);
        if(pluginDelete&&request.method==='DELETE'){
          sendJSON(response,200,await save(()=>deletePlugin(root,decodeURIComponent(pluginDelete[1]))));return;
        }
        const pluginEntry = /^\/__studio\/api\/plugins\/([^/]+)\/entry$/.exec(url.pathname);
        if (pluginEntry && request.method === 'GET') {
          const js = await readPluginEntry(root, decodeURIComponent(pluginEntry[1]));
          if (js === null) throw Object.assign(new Error('Plugin UI entry not found'), {status:404});
          // Readable source only; never expose untrusted extension code as a privileged module.
          response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
          response.end(js); return;
        }
        // Official Blogger Account (OAuth 2.0 PKCE + API v3) routes
        const requireOnlineBlogger = () => {
          if (offline) throw Object.assign(new Error('Blogger account features require online mode (start with --online or without BLS_OFFLINE=1).'), {status:403});
        };
        const envClientId = String(process.env.BLS_GOOGLE_CLIENT_ID || '').trim();
        const resolveClientId = config => config?.clientId || envClientId || DEFAULT_GOOGLE_CLIENT_ID;
        const resolveClientSecret = config => config?.clientId ? config.clientSecret : undefined;
        if(!authDir&&url.pathname.startsWith('/__studio/api/blogger/')){
          if(url.pathname==='/__studio/api/blogger/status'&&request.method==='GET'){
            sendJSON(response,200,{offline,configured:Boolean(resolveClientId({})),usingEnvClientId:Boolean(envClientId),usingDefaultClientId:!envClientId&&Boolean(DEFAULT_GOOGLE_CLIENT_ID),hasClientSecret:false,hasApiKey:false,connected:false,expiresAt:null,storageAvailable:false});return;
          }
          throw Object.assign(new Error('Blogger account storage is unavailable. Use a writable private user home directory to sign in.'),{status:403});
        }
        const clientKey=config=>createHash('sha256').update(String(resolveClientId(config))).update('\0').update(String(resolveClientSecret(config)||'')).digest('hex');
        const validClient=(tokens,config)=>!tokens?.oauthClientKey||tokens.oauthClientKey===clientKey(config);
        const expired=()=>Object.assign(new Error('Blogger sign-in expired. Connect your Google account again.'),{status:401});
        const getValidAccessToken = () => withBloggerAuthLock(authDir,async()=>{
          const { config, tokens } = await loadBloggerAuth(authDir);
          if (!tokens?.access_token) throw Object.assign(new Error('Not signed in to Blogger. Connect your Google account first.'), {status:401});
          if(!validClient(tokens,config))throw expired();
          const clientId = resolveClientId(config);
          if (typeof tokens.expiresAt==='number' && Date.now() > tokens.expiresAt - 60000 && tokens.refresh_token && clientId) {
            let refreshed;
            try{refreshed=await refreshAccessToken({clientId,clientSecret:resolveClientSecret(config),refreshToken:tokens.refresh_token});}
            catch(error){if(error.oauthError==='invalid_grant'||error.oauthError==='invalid_client'){await rotateBloggerSession(authDir);await clearBloggerTokens(authDir);resetBlogCache(null);throw expired();}throw error;}
            if(typeof refreshed?.access_token!=='string'||!refreshed.access_token.trim())throw Object.assign(new Error('Google returned an invalid Blogger access token.'),{status:502});
            const saved = await saveBloggerTokens(authDir, { ...tokens, ...refreshed,oauthClientKey:clientKey(config) });
            return saved.access_token;
          }
          if(typeof tokens.expiresAt==='number'&&Date.now()>=tokens.expiresAt)throw expired();
          return tokens.access_token;
        });
        if (url.pathname === '/__studio/api/blogger/status' && request.method === 'GET') {
          const { config, tokens } = await loadBloggerAuth(authDir);
          const effectiveClientId = resolveClientId(config);
          sendJSON(response, 200, {
            offline,
            configured: Boolean(effectiveClientId),
            usingEnvClientId: !config.clientId && Boolean(envClientId),
            usingDefaultClientId: !config.clientId && !envClientId && Boolean(DEFAULT_GOOGLE_CLIENT_ID),
            hasClientSecret: Boolean(config.clientSecret),
            hasApiKey: Boolean(config.apiKey),
            connected: Boolean(tokens?.access_token&&validClient(tokens,config)&&(typeof tokens.expiresAt!=='number'||tokens.expiresAt>Date.now()||tokens.refresh_token)),
            expiresAt: tokens?.expiresAt || null
          }); return;
        }
        if (url.pathname === '/__studio/api/blogger/config' && request.method === 'POST') {
          const input = await readBody(request);
          const state=await withBloggerAuthLock(authDir,async()=>{
            const before=(await loadBloggerAuth(authDir)).config,state=await saveBloggerConfig(authDir,input);
            const after=(await loadBloggerAuth(authDir)).config;
            if(clientKey(before)!==clientKey(after)){
              await rotateBloggerSession(authDir);await clearBloggerTokens(authDir);resetBlogCache(null);
            }
            return state;
          });
          sendJSON(response, 200, { ok: true,...state }); return;
        }
        if (url.pathname === '/__studio/api/blogger/auth-url' && request.method === 'GET') {
          requireOnlineBlogger();
          if(!localHost)throw Object.assign(new Error('Google sign-in requires a local loopback Studio address.'),{status:403});
          const result=await withBloggerAuthLock(authDir,async()=>{
            const {config,generation}=await loadBloggerAuth(authDir),clientId=resolveClientId(config);
            if(!clientId)throw Object.assign(new Error('Save your Google OAuth Client ID first (in Advanced OAuth settings).'),{status:400});
            const pkce=generatePkce(),redirectUri=`http://${hostHeader}/__studio/api/blogger/callback`;
            pendingOAuth.set(pkce.state,{verifier:pkce.verifier,redirectUri,clientKey:clientKey(config),generation,createdAt:Date.now()});
            for(const [k,v] of pendingOAuth)if(Date.now()-v.createdAt>10*60*1000)pendingOAuth.delete(k);
            while(pendingOAuth.size>64)pendingOAuth.delete(pendingOAuth.keys().next().value);
            return {url:buildAuthUrl({clientId,redirectUri,state:pkce.state,challenge:pkce.challenge}),redirectUri};
          });
          sendJSON(response,200,result);return;
        }
        if (url.pathname === '/__studio/api/blogger/callback' && request.method === 'GET') {
          requireOnlineBlogger();
          if(!localHost)throw Object.assign(new Error('Google sign-in requires a local loopback Studio address.'),{status:403});
          const code = url.searchParams.get('code');
          const state = url.searchParams.get('state');
          const entry = state && pendingOAuth.get(state);
          if(entry)pendingOAuth.delete(state);
          if (!code || !entry || Date.now()-entry.createdAt>10*60*1000 || entry.redirectUri!==`http://${hostHeader}/__studio/api/blogger/callback`) throw Object.assign(new Error('Invalid or expired OAuth state.'), {status:400});
          await withBloggerAuthLock(authDir,async()=>{
            const {config,generation}=await loadBloggerAuth(authDir),clientId=resolveClientId(config);
            if(clientKey(config)!==entry.clientKey)throw Object.assign(new Error('OAuth client changed. Start sign-in again.'),{status:409});
            if(generation!==entry.generation)throw Object.assign(new Error('Blogger account session changed. Start sign-in again.'),{status:409});
            const tokens=await exchangeCode({clientId,clientSecret:resolveClientSecret(config),code,redirectUri:entry.redirectUri,verifier:entry.verifier});
            await rotateBloggerSession(authDir);
            await saveBloggerTokens(authDir,{...tokens,oauthClientKey:clientKey(config)});
            pendingOAuth.clear();resetBlogCache(null);
          });
          response.writeHead(302, { Location: '/__studio#tools/blogger', 'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer' });
          response.end(); return;
        }
        if (url.pathname === '/__studio/api/blogger/logout' && request.method === 'POST') {
          pendingOAuth.clear();
          await withBloggerAuthLock(authDir,async()=>{
            const {tokens}=await loadBloggerAuth(authDir);
            await rotateBloggerSession(authDir);
            await clearBloggerTokens(authDir);resetBlogCache(null);
            const token=tokens?.refresh_token||tokens?.access_token;
            if(!offline&&token)await revokeToken({token}).catch(()=>{});
          });
          sendJSON(response, 200, { ok: true, connected: false }); return;
        }
        if (url.pathname === '/__studio/api/blogger/blogs' && request.method === 'GET') {
          requireOnlineBlogger();
          const accessToken = await getValidAccessToken();
          const res = await listUserBlogs({ accessToken });
          resetBlogCache(accessToken);
          const blogs=Array.isArray(res?.items)?res.items:[];
          blogMetadata.clear();for(const blog of blogs)blogMetadata.set(String(blog.id),blog);
          blogStatsCache.clear();blogStatsPending.clear();blogLabelsCache.clear();blogLabelsPending.clear();
          sendJSON(response, 200, { blogs }); return;
        }
        const statsMatch=/^\/__studio\/api\/blogger\/blogs\/([0-9]{1,32})\/stats$/.exec(url.pathname);
        if(statsMatch&&request.method==='GET'){
          requireOnlineBlogger();
          const accessToken=await getValidAccessToken();resetBlogCache(accessToken);
          const blogId=statsMatch[1];
          const cached=blogStatsCache.get(blogId);
          if(cached&&Date.now()-cached.at<120000){sendJSON(response,200,cached.stats);return;}
          let task=blogStatsPending.get(blogId);
          if(!task){
            task=getBlogCardStats({blogId,accessToken,blog:blogMetadata.get(blogId)}).then(stats=>{
              if(blogCacheToken===accessToken&&blogStatsPending.get(blogId)===task)blogStatsCache.set(blogId,{at:Date.now(),stats});return stats;
            }).finally(()=>{if(blogStatsPending.get(blogId)===task)blogStatsPending.delete(blogId);});
            blogStatsPending.set(blogId,task);
          }
          sendJSON(response,200,await task);return;
        }
        const labelsMatch=/^\/__studio\/api\/blogger\/blogs\/([0-9]{1,32})\/labels$/.exec(url.pathname);
        if(labelsMatch&&request.method==='GET'){
          requireOnlineBlogger();
          const accessToken=await getValidAccessToken();resetBlogCache(accessToken);
          const blogId=labelsMatch[1],cached=blogLabelsCache.get(blogId);
          if(cached&&Date.now()-cached.at<120000){sendJSON(response,200,cached.result);return;}
          let task=blogLabelsPending.get(blogId);
          if(!task){
            task=listBlogLabels({blogId,accessToken}).then(result=>{
              if(blogCacheToken===accessToken&&blogLabelsPending.get(blogId)===task)blogLabelsCache.set(blogId,{at:Date.now(),result});
              return result;
            }).finally(()=>{if(blogLabelsPending.get(blogId)===task)blogLabelsPending.delete(blogId);});
            blogLabelsPending.set(blogId,task);
          }
          sendJSON(response,200,await task);return;
        }
        const bBlogMatch = /^\/__studio\/api\/blogger\/blogs\/([0-9]{1,32})\/(posts|pages|comments|import)(?:\/([0-9]{1,32})(?:\/(publish|revert))?)?$/.exec(url.pathname);
        if (bBlogMatch) {
          requireOnlineBlogger();
          const [, blogId, kind, itemId, action] = bBlogMatch;
          const { config } = await loadBloggerAuth(authDir);
          // Prefer the authenticated account even when an optional read API key is configured.
          const accessToken = await getValidAccessToken().catch(e => { if (config.apiKey && request.method === 'GET') return undefined; throw e; });
          const apiKey = accessToken ? undefined : config.apiKey;
          if(accessToken)resetBlogCache(accessToken);
          const pageToken=url.searchParams.get('pageToken')||undefined;
          if(pageToken&&pageToken.length>2048)throw Object.assign(new Error('Invalid page token'),{status:400});
          const mutation=request.method!=='GET'&&kind!=='import';
          const invalidate=()=>{
            blogStatsCache.delete(blogId);blogStatsPending.delete(blogId);blogMetadata.delete(blogId);
            if(kind==='posts'){blogLabelsCache.delete(blogId);blogLabelsPending.delete(blogId);}
          };
          if(mutation)invalidate();
          try{
          if (kind === 'import' && request.method === 'POST'&&!itemId&&!action) {
            const hasBody=Number(request.headers['content-length'])>0||Boolean(request.headers['transfer-encoding']);
            const input=hasBody?await readBody(request):{};
            if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>key!=='images')||(own(input,'images')&&typeof input.images!=='boolean'))throw remoteInputError('blog import options');
            const {database,images}=await save(async()=>{
              const previous=await readDatabase();
              const outcome=await importBlogViaApi({blogId,accessToken,apiKey,assetsDir:resolve(root,'fixtures/data/assets'),images:input?.images!==false});
              await backupLocalContent((await recoveryPaths()).contentBackupsDir,previous);await persist(outcome.database);
              return outcome;
            });
            notify(); sendJSON(response, 200, { ok: true, posts: database.posts.length, pages: database.pages.length, comments: database.comments.length, images }); return;
          }
          if (kind === 'posts' && request.method === 'GET' && !itemId) {
            const statuses=url.searchParams.getAll('status');
            const allowed=['LIVE','DRAFT','SCHEDULED'];
            if(statuses.some(s=>!allowed.includes(s.toUpperCase()))||statuses.length>allowed.length)throw remoteInputError('post status');
            const status=statuses.length?statuses.map(s=>s.toUpperCase()):accessToken?allowed:undefined;
            sendJSON(response, 200, await apiListPosts({ blogId, accessToken, apiKey, pageToken,status })); return;
          }
          if (kind === 'posts' && request.method === 'POST' && !itemId) {
            const input = await readBody(request);
            const {payload,isDraft}=validatedRemotePayload(input,{kind:'post',creating:true});
            const created = await apiCreatePost({ blogId, accessToken, isDraft, post: {kind:'blogger#post',...payload} });
            sendJSON(response, 201, { ok: true, post: created }); return;
          }
          if (kind === 'posts' && itemId && !action && request.method === 'PUT') {
            const input = await readBody(request);
            const {payload}=validatedRemotePayload(input,{kind:'post',creating:false});
            const updated = await apiUpdatePost({ blogId, postId: itemId, accessToken, post: payload });
            sendJSON(response, 200, { ok: true, post: updated }); return;
          }
          if (kind === 'posts' && itemId && action === 'publish' && request.method === 'POST') {
            // Empty request preserves the original immediate-publish endpoint.
            // Malformed/non-empty bodies must not fall back to publishing now.
            const hasBody=Number(request.headers['content-length'])>0||Boolean(request.headers['transfer-encoding']);
            const input=hasBody?await readBody(request):{};
            if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>key!=='publishDate'))throw remoteInputError('publication options');
            const publishDate=own(input,'publishDate')?validateBloggerDate(input.publishDate,{future:true}):undefined;
            const published = await apiPublishPost({ blogId, postId: itemId, accessToken,publishDate });
            sendJSON(response, 200, { ok: true, post: published }); return;
          }
          if (kind === 'posts' && itemId && action === 'revert' && request.method === 'POST') {
            const reverted = await apiRevertPost({ blogId, postId: itemId, accessToken });
            sendJSON(response, 200, { ok: true, post: reverted }); return;
          }
          if (kind === 'posts' && itemId && !action && request.method === 'DELETE') {
            await apiDeletePost({ blogId, postId: itemId, accessToken });
            sendJSON(response, 200, { ok: true, deletedId: itemId }); return;
          }
          if (kind === 'pages' && request.method === 'GET' && !itemId) {
            const statuses=url.searchParams.getAll('status'),allowed=['LIVE','DRAFT'];
            if(statuses.some(s=>!allowed.includes(s.toUpperCase()))||statuses.length>allowed.length)throw remoteInputError('page status');
            const status=statuses.length?statuses.map(s=>s.toUpperCase()):accessToken?allowed:undefined;
            sendJSON(response, 200, await apiListPages({ blogId, accessToken, apiKey, pageToken,status })); return;
          }
          if (kind === 'pages' && request.method === 'POST' && !itemId) {
            const input = await readBody(request);
            const {payload,isDraft}=validatedRemotePayload(input,{kind:'page',creating:true});
            const created = await apiCreatePage({ blogId, accessToken, isDraft, page: {kind:'blogger#page',...payload} });
            sendJSON(response, 201, { ok: true, page: created }); return;
          }
          if (kind === 'pages' && itemId && !action && request.method === 'PUT') {
            const input = await readBody(request);
            const {payload}=validatedRemotePayload(input,{kind:'page',creating:false});
            const updated = await apiUpdatePage({ blogId, pageId: itemId, accessToken, page: payload });
            sendJSON(response, 200, { ok: true, page: updated }); return;
          }
          if (kind === 'pages' && itemId && action === 'publish' && request.method === 'POST') {
            const page=await apiPublishPage({blogId,pageId:itemId,accessToken});
            sendJSON(response,200,{ok:true,page});return;
          }
          if (kind === 'pages' && itemId && action === 'revert' && request.method === 'POST') {
            const page=await apiRevertPage({blogId,pageId:itemId,accessToken});
            sendJSON(response,200,{ok:true,page});return;
          }
          if (kind === 'pages' && itemId && !action && request.method === 'DELETE') {
            await apiDeletePage({ blogId, pageId: itemId, accessToken });
            sendJSON(response, 200, { ok: true, deletedId: itemId }); return;
          }
          if (kind === 'comments' && request.method === 'GET' && !itemId) {
            sendJSON(response, 200, await apiListComments({ blogId, accessToken, apiKey, pageToken })); return;
          }
          if (kind === 'comments' && itemId && !action && request.method === 'DELETE') {
            const postId = url.searchParams.get('postId') || '';
            await apiDeleteComment({ blogId, postId, commentId: itemId, accessToken });
            sendJSON(response, 200, { ok: true, deletedId: itemId }); return;
          }
          }finally{if(mutation)invalidate();}
        }
        // In-Dashboard Blog Importer
        if (url.pathname === '/__studio/api/import' && request.method === 'POST') {
          if (offline) throw Object.assign(new Error('Blog import requires online mode (start without BLS_OFFLINE=1).'), {status:403});
          const input = await readBody(request);
          const blogUrl = cleanText(input?.url, 'blog URL', 300);
          const { importBlog } = await import('../../importer/src/index.js');
          if(!input||typeof input!=='object'||Array.isArray(input)||(own(input,'images')&&typeof input.images!=='boolean'))throw remoteInputError('blog import options');
          const {database,images,warnings}=await save(async()=>{
            const previous=await readDatabase();
            let outcome;try{outcome=await importBlog({blog:blogUrl,assetsDir:resolve(root,'fixtures/data/assets'),images:input?.images!==false});}
            catch(e){throw Object.assign(new Error('Blogger public import failed: '+e.message),{status:400});}
            await backupLocalContent((await recoveryPaths()).contentBackupsDir,previous);await persist(outcome.database);
            return outcome;
          });
          notify(); sendJSON(response, 200, { ok: true, posts: database.posts.length, pages: database.pages.length, comments: database.comments.length, images,warnings:warnings??[] }); return;
        }
        sendJSON(response, 404, { error: 'Unknown API route', code:'BLS_UNKNOWN_API_ROUTE' });
      } catch (error) {
        sendJSON(response, error.status || 500, {
          error: error.status ? error.message : 'Internal server error',
          ...(error.issue ? { issue: error.issue } : {}),
          ...(error.location ? { location: error.location } : {}),
          ...(error.templateLocation ? { location: error.templateLocation } : {})
        });
      }
      return;
    }
    if (url.pathname === '/__events') {
      if(request.method!=='GET'||(request.headers.origin==='null'&&!previewRead)){response.writeHead(403);response.end('Local preview only');return;}
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', ...previewHeaders });
      response.write(`data: ${version}\n\n`);
      clients.add(response);
      request.on('close', () => clients.delete(response));
      return;
    }
    // The Studio brand is a fixed set of shipped static files; do not expose the docs directory or override preview-theme icons.
    const brandAssets={
      '/__studio/brand/favicon.ico':['docs/favicon.ico','image/x-icon'],
      '/__studio/brand/logo.svg':['docs/assets/logo.svg','image/svg+xml'],
      '/__studio/brand/oauth-logo.png':['docs/assets/oauth-logo.png','image/png'],
      '/__studio/brand/apple-touch-icon.png':['docs/assets/apple-touch-icon.png','image/png']
    };
    if (Object.hasOwn(brandAssets,url.pathname)) {
      if (!['GET','HEAD'].includes(request.method)) {response.writeHead(405,{Allow:'GET, HEAD'});response.end();return;}
      try {
        const [path,type]=brandAssets[url.pathname],bytes=await readFile(resolve(engineRoot,path));
        response.writeHead(200,{'Content-Type':type,'Content-Length':bytes.length,'Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"});
        response.end(request.method==='HEAD'?undefined:bytes);
      }catch{response.writeHead(404);response.end('Brand icon unavailable');}
      return;
    }
    const rootWelcome = startupVersion && welcomeAtRoot;
    if (startupVersion && (url.pathname === STARTUP_PATH || (rootWelcome && url.pathname === '/' && !url.search))) {
      if (!['GET','HEAD'].includes(request.method)) { response.writeHead(405,{Allow:'GET, HEAD'});response.end();return; }
      const nonce=randomUUID();
      const html=renderStartupPage({version:startupVersion,offline,language:url.searchParams.get('lang'),nonce});
      response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'`});
      response.end(request.method === 'HEAD' ? undefined : html);
      return;
    }
    if (url.pathname === '/__studio') {
      try {
        const html = await readFile(dashboard, 'utf8');
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" });
        response.end(html);
      } catch (error) { response.writeHead(500); response.end('Dashboard unavailable'); }
      return;
    }
    if (url.pathname === '/__studio/layout-preview') {
      if (!['GET','HEAD'].includes(request.method)) { response.writeHead(405, { Allow: 'GET, HEAD' }); response.end(); return; }
      try {
        const [xml, db] = await Promise.all([readFile(template, 'utf8'), readDatabase()]);
        const direction = createPageScope({blog:db?.blog || {},posts:[]},'/').blog.languageDirection === 'rtl' ? 'rtl' : 'ltr';
        const language = url.searchParams.get('lang') || 'en';
        const pack = await languagePacks.locale(language).catch(() => null);
        const strings = pack?.strings || {};
        const labels = Object.fromEntries(Object.entries({add:'canvasAdd',edit:'canvasEdit',move:'canvasMove',hide:'canvasHide',show:'canvasShow',locked:'canvasLocked',closed:'canvasClosed',empty:'canvasEmpty',noSections:'canvasNoSections',skin:'skinDetected',fallback:'skinMissing'}).flatMap(([key, id]) => typeof strings['layout.' + id] === 'string' ? [[key, strings['layout.' + id]]] : []));
        const nonce = url.searchParams.get('n') || '';
        const origin = resolvePreviewOrigin(request.headers.host);
        const bridge = /^[a-f0-9]{32}$/.test(nonce) && origin ? { nonce, scriptNonce: randomUUID(), origin } : null;
        const html = renderLayoutCanvas(xml, { direction, title: db?.blog?.title || 'Layout', language: pack?.meta?.code || 'en', uiDirection: pack?.meta?.dir || 'ltr', theme: url.searchParams.get('theme'), labels, bridge });
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; sandbox" + (bridge ? " allow-scripts; script-src 'nonce-"+bridge.scriptNonce+"'" : '') });
        response.end(request.method === 'HEAD' ? undefined : html);
      } catch (error) {
        response.writeHead(422, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Layout preview unavailable: ' + error.message);
      }
      return;
    }
    if (url.pathname === '/__studio/context') {
      try {
        const origin=resolvePreviewOrigin(request.headers.host);
        const previewUrl=parsePreviewPath(url.searchParams.get('path') || '/',origin || 'http://localhost');
        const [{database,labelAliases},xml]=await Promise.all([getPreview(previewUrl),readFile(template,'utf8')]);
        const scope=previewScope(database,previewUrl,request,xml,origin,labelAliases);
        if(url.searchParams.has('revision')&&url.searchParams.get('revision')!==revisionOf(xml)){
          sendJSON(response,409,{error:'The active template changed while opening the preview'});return;
        }
        sendJSON(response,200,{ view:scope.view, postCount:scope.posts.length,
          posts:scope.posts.map(({id,title,url})=>({id,title,url})), selectedPost:scope.post?{title:scope.post.title,url:scope.post.url}:null,
          path:previewUrl.pathname+previewUrl.search, device:scope.blog.isMobile?'mobile':'desktop', direction:scope.blog.languageDirection, language:scope.blog.language||'en',
          templateRevision:revisionOf(xml), version },previewHeaders);
      } catch (error) { response.writeHead(400, { 'Content-Type': 'application/json' }); response.end(JSON.stringify({error:error.message})); }
      return;
    }
    if (url.pathname.startsWith('/feeds/')) {
      if (!['GET','HEAD'].includes(request.method)) { response.writeHead(405, { Allow: 'GET, HEAD' }); response.end(); return; }
      const origin = resolvePreviewOrigin(request.headers.host);
      try {
        const {database}=await getPreview(url);
        const params = new URLSearchParams(url.searchParams);
        // Capability-limited reads for Studio's opaque iframe. Do not expose
        // the token in feed links or enable CORS on other responses.
        const frameFeed = Boolean(origin && request.method === 'GET' && request.headers.origin === 'null' &&
          request.headers['sec-fetch-dest'] === 'empty' &&
          params.getAll('__bls_feed').length === 1 && params.get('__bls_feed') === frameFeedToken &&
          params.getAll('alt').length === 1 && ((params.get('alt') === 'json' && !params.has('callback')) ||
          (params.get('alt') === 'json-in-script' && /^\/feeds\/posts\//.test(url.pathname) &&
           params.getAll('callback').length === 1 && /^jQuery\d{1,48}_\d{1,20}$/.test(params.get('callback')))));
        params.delete('__bls_feed');
        const feed = renderLocalFeed(url.pathname, params, database, origin);
        if (!feed) { response.writeHead(404); response.end('Feed not found'); return; }
        response.writeHead(feed.status, { 'Content-Type': feed.type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(frameFeed && feed.status === 200 ? { 'Access-Control-Allow-Origin': 'null', Vary: 'Origin' } : {}) });
        response.end(feed.body);
      } catch (error) { response.writeHead(400); response.end('Invalid feed request'); }
      return;
    }
    if (url.pathname === '/favicon.ico') { response.writeHead(204); response.end(); return; }
    if (url.pathname === '/health') { response.writeHead(200, { 'Content-Type': 'application/json' }); response.end(JSON.stringify({ ok: true, version })); return; }
    try {
      const draftToken=url.searchParams.get('__bls_theme_draft');
      let draft=null;
      if(draftToken){
        const item=themeDrafts.get(draftToken);
        const peer=String(request.socket.remoteAddress||'');
        if(request.method!=='GET'||url.pathname!=='/'||request.headers['sec-fetch-dest']!=='iframe'||request.headers['sec-fetch-site']!=='same-origin'||!item||item.expires<=Date.now()||item.host!==request.headers.host||item.peer!==peer){
          response.writeHead(404,{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'});response.end('Appearance preview unavailable');return;
        }
        themeDrafts.delete(draftToken);
        url.searchParams.delete('__bls_theme_draft');
        draft=item;
      }
      const [savedXml,{database,labelAliases}] = await Promise.all([readFile(template, 'utf8'),getPreview(url)]);
      if(draft&&revisionOf(savedXml)!==draft.revision){response.writeHead(409,{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'});response.end('Template changed; reload customization first');return;}
      const xml=draft?.xml??savedXml;
      const origin = resolvePreviewOrigin(request.headers.host);
      const scope = previewScope(database,url,request,xml,origin,labelAliases);
      // View requests are fetched by the theme's own scripts and parsed as documents: keep them clean.
      const isViewRequest = /^x-content-[a-z-]+$/.test(url.searchParams.get('view') || '');
      const diagnostics = [];
      let html = renderTemplate(xml, scope, {previewDocumentLanguage:previewLanguage(url.searchParams.get('__bls_lang')), showAdPlaceholders: url.searchParams.get('__bls_ads') === '1', lenient: true, diagnostics, localCaptionImages: database.localCaptionImages, allowCdnScripts: Boolean(allowCdnScripts && !offline), allowTranslate: !offline});
      if (!isViewRequest) html = preservePreviewNavigation(html, url, origin, database, { rootWelcome });
      ({document:html}=assets.rewrite(html));
      if (origin && !isViewRequest) {
        const token = JSON.stringify(frameFeedToken);
        const frameContext = url.searchParams.get('studioFrame') === '1'
          ? `<script>(function(){if(parent===window)return;var route=new URL(location.href);var nonce=route.searchParams.get('__bls_ui');route.searchParams.delete('studioFrame');route.searchParams.delete('__bls_ui');parent.postMessage({type:'bls-frame-context',path:route.pathname+route.search+route.hash,revision:${JSON.stringify(revisionOf(xml))},nonce:nonce},${JSON.stringify(origin)})})();</script>` : '';
        const transport = `<script>(${installFeedTransport.toString()})(window,${token})</script>` + frameContext;
        html = injectPreviewHead(html, transport);
      }
      if (diagnostics.length && !isViewRequest) {
        const list = JSON.stringify(diagnostics.slice(0, 30)).replace(/</g, '\\u003c');
        const banner = `<div id="bls-diagnostics" role="status" style="position:fixed;inset-block-end:8px;inset-inline-start:8px;z-index:2147483647;max-width:90vw;font:12px/1.4 system-ui,sans-serif;background:#7a4b00;color:#fff;padding:6px 10px;border-radius:8px;cursor:pointer" title="Click to hide">&#9888; ${diagnostics.length} template warning(s) - see the browser console</div><script>(function(){var d=${list};d.forEach(function(x){console.warn('[Blogger Local Studio]',x.message,x.location?('@ line '+x.location.line+':'+x.location.column+' <'+x.location.element+'>'):'',x.expression||'')});var b=document.getElementById('bls-diagnostics');if(b)b.onclick=function(){b.remove()}})()</script>`;
        html = /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, banner + '</body>') : html + banner;
      }
      // A theme may wait forever for a hosted dependency. Report the failure, then reveal
      // the locally rendered page rather than silently leaving a full-screen spinner.
      // This is a preview-only recovery, not an emulation of the missing script.
      const previewHealth = `<script>(function(){var errors=[];window.addEventListener('error',function(e){if(e.target&&e.target!==window&&e.target.tagName==='SCRIPT')errors.push('Script failed: '+(e.target.src||'unknown'));else if(e.message)errors.push(e.message)},true);window.addEventListener('unhandledrejection',function(e){errors.push(String(e.reason||'Unhandled promise rejection'))});function inspect(){var loaders=[].slice.call(document.querySelectorAll('.Loading'));var stuck=loaders.filter(function(el){var c=getComputedStyle(el),r=el.getBoundingClientRect();return c.display!=='none'&&c.visibility!=='hidden'&&r.width>0&&r.height>0});if(!stuck.length)return;stuck.forEach(function(el){el.style.setProperty('display','none','important')});document.body&&document.body.setAttribute('data-overflow','true');var msg=document.createElement('aside');msg.id='bls-preview-health';msg.setAttribute('role','status');msg.style.cssText='position:fixed;bottom:12px;left:12px;right:12px;z-index:2147483646;background:#242b33;color:white;border:1px solid #e7b35e;border-radius:10px;padding:12px;font:13px/1.5 system-ui;max-height:40vh;overflow:auto';var heading=document.createElement('strong');heading.textContent='Local preview: theme loader did not finish';msg.appendChild(heading);var detail=document.createElement('div');detail.textContent=errors.slice(0,4).join(' | ')||'The theme may require a remote script or Blogger-specific data. Check the console.';msg.appendChild(detail);var close=document.createElement('button');close.textContent='Dismiss';close.style.cssText='margin-top:6px;padding:5px 12px';close.onclick=function(){msg.remove()};msg.appendChild(close);document.body.appendChild(msg);console.warn('[Blogger Local Studio] Theme loader recovery',errors)}if(document.readyState==='complete')setTimeout(inspect,4500);else window.addEventListener('load',function(){setTimeout(inspect,4500)},{once:true})})();</script>`;
      if (!isViewRequest) html = injectPreviewHead(html, previewHealth);
      // Live reload for pages opened directly in a tab (the dashboard reloads its own iframe).
      const reload = `<script>if(window.top===window){try{new EventSource('/__events?__bls_read='+${JSON.stringify(frameFeedToken)}).onmessage=function(e){if(window.__blsV!==undefined&&window.__blsV!==e.data)location.reload();window.__blsV=e.data;}}catch(_){}}</script>`;
      // Local stand-in for the part of Blogger's hosted theme script that most responsive themes
      // (e.g. Contempo) rely on: off-canvas menu and expanding search. Inert unless those elements exist.
      const interactions = `<script>(function(){var d=document,q=function(s){return d.querySelector(s)};var sb=q('.sidebar-container'),menu=q('.hamburger-menu'),back=q('.sidebar-back'),sr=q('.search'),se=q('.search-expand');function closeMenu(){if(sb)sb.classList.add('sidebar-invisible');d.body.classList.remove('sidebar-visible')}function closeSearch(){if(sr)sr.classList.remove('focused')}if(sb&&menu){menu.addEventListener('click',function(){sb.classList.remove('sidebar-invisible');d.body.classList.add('sidebar-visible')});if(back)back.addEventListener('click',closeMenu)}if(sr&&se){se.addEventListener('click',function(){sr.classList.add('focused');var i=sr.querySelector('input[name=q]');if(i)i.focus()})}d.addEventListener('keydown',function(e){if(e.key==='Escape'){closeMenu();closeSearch()}})})();</script>`;
      if (!isViewRequest) html = /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, interactions + '</body>') : html + interactions;
      if (!isViewRequest) {
        const behavior = `<script>(${previewInteractions.toString()})({offline:${offline}});(${showStalledWidgets.toString()})({offline:${offline}});(${previewAffordances.toString()})();(${wireLocalLoadMore.toString()})()</script>`;
        html = /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => behavior + '</body>') : html + behavior;
      }
      if (!isViewRequest) html = /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => VH_SHIM + '</body>') : html + VH_SHIM;
      // Pass ?bar=0 to preview a page without the Studio bar (e.g. for screenshots).
      if (url.searchParams.get('bar') !== '0' && !isViewRequest) html = /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => adminBarScript + '</body>') : html + adminBarScript;
      if (!isViewRequest) html = /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, reload + '</body>') : html + reload;
      if (url.searchParams.get('diag') === '1' && !isViewRequest) html = /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => DIAG_SCRIPT + '</body>') : html + DIAG_SCRIPT;
      if (!isViewRequest) html = injectPreviewHead(html, SANDBOX_STORAGE_SHIM + BLOGGER_COMMENT_SHIM);
      if (!isViewRequest) {
        // Route only local Blogger GET-search forms in the opaque iframe. Keep form
        // submission disabled for every other action, and keep the frame sandboxed.
        const frameSearch = `<script>(function(){
          function search(f,e){
            if(!f||f.tagName!=='FORM'||f.method.toLowerCase()!=='get')return;
            var u;try{u=new URL(f.getAttribute('action')||location.href,location.href)}catch(_){return}
            if(u.origin!==location.origin||u.pathname!=='/search')return;
            var fields=new FormData(f);if(!fields.has('q'))return;e.preventDefault();
            u.searchParams.set('q',String(fields.get('q')||'').slice(0,400));
            var current=new URL(location.href),device=current.searchParams.get('m');
            if(device==='0'||device==='1')u.searchParams.set('m',device);
            var lang=current.searchParams.get('__bls_lang');if(lang==='ar'||lang==='en')u.searchParams.set('__bls_lang',lang);
            if(current.searchParams.get('studioFrame')==='1')u.searchParams.set('studioFrame','1');location.assign(u.href);
          }
          document.addEventListener('submit',function(e){search(e.target,e)},true);
          // Some browsers suppress the submit event itself in sandboxed previews.
          document.addEventListener('keydown',function(e){
            if(e.key==='Enter'&&!e.isComposing&&e.target.matches?.('input[name=q]'))search(e.target.form,e);
          },true);
          document.addEventListener('click',function(e){
            var control=e.target.closest?.('button,input');
            if(control?.type==='submit')search(control.form,e);
          },true);
        })();</script>`;
        html = injectPreviewHead(html, frameSearch);
      }

      const offlineCsp="default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline' 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-src 'none'; form-action 'self'; base-uri 'none'";
      const cdnScriptSrc = allowCdnScripts && !offline ? ' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com https://ajax.googleapis.com' : '';
      const onlineCsp = `default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.gstatic.com/external_hosted/clipboardjs/ https://cdn.jsdelivr.net/npm/ https://code.jquery.com/ https://translate.google.com/translate_a/ https://translate.googleapis.com/ https://www.gstatic.com/_/translate_http/${cdnScriptSrc}; style-src 'unsafe-inline' 'self' https:; img-src 'self' data: https:; font-src 'self' data: https:; connect-src 'self' https://translate.googleapis.com https://translate-pa.googleapis.com https://translate.google.com; frame-src 'none'; form-action 'self'; base-uri 'none'`;
      response.writeHead(scope.view.isError ? 404 : 200, { ...(isViewRequest ? { 'Access-Control-Allow-Origin': '*' } : {}), ...(draft ? {'Cache-Control':'no-store'} : {}), 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': (offline ? offlineCsp : onlineCsp) + "; sandbox allow-scripts allow-forms allow-popups", 'X-Content-Type-Options': 'nosniff' });
      response.end(html);
    } catch (error) {
      response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(`Template render error: ${error.message}`);
    }
  });
  try {
    await new Promise((ready, fail) => {
      server.once('error', fail);
      server.listen(port, host, () => {
        server.removeListener('error', fail);
        ready();
      });
    });
  } catch (error) {
    stopWatchers();
    throw error;
  }
  server.on('close',()=>{translationClosed=true;stopTranslation();stopWatchers();});
  if (warmAssets && !offline) {
    Promise.all([readFile(template,'utf8'),readDatabase()]).then(([xml,json])=>{
      const localOrigin='http://127.0.0.1:'+server.address()?.port;
      const home=renderTemplate(xml,createPageScope(json,'/',{origin:localOrigin}),{lenient:true,diagnostics:[]});
      return assets.warm(assets.rewrite(home).ids);
    }).catch(()=>{});
  }
  let closing;
  return { server, close: () => {
    if(closing)return closing;
    translationClosed=true;stopTranslation();stopWatchers();clients.forEach(c=>c.end());
    closing=new Promise(resolve=>server.close(()=>resolve())).then(()=>writeQueue);
    return closing;
  } };
}
