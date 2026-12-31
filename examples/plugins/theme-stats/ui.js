// Example SDK v1 plugin. No external imports, network, or write capabilities.
const B_NS='http://www.google.com/2005/gml/b';

// For hybrid Blogger templates which are not strict XML, count source opening
// tags without counting fake tags in comments, CDATA, attributes or raw scripts.
// The fallback is explicitly labelled an estimate in the UI.
export function countSourceTags(xml){
  const namePattern=/[A-Za-z_][A-Za-z0-9_.:-]*/y;
  let sections=0,widgets=0,i=0;
  const after=(start,delimiter)=>{
    const end=xml.indexOf(delimiter,start);
    return end<0?xml.length:end+delimiter.length;
  };
  function tagEnd(start){
    let quote='',depth=0;
    for(let at=start;at<xml.length;at++){
      const c=xml[at];
      if(quote){if(c===quote)quote='';continue;}
      if(c==='"'||c==="'"){quote=c;continue;}
      if(c==='[')depth++;
      else if(c===']'&&depth)depth--;
      else if(c==='>'&&depth===0)return at+1;
    }
    return xml.length;
  }
  while(i<xml.length){
    const start=xml.indexOf('<',i);
    if(start<0)break;
    if(xml.startsWith('<!--',start)){i=after(start+4,'-->');continue;}
    if(xml.startsWith('<![CDATA[',start)){i=after(start+9,']]>');continue;}
    if(xml.startsWith('<?',start)){i=after(start+2,'?>');continue;}
    if(xml[start+1]==='!'||xml[start+1]==='/'){i=tagEnd(start+2);continue;}
    namePattern.lastIndex=start+1;
    const match=namePattern.exec(xml);
    if(!match){i=start+1;continue;}
    const name=match[0];
    i=tagEnd(namePattern.lastIndex);
    if(name==='b:section')sections++;
    if(name==='b:widget')widgets++;
    if((name.toLowerCase()==='script'||name.toLowerCase()==='style')&&!/\/\s*>$/.test(xml.slice(Math.max(start,i-8),i))){
      const close=new RegExp('</'+name+'\\s*>','gi');
      close.lastIndex=i;
      const end=close.exec(xml);
      i=end?close.lastIndex:xml.length;
    }
  }
  return {sections,widgets};
}

export function inspectTheme(xml){
  if(typeof xml!=='string')throw new Error('Invalid theme XML snapshot');
  let counts=null;
  // Do not invoke an XML parser on a custom/entity-bearing or external DTD.
  // Ordinary Blogger templates may include the harmless simple <!DOCTYPE html>.
  if(typeof DOMParser==='function'&&!/<!DOCTYPE\s+(?!html\s*>)/i.test(xml)){
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    if(!doc.getElementsByTagName('parsererror').length){
      counts={
        sections:doc.getElementsByTagNameNS(B_NS,'section').length,
        widgets:doc.getElementsByTagNameNS(B_NS,'widget').length
      };
    }
  }
  return {bytes:new TextEncoder().encode(xml).length,...(counts??countSourceTags(xml)),estimated:!counts};
}

