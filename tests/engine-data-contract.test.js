import test from 'node:test';
import assert from 'node:assert/strict';
import {createPageScope} from '../packages/mock-data/src/index.js';
import {renderTemplate} from '../packages/blogger-runtime/src/index.js';

const origin='http://127.0.0.1:4173';
const db={
  blog:{title:'Contract Blog',url:'https://example.invalid'},
  posts:[
    {id:'7',title:'First',url:'/2026/12/first.html',published:'2026-12-08',labels:['Updates']},
    {id:'8',title:'Second',url:'/2026/12/second.html',published:'2026-12-08',labels:['Updates']},
  ],
  pages:[{id:'9',title:'About',url:'/p/about.html'}],
  comments:[{id:'1',postId:7,author:'A',body:'A comment'}],
};
const newScope=(path,options={})=>createPageScope(db,path,{origin,...options});

// Render straight from the engine: no dashboard, HTTP post-processing, fallback JS or theme-name check.
test('Blogger current URL is distinct from the homepage URL on every kind of page',()=>{
 const xml='<a id="current" expr:href="data:blog.url"/><a id="home" expr:href="data:blog.homepageUrl"/><i><data:blog.pageType/></i>';
 for(const [path,type,suffix] of [
  ['/','index','/'], ['/2026/12/first.html','item','/2026/12/first.html'],
  ['/2026/12','archive','/2026/12'], ['/p/about.html','static_page','/p/about.html'],
  ['/search/label/Updates','index','/search/label/Updates'], ['/search','index','/search?q=First']
 ]){
  const html=renderTemplate(xml,newScope(path,{query:path==='/search'?'First':''}));
  assert.match(html,new RegExp('<i>'+type+'</i>'));
  assert.ok(html.includes('id="current" href="'+origin+suffix+'"'),html);
  assert.ok(html.includes('id="home" href="'+origin+'/"'));
 }
});

test('documented indexed loops and includes render real counts; only item pages expose comment bodies',()=>{
 const xml=`<b:section id="main"><b:widget id="Blog1" type="Blog">
 <b:includable id="main"><b:loop var="p" index="i" values="data:posts">
   <b:include name="entry" data="p" cond="data:i &lt; 2"/>
 </b:loop></b:includable>
 <b:includable id="entry" var="entry"><article><h2><data:entry.title/></h2><data:entry.numComments/>|<data:entry.numberOfComments/><b:loop var="c" values="data:entry.comments"><p><data:c.author/>:<data:c.body/></p></b:loop></article></b:includable>
 </b:widget></b:section>`;
 const home=renderTemplate(xml,newScope('/'));
 assert.match(home,/<div id="main" class="section">/);
 assert.match(home,/<div id="Blog1" class="widget Blog">/);
 assert.match(home,/<article><h2>First<\/h2>1\|1<\/article>/);
 assert.match(home,/<article><h2>Second<\/h2>0\|0<\/article>/);
 assert.doesNotMatch(home,/A comment|bls-control-open/);
 const post=renderTemplate(xml,newScope('/2026/12/first.html'));
 assert.match(post,/<article><h2>First<\/h2>1\|1<p>A:A comment<\/p><\/article>/);
 assert.doesNotMatch(post,/Second/);
});

test('current label is equal to the same Blogger label URL without rewriting the theme',()=>{
 const xml=`<b:section id="labels"><b:widget id="Label1" type="Label"><b:includable id="main">
 <b:loop var="label" values="data:labels"><b:if cond="data:blog.url == data:label.url"><strong><data:label.name/></strong></b:if></b:loop>
 </b:includable></b:widget></b:section>`;
 assert.match(renderTemplate(xml,newScope('/search/label/Updates')),/<strong>Updates<\/strong>/);
 assert.doesNotMatch(renderTemplate(xml,newScope('/')),/<strong>/);
});

test('preview-origin URLs retain their host and omit Studio-only query flags',()=>{
 const params=new URLSearchParams('studioFrame=1&bar=0&m=1&q=First');
 assert.equal(newScope('/search',{query:'First',params}).blog.url,origin+'/search?q=First');
 const actual=new URL(newScope('//example.invalid/path').blog.url);
 assert.equal(actual.origin,origin);
 assert.equal(actual.pathname,'//example.invalid/path');
});

test('documented PageList chooses its mobile layout from data:mobile',()=>{
 const xml=`<b:section id="menu"><b:widget type="PageList" id="PageList1">
  <b:includable id="main"><b:if cond="data:mobile"><select><b:loop var="p" values="data:links"><option expr:value="data:p.href"><data:p.title/></option></b:loop></select><b:else/><nav>Desktop</nav></b:if></b:includable>
 </b:widget></b:section>`;
 assert.match(renderTemplate(xml,newScope('/p/about.html',{mobile:true})),/<select><option value="\/p\/about.html">About<\/option><\/select>/);
 assert.match(renderTemplate(xml,newScope('/p/about.html',{mobile:false})),/<nav>Desktop<\/nav>/);
});

test('the documented quickedit include is inert in public local previews',()=>{
 const xml='<b:section id="menu"><b:widget id="PageList1" type="PageList"><b:includable id="main">Public<b:include name="quickedit"/></b:includable></b:widget></b:section>';
 assert.match(renderTemplate(xml,newScope('/')),/>Public<\/div>/);
});
