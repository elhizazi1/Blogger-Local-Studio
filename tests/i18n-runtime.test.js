import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source=JSON.parse(await readFile(new URL('../locales/_source.json',import.meta.url),'utf8'));
const ar=JSON.parse(await readFile(new URL('../locales/ar.json',import.meta.url),'utf8'));
const en=JSON.parse(await readFile(new URL('../locales/en.json',import.meta.url),'utf8'));
const client=await readFile(new URL('../apps/shared/i18n.js',import.meta.url),'utf8');

function element(tag,attrs={},children=[]){
  const e={nodeType:1,tagName:tag.toUpperCase(),attributes:new Map(Object.entries(attrs)),parentNode:null,childNodes:[],hasAttribute(k){return this.attributes.has(k)},getAttribute(k){return this.attributes.get(k)??null},setAttribute(k,v){this.attributes.set(k,String(v))},replaceChildren(...nodes){for(const n of this.childNodes)n.parentNode=null;this.childNodes=nodes;for(const n of nodes)n.parentNode=this;}};
  Object.defineProperty(e,'textContent',{get(){return e.childNodes.map(n=>n.textContent).join('')},set(v){e.replaceChildren(text(v))}});
  e.replaceChildren(...children);return e;
}
function text(value){
  const node={nodeType:3,nodeValue:String(value),parentNode:null};
  Object.defineProperty(node,'textContent',{get(){return node.nodeValue},set(v){node.nodeValue=String(v)}});
  return node;
}
function descendants(root){return (root.childNodes||[]).flatMap(n=>[n,...descendants(n)]);}
async function runtime({saved='en',manual=false,delay={},extras=[]}={}){
  const html=element('html',{},[]),storage=new Map([['studio.lang',saved]]),events={};
  const document={
    nodeType:9,documentElement:html,currentScript:{hasAttribute(k){return k==='data-manual'&&manual}},
    createTextNode:text,
    createTreeWalker(root){const nodes=descendants(root);let i=0;return{nextNode(){return nodes[i++]||null}}},
  };
  const info={source,languages:[ar.meta,en.meta,...extras.map(locale=>locale.meta)]};
  const context={document,NodeFilter:{SHOW_ELEMENT:1,SHOW_TEXT:2},MutationObserver:class {observe(){}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},navigator:{languages:['ar-MA']},setTimeout,clearTimeout,window:{addEventListener(type,fn){events[type]=fn;}},fetch:async url=>{
    const key=/\/locales\/([^/]+)\.json$/.exec(url)?.[1]||null;
    let value=url.endsWith('/api/locales')?info:key==='ar'?ar:key==='en'?en:extras.find(locale=>locale.meta.code===key);
    if(key&&delay[key]) await new Promise(r=>setTimeout(r,delay[key]));
    return {ok:true,json:async()=>value};
  }};
  runInNewContext(client,context);
  const i18n=context.window.StudioI18n;
  await i18n.ready;
  return {html,i18n,storage,events,info};
}

