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
