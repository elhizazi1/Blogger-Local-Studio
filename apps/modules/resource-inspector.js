const captions={
  missing:'ناقص محلياً',blocked:'محجوب في المعاينة',remote:'يحتاج اتصالاً',unverified:'غير قابل للتحقق',
  local:'متوفر محلياً',cached:'في التخزين المحلي',inline:'مضمّن في الصفحة'
};
const kinds={image:'صورة',font:'خط',script:'سكربت',style:'تنسيق',media:'وسائط',frame:'إطار',other:'مورد آخر'};
const reasons={omitted:'استبعده محرّك المعاينة','blogger-hosted':'خدمة مستضافة على Blogger'};
const item=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
export function mountResourceInspector(panel,{path,copy,select}){
  const el=id=>panel.querySelector('#'+id);
  const filter=el('resource-filter'), state=el('resource-state'), button=el('resource-run');
  const list=el('resource-list'), summary=el('resource-counts'), details=el('resource-details');
  const pre=el('resource-json'), copyButton=el('resource-copy'), feedback=el('resource-copy-feedback');
  const actions=el('resource-filter-row'), route=el('resource-path'), meta=el('resource-meta');
  let report=null, request=null;
  const setState=(text,tone='')=>{state.textContent=text;state.dataset.tone=tone;};
  function clear(){
    report=null;summary.replaceChildren();list.replaceChildren();meta.replaceChildren();pre.textContent='';
    details.hidden=true;details.open=false;actions.hidden=true;copyButton.disabled=true;feedback.textContent='';
  }
  function rows(){
    list.replaceChildren();
    const selected=report?.rows.filter(row=>!filter.value||row.state===filter.value)||[];
    if(report&&!selected.length)list.append(item('li','لا توجد موارد في هذه الفئة.'));
    for(const row of selected){
      const li=item('li');li.className='asset-item';
      const badges=item('div');badges.className='badges';
      const status=item('span',captions[row.state]||row.state);status.className='badge';status.dataset.assetState=row.state;
      badges.append(status);
      const kind=item('span',kinds[row.kind]||row.kind);kind.className='badge muted';badges.append(kind);
      if(row.hint){const hint=item('span','مرجع تحميل مؤجل');hint.className='badge muted';badges.append(hint);}
      li.append(badges);
      if(row.reference){const url=item('code',row.reference);url.dir='ltr';li.append(url);}
      const reason=row.reason&&reasons[row.reason];
      if(reason||row.line){
        const note=item('small');
        if(reason)note.append(item('span',reason));
        if(row.line){const location=item('code',String(row.line)+':'+String(row.column||1));note.append(' ',location);}
        li.append(note);
      }
      list.append(li);
    }
  }
  async function run(){
    request?.abort();clear();
    filter.value='';
    const controller=new AbortController(),target=path();
    request=controller;button.disabled=true;route.textContent=target;
    setState('جارٍ فحص الموارد…');
    const timer=setTimeout(()=>controller.abort(),12000);
    try{
      const response=await fetch('/__studio/api/resources?'+new URLSearchParams({path:target}),{cache:'no-store',redirect:'error',signal:controller.signal});
      if(!response.ok)throw Error('request');
      const result=await response.json();
      if(request!==controller)return;
      if(target!==path()){setState('تغيّر مسار المعاينة. أعد الفحص.');return;}
      report=result;
      for(const key of Object.keys(captions)){
        const card=item('div');card.className='inspector-row';
        card.append(item('small',captions[key]),item('strong',String(result.counts[key]??0)));summary.append(card);
      }
      meta.append(item('span',result.device==='mobile'?'الهاتف':'الحاسوب'),' · ',item('code',result.language),
        ' · ',item('code','HTTP '+String(result.pageStatus)));
      pre.textContent=JSON.stringify(result,null,2);copyButton.disabled=false;details.hidden=false;actions.hidden=false;
      if(result.truncated)setState('التقرير مختصر لأن الصفحة تجاوزت حد الفحص.','warn');
      else if(result.renderWarnings)setState('تم الفحص، لكن المحرّك تجاوز أجزاء لم يتمكن من عرضها.','warn');
      else setState('تم فحص موارد المعاينة المحلية.','ok');
      rows();
    }catch{if(request===controller)setState('تعذّر فحص موارد المعاينة.','error');}
    finally{clearTimeout(timer);if(request===controller){request=null;button.disabled=false;}}
  }
  filter.addEventListener('change',rows);
  button.addEventListener('click',run);
  copyButton.addEventListener('click',async()=>{
    const value=pre.textContent;if(!value)return;
    const ok=await copy(value);
    if(value!==pre.textContent)return;
    if(!ok)select(pre);
    feedback.textContent=ok?'تم النسخ ✓':'تعذر النسخ التلقائي. يمكنك تحديد النص ونسخه يدوياً.';
  });
  return {run};
}