test('catalogues contain only metadata/strings, all UI sources have consistent translations',()=>{
  assert.deepEqual(Object.keys(ar).sort(),['meta','strings']);
  assert.deepEqual(Object.keys(en).sort(),['meta','strings']);
  const reverse=new Map();
  for(const [id,phrase] of Object.entries(source.strings)){
    assert.ok(phrase.trim()&&en.strings[id].trim(),id);
    assert.equal(ar.strings[id],phrase,id);
    if(reverse.has(phrase))assert.equal(en.strings[id],reverse.get(phrase),id);
    else reverse.set(phrase,en.strings[id]);
    assert.ok(!/[\uFFFD]/.test(en.strings[id]),id);
  }
});
test('runtime translates compound statuses, count prefixes, permissions and recognized API diagnostics',async()=>{
  const {i18n}=await runtime();
  assert.equal(i18n.t('نوع الصفحة: الرئيسية | عدد المقالات: 10'),'Page type: Home | Posts: 10');
  assert.equal(i18n.t('✓ [أفضل الممارسات]'),'✓ [Best practices]');
  assert.equal(i18n.t('10 (عمق 3)'),'10 (depth 3)');
  assert.equal(i18n.t('وضع أوفلاين · OAuth'),'Offline · OAuth');
  assert.equal(i18n.t('القالب النشط: القالب الأبيض الافتراضي'),'Active template: White default');
  assert.equal(i18n.t('عدد المتغيرات: 1'),'Variables: 1');
  assert.equal(i18n.t('قراءة XML للقالب النشط, قراءة ملخص المدونة المحلية'),'Read active template XML, Read local blog summary');
  assert.equal(i18n.t('تم التبديل إلى: حفظ · حذف'),'Switched to: حفظ · حذف','user workspace names in dynamic suffixes are preserved');
  const diagnostic=i18n.errorSource('Invalid plugin icon');
  assert.equal(diagnostic,'أيقونة الإضافة غير صالحة');
  assert.equal(i18n.error('Invalid plugin icon'),'Invalid plugin icon');
  const auditSource=i18n.errorSource('Add alt attributes to 5 image(s).');
  assert.equal(auditSource,'أضف سمات alt إلى 5 من الصور.');
  assert.equal(i18n.t(auditSource),'Add alt attributes to 5 image(s).');
  await i18n.setLanguage('ar');
  assert.equal(i18n.error('Invalid plugin icon'),diagnostic);
  assert.equal(i18n.error('Add alt attributes to 5 image(s).'),auditSource);
  assert.equal(i18n.error('Rendered HTML is 123.4 KB (target <= 120 KB on mobile).'),'حجم HTML المعروض 123.4 KB (الهدف ألا يتجاوز 120 KB في وضع mobile).');
  assert.equal(i18n.error('Blogger public import failed: timeout'),'فشل استيراد مدونة Blogger العامة: timeout');
  assert.equal(i18n.error('Blogger import incomplete (posts): timeout. The current local content was not replaced.'),'استيراد Blogger غير مكتمل (posts): timeout. لم يُستبدل المحتوى المحلي الحالي.');
  assert.equal(i18n.error('The public pages feed is unavailable (HTTP 404); no pages were imported.'),'خلاصة الصفحات العامة غير متاحة (HTTP 404)؛ لم تُستورد أي صفحات.');
  assert.equal(i18n.error('Arbitrary remote error details'),'Arbitrary remote error details');
});
test('old-engine route diagnostics identify the method and route without account or query data',async()=>{
  const {i18n}=await runtime();
  const missing=i18n.apiErrorMessage('GET','language-packs?state=NEVER_SHOW_QUERY',404,'Unknown API route');
  assert.equal(missing,'Studio API route is unavailable (GET /__studio/api/language-packs). Stop the current server, start Studio from the matching release folder, then reload the page.');
  assert.equal(i18n.error(missing),missing);
  const missingPost=i18n.apiErrorMessage('GET','blogger/blogs/123456789/posts/987654321?pageToken=NEVER_SHOW_TOKEN',404,'Unknown API route','BLS_UNKNOWN_API_ROUTE');
  assert.match(missingPost,/GET \/__studio\/api\/blogger\/blogs\/:blog\/posts\/:item/);
  assert.doesNotMatch(missingPost,/123456789|987654321|NEVER_SHOW_TOKEN/);
  // Real Blogger errors must not be reclassified as old-engine mismatch.
  assert.equal(i18n.apiErrorMessage('GET','blogger/blogs/123/posts',404,'Blog not found'),'Blog not found');
  assert.equal(i18n.apiErrorMessage('GET','blogger/blogs/123/posts',403,'Permission denied'),'Permission denied');
  await i18n.setLanguage('ar');
  assert.equal(i18n.error(missing),'مسار API في Studio غير متاح (GET /__studio/api/language-packs). أوقف الخادم الحالي، وشغّل Studio من مجلد الإصدار المطابق، ثم أعد تحميل الصفحة.');
  assert.match(i18n.error(missingPost),/GET \/__studio\/api\/blogger\/blogs\/:blog\/posts\/:item/);
  const sourceText=i18n.errorSource(missing);
  await i18n.setLanguage('en');
  assert.equal(i18n.t(sourceText),missing);
});
test('live language switching preserves source text, textarea labels and protected user content',async()=>{
  const {html,i18n}=await runtime();
  const button=element('button',{'title':'حفظ'},[text('حفظ')]);
  const input=element('textarea',{placeholder:'محتوى الصفحة (HTML بسيط)','aria-label':'محرّر XML'},[text('حفظ')]);
  const authored=element('p',{'data-no-i18n-text':'',title:'عنوان المقال'},[text('حفظ')]);
  const raw=element('div',{'data-no-i18n':''},[element('span',{},[text('حذف')])]);
  html.replaceChildren(button,input,authored,raw);
  i18n.apply(html);
  assert.equal(html.getAttribute('dir'),'ltr');
  assert.equal(button.textContent,'Save');
  assert.equal(button.getAttribute('title'),'Save');
  assert.equal(input.getAttribute('placeholder'),'Page content (simple HTML)');
  assert.equal(input.getAttribute('aria-label'),'XML editor');
  assert.equal(input.textContent,'حفظ');
  assert.equal(authored.textContent,'حفظ');
  assert.equal(authored.getAttribute('title'),'Post title');
  assert.equal(raw.textContent,'حذف');
  i18n.setText(button,'تم حفظ المقال.');
  i18n.setAttr(button,'title','حذف المقال');
  assert.equal(button.textContent,'Post saved.');
  assert.equal(i18n.sourceText(button),'تم حفظ المقال.');
  await i18n.setLanguage('ar');
  assert.equal(html.getAttribute('dir'),'rtl');
  assert.equal(button.textContent,'تم حفظ المقال.');
  assert.equal(button.getAttribute('title'),'حذف المقال');
  assert.equal(input.getAttribute('placeholder'),'محتوى الصفحة (HTML بسيط)');
  assert.equal(authored.getAttribute('title'),'عنوان المقال');
  await i18n.setLanguage('en');
  assert.equal(button.textContent,'Post saved.');
  assert.equal(button.getAttribute('title'),'Delete post');
  assert.equal(authored.textContent,'حفظ');
  assert.equal(input.textContent,'حفظ');
});
test('latest selected language wins when localization requests complete out of order',async()=>{
  const {html,i18n,storage}=await runtime({delay:{ar:40,en:5}});
  const older=i18n.setLanguage('ar'), latest=i18n.setLanguage('en');
  await Promise.all([older,latest]);
  assert.equal(i18n.language,'en');
  assert.equal(html.getAttribute('dir'),'ltr');
  assert.equal(storage.get('studio.lang'),'en');
  assert.equal(await i18n.setLanguage('unknown'),false);
});
test('manual shadow-root mode updates only observed roots when language changes',async()=>{
  const {html,i18n}=await runtime({manual:true});
  html.replaceChildren(text('حفظ'));let root=element('div',{},[text('حفظ')]);
  i18n.apply(root);i18n.observe(root);
  assert.equal(root.textContent,'Save');
  assert.equal(html.textContent,'حفظ');
  await i18n.setLanguage('ar'); assert.equal(root.textContent,'حفظ');
  await i18n.setLanguage('en'); assert.equal(root.textContent,'Save');
  assert.equal(html.textContent,'حفظ');
});

test('an older locale response cannot reactivate a pack removed during language selection',async()=>{
  const extra={meta:{...en.meta,code:'zz',name:'Test locale',nativeName:'Test',dir:'rtl'},strings:en.strings};
  const {html,i18n,storage,info}=await runtime({extras:[extra],delay:{zz:40}});
  const pending=i18n.setLanguage('zz');
  info.languages=[ar.meta,en.meta];
  await i18n.refreshLanguages();
  assert.equal(await pending,false);
  assert.equal(i18n.language,'en');
  assert.equal(html.getAttribute('dir'),'ltr');
  assert.equal(storage.get('studio.lang'),'en');
  assert.equal(i18n.languages.some(l=>l.code==='zz'),false);
});
