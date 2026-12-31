import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {createTemplateRenderer,renderTemplate} from '../packages/blogger-runtime/src/index.js';
import {createPageScope} from '../packages/mock-data/src/index.js';
import {scanTemplate} from '../packages/dev-server/src/template-scan.js';
import {analyzeTemplateCoverage} from '../packages/dev-server/src/template-coverage.js';
const db={ blog:{title:'Local'}, posts:[{url:'/posts/a',title:'Test',published:'2026-12-01',labels:['دروس']}],
  pages:[{url:'/p/about.html',title:'About'}] };
const run=(xml,data=db)=>analyzeTemplateCoverage(xml,data,scanTemplate(xml));
test('a failure confined to mobile articles is not counted as passing because home renders',()=>{
  const value=run('<html><body><p>Body</p><b:if cond="data:view.isPost and data:blog.isMobile"><b:include name="missingArticlePart"/></b:if></body></html>');
  assert.equal(value.status,'has-gaps');
  assert.deepEqual(value.counts,{rendered:13,partial:1,empty:0,failed:0,'not-tested':0});
  const broken=value.rows.find(row=>row.status==='partial');
  assert.equal(broken.mode,'mobile');
  assert.equal(broken.view,'post');
  assert.match(broken.diagnostics[0].message,/missingArticlePart/);
  assert.equal(broken.diagnostics[0].location.element,'b:include');
});
test('missing samples and budget limits are reported as untested, not passing',()=>{
  const xml='<html><body><p>Body</p></body></html>';
  assert.equal(run(xml,{}).counts['not-tested'],8);
  const large=run(xml+' '.repeat(2*1024*1024));
  assert.equal(large.status,'incomplete');
  assert.equal(large.counts['not-tested'],14);
  assert.equal(large.rows[0].reason,'large-template');
});
test('Dynamic Views requires a hosted renderer even if its local wrapper produces HTML',()=>{
  const xml='<html b:version="2" b:dynamicViews="true"><body>Shell</body></html>';
  assert.equal(run(xml).status,'hosted-required');
  assert.equal(scanTemplate(xml).hosted[0].name,'b:dynamicViews');
  assert.equal(run('<html><body>Blog</body></html>').status,'tested-paths-rendered');
});
test('changing files while a compatibility request runs cannot enable import for the new file',async()=>{
  const html=await readFile(new URL('../apps/dashboard/index.html',import.meta.url),'utf8');
  const start=html.indexOf("byId('xml-file').addEventListener");
  const end=html.indexOf("byId('import-xml').addEventListener",start);
  assert.ok(start>=0&&end>start);
  const controls={};
  let finish;
  runInNewContext('let selectedXml=null,partialOnly=false,xmlRevision=0;'+html.slice(start,end),{
    byId:id=>controls[id]??=( {disabled:true,addEventListener(event,handler){this[event]=handler;}} ),
    setReport(){},setImportState(){},window:{},api:()=>new Promise(resolve=>{finish=resolve;}),
  });
  const select=text=>controls['xml-file'].change({target:{files:[{size:text.length,text:async()=>text}]}});
  await select('first');
  const old=controls['analyze-xml'].click();
  await select('second');
  finish({preview:{ok:true},report:{unsupported:[],hosted:[]}});
  await old;
  assert.equal(controls['import-xml'].disabled,true);
});

test('family is a hint, not a statement of full support, and runtime issues keep route and category',()=>{
 const xml='<html b:layoutsVersion="3" b:defaultwidgetversion="2" b:templateUrl="fancy.xml"><body><p>Test</p><b:include cond="data:view.isPost" name="notInstalled"/><b:template-script/></body></html>';
 const output=scanTemplate(xml), support=run(xml);
 assert.equal(output.identity.familyHint,'Soho');
 assert.equal(output.identity.layoutVersion,'3');
 assert.equal(support.status,'has-gaps');
 assert.equal(support.rows.find(row=>row.view==='post').path,'/posts/a');
 assert.equal(support.rows.find(row=>row.view==='post').diagnostics[0].category,'missing-includable');
 assert.equal(scanTemplate('<html b:layoutsVersion="3" b:templateUrl="my-blog.xml"/>').identity.familyHint,null);
});

test('javascript dependencies are inventoried without leaking URL parameters or counting script data blocks',()=>{
 const result=scanTemplate(`<html><body>
  <script src="//example.invalid/frontend.js?secret=test#frag"/>
  <b:tag name="script" expr:src="data:blog.script"/>
  <script type="application/ld+json">{"a":1}</script>
  <script>doNotExecuteDuringAudit();</script>
 </body></html>`);
 assert.deepEqual(result.scripts,{inlineCount:1,externalCount:1,dynamicCount:1,external:[{line:2,column:3,host:'example.invalid'}],dynamic:[{line:3,column:3}],inlineSyntax:{checked:1,skipped:0,errorCount:0,errors:[]}});
 assert.doesNotMatch(JSON.stringify(result),/secret|frontend\.js|doNotExecuteDuringAudit/);
});