const paths={
  chart:['M4 4v16h16','M8 16v-4','M12 16V8','M16 16V5'],
  file:['M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z','M14 3v6h6','m9 13-2 2 2 2','m15 13 2 2-2 2'],
  section:['M4 4h16v5H4z','M4 12h16v8H4z','M10 12v8'],
  widget:['M4 4h6v6H4z','M14 4h6v6h-6z','M4 14h6v6H4z','M14 14h6v6h-6z'],
  lock:['M6 10h12v11H6z','M9 10V7a3 3 0 0 1 6 0v3'],
  info:['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z','M12 11v5','M12 8h.01']
};
const elem=(tag,cls,text)=>{
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(text!==undefined)e.textContent=text;
  return e;
};
function icon(name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'20',height:'20',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(k,v);
  for(const d of paths[name]){
    const p=document.createElementNS('http://www.w3.org/2000/svg','path');
    p.setAttribute('d',d);svg.append(p);
  }
  return svg;
}
export async function mount(root,sdk){
  const {xml}=await sdk.theme.read();
  const metrics=inspectTheme(xml);
  const ar=document.documentElement.lang==='ar';
  const number=new Intl.NumberFormat(ar?'ar':'en',{maximumFractionDigits:0});
  const styles=elem('style');
  styles.textContent=`
    .ts-overview{--ts-ink:#166b63;display:grid;gap:12px;min-width:0}
    .ts-overview[data-theme=dark]{--ts-ink:#8de1d7}
    .ts-head{display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:space-between}
    .ts-identity{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
    .ts-identity>div:last-child{min-width:0}
    .ts-tile{width:42px;height:42px;border-radius:10px;display:grid;place-items:center;background:rgba(41,158,148,.13);color:var(--ts-ink);flex-shrink:0;border:1px solid rgba(41,158,148,.24)}
    .ts-head h3{font-size:16px;line-height:1.4;margin:0;font-weight:700;color:var(--fg)}
    .ts-head p{font-size:12px;margin:1px 0 0;color:var(--fg);opacity:.8}
    .ts-chip{display:inline-flex;align-items:center;gap:5px;color:var(--ts-ink);border:1px solid rgba(41,158,148,.32);background:rgba(41,158,148,.09);border-radius:6px;padding:4px 8px;font-size:11px;font-weight:650;white-space:nowrap;max-width:100%}
    .ts-chip svg{width:13px;height:13px;flex:none}
    .ts-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;min-width:0}
    .ts-card{display:grid;align-content:start;gap:4px;min-width:0;margin:0;padding:11px 12px;border:1px solid var(--line);border-radius:9px;background:var(--surface)}
    .ts-label{display:flex;align-items:center;gap:6px;color:var(--fg);font-size:12px;font-weight:650;min-width:0;margin:0}
    .ts-label svg{width:17px;height:17px;flex-shrink:0;color:var(--ts-ink)}
    .ts-value{font-variant-numeric:tabular-nums;font-weight:750;font-size:clamp(19px,5vw,24px);line-height:1.3;color:var(--fg);margin:0}
    .ts-meta{margin:0;color:var(--fg);opacity:.77;font-size:11px}
    .ts-note{display:flex;align-items:flex-start;gap:8px;border-radius:7px;padding:9px 10px;margin:0;background:rgba(41,158,148,.09);border-inline-start:2px solid var(--accent);font-size:12px;line-height:1.55;color:var(--fg)}
    .ts-note svg{width:16px;height:16px;color:var(--ts-ink);flex-shrink:0;margin-block-start:1px}
    @media(max-width:410px){.ts-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ts-card:first-child{grid-column:1/-1}}
    @media(max-width:220px){.ts-grid{grid-template-columns:minmax(0,1fr)}.ts-card:first-child{grid-column:auto}.ts-head{align-items:flex-start}}
  `;
  const screen=elem('section','ts-overview');
  screen.dataset.theme=getComputedStyle(document.documentElement).colorScheme==='dark'?'dark':'light';
  const head=elem('div','ts-head'),identity=elem('div','ts-identity'),tile=elem('span','ts-tile'),titles=elem('div');
  tile.append(icon('chart'));
  titles.append(elem('h3',null,ar?'ملخص القالب':'Theme overview'),elem('p',null,ar?'تحليل XML للقالب المحلي النشط':'Active local XML inspection'));
  identity.append(tile,titles);
  const chip=elem('span','ts-chip');chip.append(icon('lock'),document.createTextNode(ar?'للقراءة فقط':'Read-only'));
  head.append(identity,chip);
  const grid=elem('div','ts-grid');
  for(const [glyph,label,value,detail] of [
    ['file',ar?'حجم XML':'XML size',metrics.bytes,ar?'بايت (UTF-8)':'bytes (UTF-8)'],
    ['section',ar?'الأقسام':'Sections',metrics.sections,'b:section'],
    ['widget',ar?'الأدوات':'Widgets',metrics.widgets,'b:widget']
  ]){
    const card=elem('dl','ts-card'),dt=elem('dt','ts-label'),dd=elem('dd','ts-value',number.format(value)),meta=elem('dd','ts-meta',detail);
    dt.append(icon(glyph),document.createTextNode(label));dd.dataset.value=String(value);
    card.append(dt,dd,meta);grid.append(card);
  }
  const note=elem('p','ts-note');
  const message=metrics.estimated
    ? (ar?'لقطة من مصدر القالب عند الفتح. عدّ وسوم Blogger تقديري لأن XML غير صارم. أغلق الإضافة وأعد تشغيلها للتحديث.':'Snapshot at launch. Blogger tag counts are estimated because the XML is not strict. Reopen the plugin to refresh.')
    : (ar?'لقطة من مصدر القالب عند الفتح تشمل كل الأقسام والأدوات المعرّفة، وليس العناصر الظاهرة فقط. أغلق الإضافة وأعد تشغيلها للتحديث.':'Snapshot at launch, including all defined sections and widgets (not just rendered ones). Reopen the plugin to refresh.');
  note.append(icon('info'),document.createTextNode(message));
  screen.append(head,grid,note);root.replaceChildren(styles,screen);
}
