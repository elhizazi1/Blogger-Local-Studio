// Local Blogger widget editor. Settings are draft strings, never interpreted as
// HTML or fetched. Existing template-specific settings are kept verbatim.
export const widgetCatalog = [
  ['LinkList','قائمة روابط','external','رتّب أسماء الروابط ووجهاتها.'],
  ['Image','صورة','preview','اضبط رابط الصورة والتعليق والوجهة.'],
  ['PopularPosts','الأكثر قراءة','tool-gauge','عرض مجموعة من المقالات في المعاينة المحلية.'],
  ['HTML','HTML / جافا سكربت','tool-code','محتوى HTML أو جافا سكربت داخل القالب.'],
  ['Text','نص','tool-file','أضف نصاً أو محتوى بسيطاً.'],
  ['TextList','قائمة نصوص','tool-layers','قائمة عناصر نصية قابلة للترتيب.'],
  ['Label','التسميات','templates','عرض تصنيفات المقالات.'],
  ['BlogArchive','أرشيف المدونة','restore','عرض أرشيف المقالات حسب التاريخ.'],
  ['FeaturedPost','تدوينة مميزة','posts','إبراز أحد المقالات في المعاينة.'],
  ['PageList','الصفحات','tool-file','روابط الصفحات المحلية.'],
  ['Profile','الملف الشخصي','logo','بيانات المؤلف المحلية.'],
  ['BlogSearch','بحث','inspector','حقل البحث في المدونة.'],
  ['Attribution','حقوق النشر','tool-check','إظهار نص حقوق النشر.']
];
const BOOL=['true','false'];
const definitions={
  LinkList:[['sorting','ترتيب القائمة',['NONE','ALPHA','REVERSE_ALPHA'],'NONE']],
  TextList:[['sorting','ترتيب القائمة',['NONE','ALPHA','REVERSE_ALPHA'],'NONE']],
  Image:[['displayUrl','رابط الصورة','text',''],['link','رابط الوجهة','text',''],['caption','تعليق الصورة','text',''],['shrinkToFit','ملاءمة الصورة للعرض',BOOL,'false']],
  PopularPosts:[['numItemsToShow','عدد المقالات','number','5'],['timeRange','الفترة الزمنية',['ALL_TIME','LAST_YEAR','LAST_MONTH','LAST_WEEK'],'LAST_WEEK'],['showThumbnails','عرض الصور المصغرة',BOOL,'true'],['showSnippets','عرض مقتطفات المقالات',BOOL,'true']],
  HTML:[['content','محتوى HTML','textarea','']],
  Text:[['text','المحتوى النصي','textarea','']],
  Label:[['display','طريقة العرض',['LIST','CLOUD'],'LIST'],['sorting','ترتيب القائمة',['ALPHA','FREQUENCY'],'ALPHA'],['showFreqNumbers','عرض عدد المقالات',BOOL,'true']],
  BlogArchive:[['style','طريقة العرض',['HIERARCHY','FLAT','MENU'],'HIERARCHY'],['showPosts','عرض المقالات',BOOL,'true']],
  FeaturedPost:[['showSnippet','عرض مقتطفات المقالات',BOOL,'true'],['showPostTitle','عرض عنوان المقال',BOOL,'true'],['showFirstImage','عرض الصورة البارزة',BOOL,'true']],
  PageList:[['homeTitle','عنوان الصفحة الرئيسية','text','']],
  Attribution:[['copyright','نص حقوق النشر','text','']]
};
const optionLabels={NONE:'ترتيب يدوي',ALPHA:'أبجدي',REVERSE_ALPHA:'أبجدي عكسي',ALL_TIME:'كل الوقت',LAST_YEAR:'آخر سنة',LAST_MONTH:'آخر شهر',LAST_WEEK:'آخر أسبوع',FREQUENCY:'حسب عدد المقالات',LIST:'قائمة',CLOUD:'سحابة',HIERARCHY:'متدرج',FLAT:'قائمة مسطحة',MENU:'قائمة منسدلة'};
export function newWidgetDraft(type) {
  return {type,title:'',visible:true,settings:(definitions[type]||[]).map(([name,,,value])=>({name,value,cdata:false}))};
}
export function cloneWidget(widget) {
  return {...widget,settings:(widget.settings||[]).map(s=>({...s}))};
}
export function updateSetting(widget,name,value) {
  const found=widget.settings.find(s=>s.name===name);
  if(found)found.value=value;else widget.settings.push({name,value,cdata:false});
}
const indexPattern=type=>type==='LinkList'?/^(text|link)-(0|[1-9]\d{0,8})$/:type==='TextList'?/^(item)-(0|[1-9]\d{0,8})$/:null;
// Only recognized indexed settings are managed. An unusual template encoding
// falls back to the original raw controls rather than reinterpreting its data.
export function indexedRows(widget) {
  const pattern=indexPattern(widget.type);
  if(!pattern)return null;
  const entries=new Map(),seen=new Set();
  for(const s of widget.settings||[]) {
    if(seen.has(s.name))return null;seen.add(s.name);
    const m=pattern.exec(s.name);
    if(!m){
      if(/^(?:text|link|item)-\d/.test(s.name))return null;
      continue;
    }
    const i=Number(m[2]),entry=entries.get(i)||{index:i};
    entry[m[1]]=s.value;entries.set(i,entry);
  }
  const rows=[...entries.values()].sort((a,b)=>a.index-b.index);
  if(rows.length>500||widget.type==='LinkList'&&rows.some(row=>!Object.hasOwn(row,'text')))return null;
  return rows;
}
export function replaceIndexedRows(widget,rows) {
  const original=indexedRows(widget);
  if(!original||!Array.isArray(rows)||rows.length>500)throw new Error('Unsupported list settings');
  const pattern=indexPattern(widget.type);
  // Reassign ordered row content to the existing sorted indexes. Append at the
  // next available index, erase only surplus known index settings.
  const indices=original.map(row=>row.index);
  let next=indices.length?indices.at(-1)+1:0;
  while(indices.length<rows.length){if(next>999999999)throw new Error('Too many list entries');indices.push(next++);}
  const desired=new Map();
  rows.forEach((row,i)=>{
    const index=indices[i];
    if(widget.type==='LinkList'){
      desired.set('text-'+index,String(row.text??''));
      if(Object.hasOwn(row,'link'))desired.set('link-'+index,String(row.link??''));
    }else desired.set('item-'+index,String(row.item??''));
  });
  const updated=[];
  for(const s of widget.settings){
    if(!pattern.test(s.name))updated.push(s);
    else if(desired.has(s.name)){updated.push({...s,value:desired.get(s.name)});desired.delete(s.name);}
  }
  for(const [name,value] of desired)updated.push({name,value,cdata:false});
  widget.settings=updated;
}
export function settingDiff(widget,base={}) {
  const settings=Object.create(null),current=new Set();
  for(const s of widget.settings||[]){current.add(s.name);if(!Object.hasOwn(base,s.name)||base[s.name]!==s.value)settings[s.name]=s.value;}
  const removeSettings=Object.keys(base).filter(name=>!current.has(name));
  return {settings,removeSettings};
}
export function widgetDraftKey(w){return JSON.stringify([w.title,w.visible,(w.settings||[]).map(s=>[s.name,s.value]).sort((a,b)=>a[0].localeCompare(b[0]))]);}
export function validateWidgetDraft(w,original=null) {
  const previous=new Map((original?.settings||[]).map(s=>[s.name,s.value]));
  const titleOk=w.title===original?.title||(typeof w.title==='string'&&w.title.length<=200&&!/[\u0000-\u001f\u007f]/.test(w.title));
  return titleOk&&(w.settings||[]).every(s=>previous.get(s.name)===s.value||(typeof s.value==='string'&&s.value.length<=20000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s.value)));
}
// Direction is a rendering hint, not a modification of the stored value.
// Known technical fields are always LTR even when a URL includes Arabic.
// Unstructured values may be prose or configuration, so detect only clear
// technical syntax and otherwise let the browser choose the first strong text.
export function widgetValueDirection(name,value='',type=''){
  if(/^(?:url|displayUrl|sourceUrl|link|href|src|date|time|timezone|displayHeight|displayWidth|sectionWidth|numItemsToShow|numItemsToDisplay)$/i.test(name))return 'ltr';
  if(type==='HTML'&&name==='content')return 'ltr';
  const text=String(value).trim();
  if(/^(?:[a-z][a-z0-9+.-]*:\/\/|(?:mailto|tel|data):|\/\/|\/|#|<[/!?a-z]|(?:GMT|UTC)[+-]\d|\d{4}-\d{2}-\d{2}(?:$|[T ])|\d{1,2}:\d{2}(?::\d{2})?$)/i.test(text))return 'ltr';
  return 'auto';
}
export function buildWidgetFields(widget,{h,icon,t,onChange,adding=false}){
  const wrap=h('div',{class:'widget-config-fields'});
  const unique=new Set((widget.settings||[]).map(s=>s.name));
  const ambiguous=unique.size!==(widget.settings||[]).length;
  if(ambiguous){wrap.append(h('p',{class:'note','data-tone':'warn',text:'يحتوي القالب على أسماء إعدادات مكررة. يمكنك تعديل العنوان والظهور، وتبقى الإعدادات كما هي.'}));return wrap;}
  const originalNames=new Set(widget.settings.map(s=>s.name));
  const find=name=>widget.settings.find(s=>s.name===name);
  const field=(name,label,kind,defaultValue='',raw=false)=>{
    const initial=find(name)?.value??defaultValue;let control;
    const id='widget-field-'+name,direction=kind==='number'?'ltr':widgetValueDirection(name,initial,widget.type);
    if(kind===BOOL){
      control=h('input',{id,type:'checkbox','data-setting-name':name});
      control.checked=initial==='true';
      control.addEventListener('change',()=>{updateSetting(widget,name,String(control.checked));onChange();});
      return h('label',{class:'widget-setting-toggle',for:id},h('span',{text:label}),control);
    }
    if(Array.isArray(kind)){
      const options=kind.includes(initial)?kind:[initial,...kind];control=h('select',{id,'data-setting-name':name},options.map(o=>h('option',{value:o,text:optionLabels[o]||o})));control.value=initial;
    }else if(kind==='textarea'){
      control=h('textarea',{id,'data-setting-name':name,rows:Math.min(9,Math.max(3,initial.split('\n').length+1)),dir:direction,maxlength:'20000'});control.value=initial;
    }else{
      control=h('input',{id,'data-setting-name':name,type:kind==='number'?'number':'text',dir:direction,maxlength:'20000',inputmode:kind==='number'?'numeric':null});control.value=initial;
    }
    control.addEventListener('input',()=>{if(control.tagName!=='SELECT')control.dir=kind==='number'?'ltr':widgetValueDirection(name,control.value,widget.type);updateSetting(widget,name,control.value);onChange();});control.addEventListener('change',()=>{updateSetting(widget,name,control.value);onChange();});
    return h('div',{class:'widget-config-field'},h('label',{for:id},h('span',{text:label,dir:raw?'ltr':null,'data-no-i18n':raw?true:null}),raw&&h('code',{text:name,dir:'ltr','data-no-i18n':true})),control);
  };
  const primary=definitions[widget.type]||[],handled=new Set();
  for(let [name,label,kind,def] of primary){
    if(widget.type==='Image'&&name==='displayUrl'&&!find('displayUrl')&&find('sourceUrl'))name='sourceUrl';
    if(widget.type==='PopularPosts'&&name==='numItemsToShow'&&!find(name)&&find('numItemsToDisplay'))name='numItemsToDisplay';
    // An unexpected legacy boolean value is kept as raw text, never silently normalized.
    if(kind===BOOL&&find(name)&&!BOOL.includes(find(name).value))kind='text';
    if(kind==='number'&&find(name)&&! /^-?\d+$/.test(find(name).value))kind='text';
    wrap.append(field(name,label,kind,def));handled.add(name);
  }
  if(widget.type==='Image')wrap.append(h('p',{class:'note widget-config-note',text:'ألصق رابط صورة أو مساراً محلياً. لا يتم رفع الصور أو جلبها من الإنترنت داخل هذه النافذة.'}));
  if(widget.type==='PopularPosts')wrap.append(h('p',{class:'note widget-config-note',text:'تُحفظ الفترة الزمنية في القالب؛ تستخدم المعاينة المقالات المحلية ولا تعرض إحصاءات Blogger الفعلية.'}));
  const rows=indexedRows(widget);
  if(rows){
    const listBox=h('section',{class:'widget-list-config','aria-label':'عناصر القائمة'}),list=h('div',{class:'widget-link-list'}),listHead=h('div',{class:'widget-list-head'},h('h4',{text:'عناصر القائمة'}));
    let editing=-1;
    let localRows=rows.map(r=>({...r}));
    const applyRows=()=>{replaceIndexedRows(widget,localRows);onChange();};
    const draw=()=>{
      list.replaceChildren();
      if(!localRows.length)list.append(h('p',{class:'note',text:'لا توجد عناصر في القائمة.'}));
      localRows.forEach((row,index)=>{
        const title=widget.type==='LinkList'?row.text:row.item,target=widget.type==='LinkList'?row.link:null;
        const button=(action,label,symbol,disabled,fn)=>h('button',{type:'button',class:'mini','data-row-action':action,'aria-label':label,title:label,disabled,onclick:fn},icon(symbol));
        const item=h('div',{class:'widget-link-row','data-row-index':index});
        const name=h('div',{class:'widget-link-summary'},h('strong',{text:title||'عنصر بدون اسم',dir:'auto','data-no-i18n':title?true:null}),target!==null&&target!==undefined&&h('small',{text:target,dir:widgetValueDirection('target',target,widget.type),'data-no-i18n':true}));
        const actions=h('div',{class:'widget-link-actions'},
          button('up','نقل لأعلى','up',index===0,()=>{[localRows[index-1],localRows[index]]=[localRows[index],localRows[index-1]];editing=-1;applyRows();draw();}),
          button('down','نقل لأسفل','down',index===localRows.length-1,()=>{[localRows[index+1],localRows[index]]=[localRows[index],localRows[index+1]];editing=-1;applyRows();draw();}),
          button('edit','تعديل العنصر','pencil',false,()=>{editing=editing===index?-1:index;draw();if(editing===index)item.ownerDocument.querySelector('#widget-row-name-'+index)?.focus();}),
          button('delete','حذف العنصر','trash',false,()=>{localRows.splice(index,1);editing=-1;applyRows();draw();}));
        item.append(h('div',{class:'widget-link-line'},name,actions));
        if(editing===index){
          const nameField=h('input',{id:'widget-row-name-'+index,type:'text',dir:'auto',maxlength:'20000',value:title||'','aria-label':'اسم العنصر'});
          const targetField=widget.type==='LinkList'?h('input',{id:'widget-row-target-'+index,type:'text',dir:widgetValueDirection('target',target||'',widget.type),maxlength:'20000',value:target||'','aria-label':'رابط أو قيمة'}):null;
          // Changes are already modal-local: applying the whole dialog will include them.
          nameField.addEventListener('input',()=>{if(widget.type==='LinkList')row.text=nameField.value;else row.item=nameField.value;applyRows();name.querySelector('strong').textContent=nameField.value||t('عنصر بدون اسم');});
          targetField?.addEventListener('input',()=>{targetField.dir=widgetValueDirection('target',targetField.value,widget.type);row.link=targetField.value;applyRows();const summary=name.querySelector('small');if(summary){summary.textContent=row.link;summary.dir=targetField.dir;}});
          const fields=h('div',{class:'widget-link-edit'},h('label',{for:nameField.id,text:'اسم العنصر'}),nameField,targetField&&h('label',{for:targetField.id,text:'رابط أو قيمة'}),targetField,h('button',{type:'button',class:'btn widget-row-done',text:'تم',onclick:()=>{editing=-1;draw();}}));
          item.append(fields);
        }
        list.append(item);
      });
      add.disabled=localRows.length>=500;
    };
    const add=h('button',{type:'button',class:'btn widget-link-add',onclick:()=>{if(localRows.length>=500)return;localRows.push(widget.type==='LinkList'?{text:'',link:''}:{item:''});editing=localRows.length-1;applyRows();draw();list.querySelector('#widget-row-name-'+editing)?.focus();}},icon('plus'),h('span',{text:'إضافة عنصر'}));
    listBox.append(listHead,list,add,h('p',{class:'note widget-config-note',text:'يظهر ترتيب العناصر اليدوي عند اختيار «ترتيب يدوي».'}));wrap.append(listBox);draw();
    const pattern=indexPattern(widget.type);for(const name of originalNames)if(pattern.test(name))handled.add(name);
  }else if(indexPattern(widget.type))wrap.append(h('p',{class:'note widget-config-note',text:'تستخدم هذه الأداة تنسيقاً غير معتاد للقائمة. تُعرض إعداداتها الأصلية أدناه دون إعادة ترقيم.'}));
  const extra=widget.settings.filter(s=>!handled.has(s.name)&&!(rows&&indexPattern(widget.type).test(s.name)));
  if(extra.length){
    const detail=h('details',{class:'widget-extra-settings',open:!primary.length&&!rows},h('summary',{text:'إعدادات القالب الإضافية'}));
    for(const s of extra){
      const v=s.value;const kind=BOOL.includes(v)?BOOL:/^-?\d+$/.test(v)?'number':v.length>60||/[\n<]/.test(v)?'textarea':'text';
      const label=s.name.replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/^./,c=>c.toUpperCase());detail.append(field(s.name,label,kind,'',true));
    }
    wrap.append(detail);
  }
  if(!primary.length&&!rows&&!extra.length)wrap.append(h('p',{class:'note',text:'لا توجد إعدادات لهذه الأداة في القالب.'}));
  return wrap;
}
