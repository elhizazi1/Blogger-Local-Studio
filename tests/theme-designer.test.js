import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectTheme, changeTheme } from '../packages/dev-server/src/theme-designer.js';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
const xml = `<html><head><b:skin><![CDATA[/* <Group description="Colors"><Variable name="accent.color" type="color" description="Accent" default="#000000" value="#112233"/></Group> */ .x{color:$(accent.color)}]]></b:skin><b:template-skin><![CDATA[<Variable name="layout.fake" value="bad"/>]]></b:template-skin></head></html>`;
test('theme designer edits b:skin only and updates rendered CSS', () => {
 const initial=inspectTheme(xml);
 assert.equal(initial.variables.length,1);
 assert.equal(initial.variables[0].name,'accent.color');
 const next=changeTheme(xml,initial.revision,{'accent.color':'#aabbcc'});
 assert.match(renderTemplate(next.xml,{}),/color:#aabbcc/);
 assert.match(next.xml,/layout.fake/);
 assert.throws(()=>changeTheme(next.xml,initial.revision,{'accent.color':'#123456'}));
 assert.throws(()=>changeTheme(xml,initial.revision,{'layout.fake':'#123456'}));
});
test('staged color editor emits engine-compatible transparent and alpha colors', () => {
 for(const color of ['#abc','#abcd','#12345680','rgba(12, 34, 56, 0.5)','transparent','rebeccapurple']){
   const next=changeTheme(xml,inspectTheme(xml).revision,{'accent.color':color});
   assert.equal(inspectTheme(next.xml).variables[0].value,color);
   assert.ok(renderTemplate(next.xml,{}).includes('color:'+color));
 }
 assert.throws(()=>changeTheme(xml,inspectTheme(xml).revision,{'accent.color':'red; color:blue'}),/Invalid color/);
 assert.throws(()=>changeTheme(xml,inspectTheme(xml).revision,{'accent.color':'url(evil)'}),/Invalid color/);
});
test('undo saved theme variables preserves existing XML entities and safe authored color expressions',()=>{
 const source='<html><head><b:skin><![CDATA[/* <Variable name="accent" type="color" value="$(base.color)"/><Variable name="font" type="font" value="&apos;Noto Sans&apos; &amp; Arial"/> */]]></b:skin></head></html>';
 const start=inspectTheme(source),first=changeTheme(source,start.revision,{accent:'#123456',font:"'Roboto' & Sans"});
 const next=changeTheme(first.xml,first.revision,{accent:start.variables[0].value,font:start.variables[1].value});
 assert.equal(next.xml,source);assert.ok(!next.xml.includes('&amp;apos;'));
 const escapedMarkup=changeTheme(source,start.revision,{font:'&lt;/style&gt;'});assert.match(escapedMarkup.xml,/&amp;lt;\/style&amp;gt;/);
 for(const v of ['hsl(180 80% 50%)','rgb(12 34 56 / 40%)','var(--accent)'])assert.equal(inspectTheme(changeTheme(source,start.revision,{accent:v}).xml).variables[0].value,v);
 for(const v of ['#12345','red; color:blue','url(https://example.invalid/x)','var(--x); color: red'])assert.throws(()=>changeTheme(source,start.revision,{accent:v}),/Invalid color/);
});

test('authored grouping distinguishes repeated titles and respects hideEditor metadata',()=>{
 const source='<b:skin><![CDATA[/* <Group description="One"><Variable name="first" type="length" min="1px" max="3px" value="2px"/></Group><Group description="One"><Variable name="second" type="color" value="#123"/></Group><Group description="Internal" hideEditor="true"><Variable name="third" value="x"/></Group><Variable name="fourth" hideEditor="true" value="y"/> */]]></b:skin>';
 const report=inspectTheme(source),[a,b,c,d]=report.variables;
 assert.equal(a.group,b.group);assert.notEqual(a.groupKey,b.groupKey);
 assert.deepEqual([a.min,a.max,a.value],['1px','3px','2px']);
 assert.equal(c.editorHidden,true);assert.equal(d.editorHidden,true);assert.equal(a.editorHidden,false);
});

test('additional CSS uses a separate reversible block, preserves the original XML and rejects markup termination',()=>{
 const start=inspectTheme(xml);assert.equal(start.additionalCssAvailable,true);assert.equal(start.additionalCss,'');
 const custom='body { outline: 1px solid red; }\n@media(max-width: 500px){body{padding:4px}}';
 const next=changeTheme(xml,start.revision,{},custom);assert.equal(inspectTheme(next.xml).additionalCss,custom);assert.match(renderTemplate(next.xml,{}),/outline: 1px solid red/);
 const reverted=changeTheme(next.xml,next.revision,{},'');assert.equal(reverted.xml,xml);
 assert.throws(()=>changeTheme(xml,start.revision,{},'</style><script>bad()</script>'),/Invalid additional CSS/);
});

test('group parser handles quoted delimiters, self-closing groups and nested authored metadata',()=>{
 const source=`<b:skin><![CDATA[/* <Group description="Empty"/><Group description="Main > Header"><Variable name="main" type="color" description="A > B" value="#123"/><Group description="Nested"><Variable name="nested" default="a > b" value="c"/></Group><Variable name="end" value="d"/></Group><Variable name="free" value="e"/> */]]></b:skin>`;
 const {variables}=inspectTheme(source);
 assert.deepEqual(variables.map(v=>v.group),['Main > Header','Nested','Main > Header','General']);
 assert.equal(variables[0].description,'A > B');
 assert.equal(variables[1].default,'a > b');
});