test('limited inline syntax check parses scripts but never executes them',()=>{
 const good='<script>throw new Error("must not run");</script>';
 const mod='<script type="module">import "do-not-load";</script>';
 const bad='<script><![CDATA[if (enabled &amp;&amp; ready) {}]]></script>';
 const dynamic='<script><b:if cond="true">let x=1;</b:if></script>';
 const result=scanTemplate('<html><body>\n'+[good,mod,bad,dynamic].join('\n')+'</body></html>').scripts.inlineSyntax;
 assert.deepEqual([result.checked,result.skipped,result.errorCount],[2,2,1]);
 assert.equal(result.errors[0].line,4);
 assert.match(result.errors[0].message,/Unexpected/);
});

test('reused XML parsing preserves output and diagnostics across distinct routes and file changes',()=>{
 const source='<html b:layoutsVersion="3"><body><b:if cond="data:view.isPost"><p>Article</p><b:else/><p>Listing</p></b:if><b:if cond="data:blog.isMobile"><b:include name="mobileOnlyMissing"/></b:if></body></html>';
 const legacy='<html b:version="2"><body><b:section id="main"/><b:section-contents id="main"><b:widget id="Text1" type="Text"/></b:section-contents></body></html>';
 for(const xml of [source,legacy]){
  const reused=createTemplateRenderer(xml);
  for(const [route,mobile] of [['/posts/a',true],['/',false],['/posts/a',false],['/',true],['/posts/a',true]]){
   const first=[],second=[];
   const replay=reused(createPageScope(db,route,{mobile}),{lenient:true,diagnostics:first});
   const fresh=renderTemplate(xml,createPageScope(db,route,{mobile}),{lenient:true,diagnostics:second});
   assert.equal(replay,fresh);
   assert.deepEqual(first,second);
  }
 }
 assert.match(createTemplateRenderer('<html><body>New file</body></html>')(createPageScope(db,'/')),/New file/);
});

test('rendered dynamic inline syntax fails only the affected route and points to its XML tag',()=>{
  const xml=`<html><body><p>Test</p>
<b:if cond="data:view.isPost and data:blog.isMobile">
<b:tag name="script">let value = <b:eval expr="data:blog.noSuchValue"/>;</b:tag>
</b:if>
<script>throw new Error('not executed');</script>
</body></html>`;
  const report=run(xml);
  assert.deepEqual(report.counts,{rendered:13,partial:1,empty:0,failed:0,'not-tested':0});
  const affected=report.rows.find(item=>item.status==='partial');
  assert.deepEqual([affected.view,affected.mode],['post','mobile']);
  assert.deepEqual(affected.inlineSyntax,{checked:2,skipped:0,errorCount:1});
  assert.equal(affected.diagnostics[0].category,'inline-script-syntax');
  assert.equal(affected.diagnostics[0].location.line,3);
  assert.match(affected.diagnostics[0].message,/Unexpected/);
});

test('route syntax audit skips module and budget overflow, ignores data and inert scripts',()=>{
  const xml=`<html><body><p>Test</p>
    <script type="application/ld+json">not JavaScript</script>
    <script expr:type='"application/json"'>not JavaScript</script>
    <template><script>let = ;</script></template>
    <script type="module">import x from '/no-fetch.js'</script>
    <script>${' '.repeat(32*1024)}let tooLarge=;</script>
    <script>let value=1;</script>
    </body></html>`;
  const report=run(xml);
  assert.equal(report.status,'tested-paths-rendered');
  assert.deepEqual(report.rows[0].inlineSyntax,{checked:1,skipped:2,errorCount:0});
});

test('syntax audit never starts a browser or fetches module URLs and caps emitted scripts per route',()=>{
  const xml='<html><body>'+('<script>while(true){}</script>'.repeat(29))+'</body></html>';
  const report=run(xml);
  assert.deepEqual(report.rows[0].inlineSyntax,{checked:24,skipped:5,errorCount:0});
});

test('preview script policy accounts for each active branch without leaking URLs or changing HTML',()=>{
  const xml=`<html><body>
    <script src="https://code.jquery.com/jquery-3.7.0.min.js?secret=abcd"/>
    <script src="/feeds/posts/default?alt=json-in-script&amp;callback=example"/>
    <script src="https://www.gstatic.com/external_hosted/clipboardjs/fake.js"/>
    <b:if cond="data:view.isPost"><b:template-script/>
      <b:tag name="script" expr:src='"https://outside.invalid/asset.js?token=abcd"'/>
    </b:if>
    <template><script src="https://outside.invalid/inert.js"/></template>
    </body></html>`;
  const report=run(xml);
  assert.deepEqual(report.rows.find(row=>row.view==='home').scriptPolicy.counts,{'bundled':1,'local-feed':1,'requires-network':1});
  const post=report.rows.find(row=>row.view==='post').scriptPolicy;
  assert.deepEqual(post.counts,{'bundled':1,'local-feed':1,'requires-network':1,'blogger-hosted':1,'omitted':1});
  assert.equal(post.locations.find(row=>row.outcome==='omitted').location.line,6);
  assert.doesNotMatch(JSON.stringify(post),/outside|abcd|asset\.js|callback/);
  const scope=createPageScope(db,'/posts/a');
  assert.equal(renderTemplate(xml,scope,{onScriptPolicy(){}}),renderTemplate(xml,scope));
});
