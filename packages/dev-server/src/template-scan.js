import { Script } from 'node:vm';
import { legacyMacroTags } from '../../blogger-runtime/src/legacy-macros.js';
import { parseXml } from '../../xml-parser/src/index.js';

// A tag can have a handler without all of Blogger's data or shipped functions.
const local = new Set(['b:if','b:elseif','b:else','b:loop','b:with','b:eval','b:switch','b:case','b:default','b:attr','b:class','b:skin','b:comment','b:tag']);
const contextual = new Set(['b:include','b:includable','b:section','b:widget','b:template-skin','b:defaultmarkups','b:defaultmarkup','b:widget-settings','b:widget-setting','b:message','b:param','b:variable',...legacyMacroTags]);
const hosted = new Set(['b:template-script']);

export function scanTemplate(xml) {
  const tree=parseXml(xml), tags=new Map(), lines=[0];
  let totalElements=0;
  const scripts={inlineCount:0,externalCount:0,dynamicCount:0,external:[],dynamic:[],
    inlineSyntax:{checked:0,skipped:0,errorCount:0,errors:[]}};
  const executableType=type=>!type||/^(?:module|(?:application|text)\/(?:java|ecma)script(?:\s*;.*)?)$/i.test(type.trim());
  for(let i=0;i<xml.length;i++) if(xml.charCodeAt(i)===10) lines.push(i+1);
  const locate=(offset)=>{
    let lo=0, hi=lines.length;
    while(lo+1<hi) {const mid=(lo+hi)>>>1;if(lines[mid]<=offset) lo=mid;else hi=mid;}
    return {line:lo+1,column:offset-lines[lo]+1};
  };
  const walk=node=>{
    if(node.type==='element') {
      totalElements++;
      const {name}=node;
      const attrs=node.attributes;
      if((name.toLowerCase()==='script'||name==='b:tag'&&attrs.name?.toLowerCase()==='script')&&executableType(attrs.type)){
        if(attrs['expr:src']){
          scripts.dynamicCount++;
          if(scripts.dynamic.length<8)scripts.dynamic.push(locate(node.start));
        }else if(typeof attrs.src==='string'&&/^(?:https?:)?\/\//i.test(attrs.src.trim())){
          scripts.externalCount++;
          if(scripts.external.length<8){
            let host;
            try{host=new URL(attrs.src.trim(),'https://preview.invalid').hostname;}catch{}
            scripts.external.push({...locate(node.start),...(host?{host}:{})});
          }
        }else if(!attrs.src&&node.children.some(child=>child.type==='element'||child.value?.trim())){
          scripts.inlineCount++;
          const syntax=scripts.inlineSyntax;
          // Parse only a small, bounded number of classic static script bodies. Never run them.
          // Module imports and bodies containing Blogger directives need rendered context.
          const staticBody=attrs.type?.trim().toLowerCase()!=='module'&&node.children.every(child=>child.type==='text');
          const byteSpan=(node.end??node.start)-node.start;
          if(!staticBody||byteSpan>32*1024||syntax.checked>=12){syntax.skipped++;}
          else{
            syntax.checked++;
            try { new Script(node.children.map(child=>child.value).join(''),{filename:'template-inline.js'}); }
            catch(error){
              syntax.errorCount++;
              if(syntax.errors.length<5)syntax.errors.push({...locate(node.start),message:String(error.message).slice(0,150)});
            }
          }
        }
      }
      // These old themes build their UI in a hosted application rather than in widget HTML.
      if(name.toLowerCase()==='html' && /^(?:true|1)$/i.test(node.attributes['b:dynamicViews']||'')){
        tags.set('b:dynamicViews',{name:'b:dynamicViews',count:1,status:'hosted',supported:false,locations:[locate(node.start)]});
      }
      if(name.startsWith('b:')||name.startsWith('macro:')) {
        if(!tags.has(name)) {
          const status=hosted.has(name)?'hosted':contextual.has(name)?'contextual':local.has(name)?'implemented':'unsupported';
          tags.set(name,{name,count:0,status,supported:status==='implemented'||status==='contextual',locations:[]});
        }
        const entry=tags.get(name);
        entry.count++;
        if (!entry.supported && entry.locations.length<5) entry.locations.push(locate(node.start));
      }
    }
    for(const child of node.children || []) walk(child);
  };
  walk(tree);
  const roots=tree.children.filter(node=>node.type==='element');
  const strayText=tree.children.some(node=>node.type==='text'&&node.value.trim());
  const root=roots.length===1&&!strayText&&roots[0].name.toLowerCase()==='html'?roots[0]:null;
  const attrs=root?.attributes||{};
  const templateUrl=String(attrs['b:templateUrl']||'').slice(0,100);
  const familyHint=new Map([['indie.xml','Contempo'],['fancy.xml','Soho'],['vegeclub.xml','Emporio'],['rockpool.xml','Notable'],['strm.xml','Essential']]).get(templateUrl)??null;
  const identity={completeDocument:Boolean(root),familyHint,templateUrl,
    layoutVersion:attrs['b:layoutsVersion']||attrs['b:version']||null,
    widgetVersion:attrs['b:defaultwidgetversion']||null};
  const blogger=[...tags.values()];
  return {validXml:true,analysisScope:'static',totalElements,identity,scripts,blogger,
    unsupported:blogger.filter(t=>t.status==='unsupported'),
    hosted:blogger.filter(t=>t.status==='hosted'),
    warnings:['فحص بنية القالب يشمل الفروع غير المعروضة. نجاح المعاينة الأولية لا يعني دعم كل الوسوم أو وظائف Blogger المستضافة.']};
}
