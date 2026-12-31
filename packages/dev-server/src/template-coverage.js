import { Script } from 'node:vm';
import { createPageScope } from '../../mock-data/src/index.js';
import { createTemplateRenderer } from '../../blogger-runtime/src/index.js';

const localPath = value => typeof value==='string' && /^\/(?!\/)[^?#\\\x00-\x20]*$/.test(value) ? value : value==='/' ? '/' : null;
export function describeTemplateIssue(error) {
  const message=String(error.message??error).slice(0,300);
  const expression=typeof error.expression==='string'?error.expression.slice(0,250):undefined;
  const category=error.name==='XmlSyntaxError'?'xml-syntax':
    /Missing (?:b:includable|inherited Blogger includable)/i.test(message)?'missing-includable':
    /unsupported (?:Blogger |template )?(?:tag|element)/i.test(message)?'unsupported-tag':
    expression!==undefined?'expression':
    /recursion limit/i.test(message)?'include-recursion':'render-error';
  const location=error.templateLocation||error.location||(Number.isInteger(error.line)?{line:error.line,column:error.column}:undefined);
  return {category,message,...(location?{location}:{}),...(expression!==undefined?{expression}:{})};
}

export function analyzeTemplateCoverage(xml, database, report, render) {
  const posts=Array.isArray(database.posts)?database.posts:[];
  const pages=Array.isArray(database.pages)?database.pages:[];
  const sample=posts.find(post=>localPath(post?.url));
  const page=pages.find(entry=>localPath(entry?.url));
  const labels=posts.flatMap(post=>Array.isArray(post?.labels)?post.labels:[]);
  const label=labels.map(entry=>typeof entry==='string'?entry:entry?.name).find(value=>typeof value==='string'&&value.trim());
  const archive=posts.map(post=>/^(\d{4})-(0[1-9]|1[0-2])-\d{2}/.exec(String(post?.published||''))).find(Boolean);
  let missing='/__bls-template-audit-missing';
  const urls=new Set([...posts,...pages].map(entry=>entry?.url));
  while(urls.has(missing)) missing+='-x';
  const scenarios=[
    ['home','/'],['post',localPath(sample?.url)],['page',localPath(page?.url)],
    ['search','/search',typeof sample?.title==='string'?sample.title.trim().split(/\s+/)[0]:undefined],
    ['label',label?'/search/label/'+encodeURIComponent(label.toWellFormed()):null],
    ['archive',archive?'/'+archive[1]+'/'+archive[2]:null],['not-found',missing],
  ];
  const rows=[];
  // Bounded parse-only check of the classic code the renderer generates for each route.
  // Caching identical bodies avoids recompiling shared code on every route.
  const syntaxCache=new Map();
  const classicJs=type=>typeof type!=='string'||!type.trim()||
    /^(?:application\/(?:x-)?(?:java|ecma)script|text\/(?:x-)?(?:java|ecma)script|text\/(?:javascript1\.[0-5]|jscript|livescript))(?:\s*;.*)?$/i.test(type.trim());

  const skipMassRender=Buffer.byteLength(xml)>2*1024*1024;
  if(!skipMassRender) render??=createTemplateRenderer(xml);
  for(const [view,path,query] of scenarios)for(const mobile of [false,true]){
    const base={view,mode:mobile?'mobile':'desktop',path};
    if(skipMassRender||!path){rows.push({...base,status:'not-tested',reason:skipMassRender?'large-template':'missing-local-data'});continue;}
    try {
      const diagnostics=[];
      const scope=createPageScope(database,path,{mobile,query});
      const inlineSyntax={checked:0,skipped:0,errorCount:0};
      const syntaxIssues=[];
      let budget=128*1024;
      const onInlineScript=(code,type,locate)=>{
        if(!code.trim())return;
        const module=type?.trim().toLowerCase()==='module';
        if(!module&&!classicJs(type))return; // JSON and other data blocks are not executable.
        if(module||code.length>32*1024||code.length>budget||inlineSyntax.checked>=24){
          inlineSyntax.skipped++;return;
        }
        budget-=code.length;
        inlineSyntax.checked++;
        let message=syntaxCache.get(code);
        if(message===undefined){
          message=null;
          try{new Script(code,{filename:'studio-inline.js'});}
          catch(error){message=String(error.message).slice(0,150);}
          // At most 14 routes times 24 emissions; do not hold all generated JS in memory.
          if(syntaxCache.size<32)syntaxCache.set(code,message);
        }
        if(message){
          inlineSyntax.errorCount++;
          if(syntaxIssues.length<3)syntaxIssues.push({category:'inline-script-syntax',message,location:locate()});
        }
      };
      const scriptPolicy={counts:{},locations:[]};
      const onScriptPolicy=(outcome,locate)=>{
        const count=scriptPolicy.counts[outcome]=(scriptPolicy.counts[outcome]||0)+1;
        if(count<=2)scriptPolicy.locations.push({outcome,location:locate()});
      };
      const html=render(scope,{lenient:true,diagnostics,onInlineScript,onScriptPolicy});
      const diagnosticCount=diagnostics.length+inlineSyntax.errorCount;
      const issues=[...syntaxIssues,...diagnostics.slice(0,3).map(describeTemplateIssue)];
      rows.push({...base,status:html.trim()?(diagnosticCount?'partial':'rendered'):'empty',
        diagnosticCount, inlineSyntax, ...(scriptPolicy.locations.length?{scriptPolicy}:{}),
        ...(issues.length?{diagnostics:issues.slice(0,3)}:{})});
    }catch(error){rows.push({...base,status:'failed',error:String(error.message).slice(0,300),issue:describeTemplateIssue(error)});}
  }
  const counts=Object.fromEntries(['rendered','partial','empty','failed','not-tested'].map(key=>[key,rows.filter(row=>row.status===key).length]));
  const status=counts.failed||counts.empty||counts.partial||report.unsupported.length?'has-gaps':
    counts['not-tested']?'incomplete':report.hosted.length?'hosted-required':'tested-paths-rendered';
  return {scope:'local-render-only',status,counts,rows};
}
