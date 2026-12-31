import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate} from '../packages/expression-engine/src/index.js';
import {renderTemplate} from '../packages/blogger-runtime/src/index.js';
import {createPageScope} from '../packages/mock-data/src/index.js';

test('documented inclusive Blogger ranges run in both directions with zero-based loop indexes', () => {
  assert.deepEqual(evaluate('1 to 3',{}),[1,2,3]);
  assert.deepEqual(evaluate('-3 to -6',{}),[-3,-4,-5,-6]);
  assert.deepEqual(evaluate('(data:min + 1) to data:max',{min:0,max:2}),[1,2]);
  assert.equal(renderTemplate('<b:loop var="n" index="i" values="9 to 7"><em><data:i/>:<data:n/></em></b:loop>',{}),'<em>0:9</em><em>1:8</em><em>2:7</em>');
  assert.throws(()=>evaluate('1 to 1000000000',{}), /exceeds 4096/);
  assert.throws(()=>evaluate('1.5 to 3',{}), /must be integers/);
});

test('widget pageType and mobile attributes change HTML and data:widgets coherently', () => {
  const widget=(id,attributes='')=>`<b:widget type="HTML" id="${id}" ${attributes}><b:includable id="main"><span>${id}</span></b:includable></b:widget>`;
  const xml='<html b:layoutsVersion="3" b:responsive="true"><body><b:section id="side">'+
    widget('Home','pageType="main"')+widget('Article','pageType="item"')+widget('Archive','pageType="archive"')+
    widget('Mobile','mobile="only"')+widget('Desktop','mobile="no"')+widget('Both','mobile="yes"')+
    '</b:section><output><b:loop var="entry" values="data:widgets"><data:entry.id/>;</b:loop></output></body></html>';
  const database = {posts:[{url:'/posts/x',title:'Test',published:'2026-12-01'}]};
  for (const [path,mobile,expected] of [['/',true,['Home','Mobile','Both']], ['/posts/x',false,['Article','Desktop','Both']], ['/2026/12',true,['Archive','Mobile','Both']]]) {
    const result = renderTemplate(xml, createPageScope(database,path,{mobile}));
    assert.deepEqual([...result.matchAll(/<div id="([^"]+)" class="widget /g)].map(m=>m[1]),expected);
    assert.match(result,new RegExp('<output>'+expected.join(';')+';</output>'));
  }
  const legacy=xml.replace('3" b:responsive="true','2" b:responsive="false');
  assert.match(renderTemplate(legacy,createPageScope(database,'/',{mobile:true})),/<output>Mobile;Both;<\/output>/);
});

test('legacy Blogger skin variables resolve alongside modern syntax without altering CSS literals', () => {
  const template=`<b:skin><![CDATA[<Variable name="accent_color" type="color" default="#125532"/><Variable name="accent2" default="$accent_color"/>
  .x {color:$accent_color; border-color:$(accent2); content:"$accent_color"; background-image:url(/$accent_color.svg)}
  /* $accent_color */
  ]]></b:skin>`;
  const html=renderTemplate(template,{});
  assert.match(html,/color:#125532; border-color:#125532/);
  assert.match(html,/content:"\$accent_color"/);
  assert.match(html,/url\(\/\$accent_color\.svg\)/);
  assert.match(html,/\/\* \$accent_color \*\//);
});

test('a custom main-includable variable receives its widget data, not an undefined global',()=>{
  const xml = `<b:section id="main"><b:widget id="Header1" type="Header"><b:includable id="main" var="thiswidget"><h1><data:thiswidget.title/></h1><b:include data="thiswidget" name="description"/></b:includable><b:includable id="description" var="details"><p><data:details.description/></p></b:includable></b:widget></b:section>`;
  const html=renderTemplate(xml,{blog:{title:'Original theme',description:'Custom widget scope'}});
  assert.match(html,/<h1>Original theme<\/h1><p>Custom widget scope<\/p>/);
});
