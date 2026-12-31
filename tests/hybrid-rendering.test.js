import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
import {createPageScope} from '../packages/mock-data/src/index.js';

test('attribute instructions in active switches, loops and included fragments target the nearest real element', () => {
  const xml = `<b:includable id="props" var="p"><b:attr expr:name="data:p.key" expr:value="data:p.val"/><b:class name="included"/></b:includable>
<button class="before"><b:switch var="data:mode"><b:case value="valid"/><b:loop values="data:attrs" var="a"><b:include name="props" data="data:a"/></b:loop>
<b:default/><b:attr name="onclick" value="unsafe"/></b:switch>
<b:tag name="span" cond="false"><b:class name="unwrapped"/></b:tag>
<i><b:if cond="true"><b:attr name="data-inner" value="yes"/></b:if></i></button>`;
  const html=renderTemplate(xml,{mode:'valid',attrs:[{key:'data-toggle',val:'open'},{key:'aria-expanded',val:'false'}]});
  assert.match(html,/<button class="before included included unwrapped" data-toggle="open" aria-expanded="false">/);
  assert.match(html,/<i data-inner="yes"><\/i>/);
  assert.doesNotMatch(html,/onclick|<span/);
  assert.throws(()=>renderTemplate(xml,{mode:'valid',attrs:[{key:'onpointerdown',val:'fail'}]}),/Invalid b:attr/);
});
test('Blogger widget base supplies a working PageList and current page even with no theme-specific markup', () => {
  const database={blog:{title:'Blog'},pages:[{title:'About',url:'/p/about.html'}]};
  const xml='<b:section id="nav"><b:widget id="PageList1" type="PageList"/></b:section>';
  assert.match(renderTemplate(xml, createPageScope(database,'/p/about')),/<a href="\/p\/about.html" aria-current="page">About<\/a>/);
});
test('archive widget styles render year and month lists, hide optional post links, and target working archive routes', () => {
  const database={posts:[{url:'/p/one-post',title:'One',published:'2026-02-12'},{url:'/p/two-post',title:'Two',published:'2026-01-01'},{url:'/p/three-post',title:'Three',published:'2025-12-31'}]};
  const template=(style,showPosts)=>
    `<b:section id="side"><b:widget type="BlogArchive" id="BlogArchive1"><b:widget-settings><b:widget-setting name="style">${style}</b:widget-setting><b:widget-setting name="showPosts">${showPosts}</b:widget-setting></b:widget-settings></b:widget></b:section>`;
  const scope=createPageScope(database);
  const tree=renderTemplate(template('HIERARCHY','true'),scope);
  assert.match(tree,/<details>[\s\S]*href="\/2026"[\s\S]*href="\/2026\/02"[\s\S]*href="\/p\/one-post"/);
  assert.doesNotMatch(renderTemplate(template('HIERARCHY','false'),scope),/href="\/p\/one-post"/);
  assert.match(renderTemplate(template('MENU','true'),scope),/<select[\s\S]*<option value="\/2026\/02">/);
  assert.match(renderTemplate(template('FLAT','true'),scope),/<ul class="flat">[\s\S]*href="\/2026\/02"/);
  assert.deepEqual(createPageScope(database,'/2026').posts.map(p=>p.title),['One','Two']);
  assert.deepEqual(createPageScope(database,'/2026/02/12').posts.map(p=>p.title),['One']);
  assert.equal(createPageScope(database,'/2026/13').view.isError,true);
});

test('authored literal event attributes work while data-controlled event names remain blocked', () => {
  assert.match(renderTemplate('<button><b:attr name="onclick" value="toggleTheme()"/>Switch</button>', {}), /onclick="toggleTheme\(\)"/);
  assert.throws(()=>renderTemplate('<button><b:attr expr:name="data:name" value="toggleTheme()"/></button>', {name:'onclick'}),/Invalid b:attr/);
});

test('legacy escaped numeric HTML widget configuration is executable, but arbitrary widget code is not', () => {
  const xml = value => '<b:section id="s"><b:widget id="HTML1" type="HTML"><b:widget-settings><b:widget-setting name="content">'+value+'</b:widget-setting></b:widget-settings><b:includable id="main">&lt;script type=&#39;text/javascript&#39;&gt; //&lt;![CDATA[\nvar pageCount = <data:content/>; //]]&gt;\n&lt;/script&gt;</b:includable></b:widget></b:section>';
  assert.match(renderTemplate(xml('6'),{}), /<script>var pageCount = 6;<\/script>/);
  assert.doesNotMatch(renderTemplate(xml('alert(1)'),{}), /<script>var pageCount/);
});
