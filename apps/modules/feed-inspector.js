// This inspector reads the same local endpoints as preview themes. No writes,
// user-provided destinations, redirects, or markup execution.
const ATOM='http://www.w3.org/2005/Atom';
const OPENSEARCH='http://a9.com/-/spec/opensearchrss/1.0/';
const MAX_BYTES=5*1024*1024;
const totalCount = value => {
  if (!/^\d+$/.test(String(value??'')) || !Number.isSafeInteger(Number(value))) throw new Error('format');
  return Number(value);
};
const string=value=>typeof value==='string'?value:'';

export function feedPath({format,limit,query,language}){
  const params=new URLSearchParams({alt:format==='atom'?'atom':'json','max-results':[5,10,25].includes(Number(limit))?String(Number(limit)):'10'});
  if(string(query).trim())params.set('q',query.trim().slice(0,120));
  if(language==='ar'||language==='en')params.set('__bls_lang',language);
  return '/feeds/posts/default?'+params;
}

export function parseFeed(format,body,parseXML=raw=>new DOMParser().parseFromString(raw,'application/xml')){
  let total, entries;
  if(format==='atom'){
    const root=parseXML(body).documentElement;
    if(root?.namespaceURI!==ATOM||root.localName!=='feed'||root.getElementsByTagNameNS('*','parsererror').length)throw new Error('format');
    const field=(el,ns,name)=>[...el.children].find(child=>child.namespaceURI===ns&&child.localName===name)?.textContent;
    total=totalCount(field(root,OPENSEARCH,'totalResults'));
    entries=[...root.children].filter(el=>el.namespaceURI===ATOM&&el.localName==='entry')
      .map(el=>({title:string(field(el,ATOM,'title')),published:string(field(el,ATOM,'published'))}));
  }else{
    const feed=JSON.parse(body)?.feed;
    if(!feed||!Array.isArray(feed.entry)||feed.entry.some(item=>!item||typeof item.title?.$t!=='string'))throw new Error('format');
    total=totalCount(feed['openSearch$totalResults']?.$t);
    entries=feed.entry.map(item=>({title:item.title.$t,published:string(item.published?.$t)}));
  }
  if(total<entries.length||(!entries.length&&total>0)||entries.some(entry=>!entry.title))throw new Error('format');
  return {total,entries};
}

async function readLimited(response){
  const reader=response.body?.getReader();
  if(!reader) throw new Error('body');
  const decoder=new TextDecoder();
  let bytes=0, text='';
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>MAX_BYTES){await reader.cancel().catch(()=>{});throw Error('limit');}
      text+=decoder.decode(value,{stream:true});
    }
    return text+decoder.decode();
  }finally{reader.releaseLock();}
}

export function mountFeedInspector(panel,{getLanguage,copy,select}){
  const el=id=>panel.querySelector('#'+id);
  const form=el('feed-form'), run=el('feed-run'), state=el('feed-state'), metrics=el('feed-metrics');
  const rawPanel=el('feed-raw-panel'), raw=el('feed-raw'), copyButton=el('feed-copy'), feedback=el('feed-copy-feedback');
  const sample=el('feed-sample'), list=el('feed-entries'), route=el('feed-path');
  let active=null, payload='';
  const status=(text,tone='')=>{state.textContent=text;state.dataset.tone=tone;};
  function clear(){
    payload='';raw.textContent='';raw.scrollTop=0;raw.scrollLeft=0;rawPanel.hidden=true;rawPanel.open=false;
    copyButton.disabled=true;feedback.textContent='';metrics.hidden=true;sample.hidden=true;list.replaceChildren();
    for(const id of ['feed-http','feed-total','feed-returned'])el(id).textContent='—';
  }
  function updatePath(){
    const path=feedPath({format:el('feed-format').value,limit:el('feed-limit').value,query:el('feed-query').value,language:getLanguage()});
    route.textContent=path;
    return path;
  }
  function invalidate(){
    active?.abort();
    active=null;run.disabled=false;
    clear();updatePath();
    status('اضغط فحص الخلاصة لقراءة الرد المحلي.');
  }
  form.addEventListener('input',invalidate);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    invalidate();
    const controller=new AbortController(),format=el('feed-format').value;
    active=controller;run.disabled=true;
    const path=updatePath();
    let timedOut=false;
    const timer=setTimeout(()=>{timedOut=true;controller.abort();},10000);
    status('جارٍ فحص الخلاصة…');
    try{
      const reply=await fetch(path,{method:'GET',cache:'no-store',redirect:'error',signal:controller.signal});
      if(active!==controller)return;
      el('feed-http').textContent=String(reply.status);metrics.hidden=false;
      const data=await readLimited(reply);
      if(active!==controller)return;
      payload=data;raw.textContent=data;rawPanel.hidden=!data;copyButton.disabled=!data;
      if(!reply.ok){status('الخادم أعاد خطأ.', 'error');return;}
      const expected=format==='atom'?'application/atom+xml':'application/json';
      try{
        if(reply.headers.get('Content-Type')?.split(';',1)[0].trim().toLowerCase()!==expected)throw new Error('format');
        const {total,entries}=parseFeed(format,data);
        el('feed-total').textContent=String(total);
        el('feed-returned').textContent=String(entries.length);
        for(const entry of entries.slice(0,5)){
          const item=document.createElement('li'),title=document.createElement('strong'), date=document.createElement('small');
          title.textContent=entry.title;title.dir='auto';date.textContent=entry.published;date.dir='ltr';
          item.append(title,date);list.append(item);
        }
        sample.hidden=!entries.length;
        status(entries.length?'الخلاصة تعمل محلياً.':'الخلاصة تعمل لكن لا توجد مقالات مطابقة.',entries.length?'ok':'empty');
      }catch{status('تعذّرت قراءة الرد بالتنسيق المختار.','error');}
    }catch(error){
      if(active===controller)status(timedOut?'انتهت مهلة فحص الخلاصة.':error.message==='limit'?'الرد أكبر من 5 MB. قلّل عدد المقالات وأعد الفحص.':'تعذّر الاتصال بالخلاصة المحلية.','error');
    }finally{
      clearTimeout(timer);
      if(active===controller){active=null;run.disabled=false;}
    }
  });
  copyButton.addEventListener('click',async()=>{
    const value=payload;
    if(!value)return;
    const copied=await copy(value);
    if(value!==payload)return;
    if(!copied)select(raw);
    feedback.textContent=copied?'تم النسخ ✓':'تعذر النسخ التلقائي. يمكنك تحديد النص ونسخه يدوياً.';
  });
  invalidate();
  return {refresh:invalidate};
}
