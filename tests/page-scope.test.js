import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageScope } from '../packages/mock-data/src/index.js';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
const data = {blog:{title:'Demo'},posts:[{title:'One',url:'/posts/one',labels:['Tech'],published:'2026-11-01'},{title:'Two',url:'/posts/two',labels:['Life'],published:'2026-10-01'}],widgets:{Blog1:{title:'Posts Widget'}}};
test('homepage context',()=>{const s=createPageScope(data,'/');assert.equal(s.view.isHomepage,true);assert.equal(s.posts.length,2);});
test('post context',()=>{const s=createPageScope(data,'/posts/one');assert.equal(s.view.isPost,true);assert.equal(s.post.title,'One');assert.equal(s.posts.length,1);});
test('label filtering',()=>{const s=createPageScope(data,'/search/label/Tech');assert.equal(s.view.isLabelSearch,true);assert.equal(s.posts.length,1);});
test('archive filtering',()=>{const s=createPageScope(data,'/2026/11');assert.equal(s.view.isArchive,true);assert.equal(s.posts.length,1);});
test('unknown path becomes error view',()=>assert.equal(createPageScope(data,'/unknown').view.isError,true));
test('widget data scoped by id',()=>{const xml='<html><b:widget id="Blog1" type="Blog"><b:includable id="main"><data:widget.title/></b:includable></b:widget><b:widget id="Blog2" type="Blog"><b:includable id="main"><data:widget.title/></b:includable></b:widget></html>';assert.equal(renderTemplate(xml,createPageScope(data)), '<html>Posts Widget</html>');});

test('Blogger search filters posts by query without changing the ordinary catalog', () => {
  const db = {blog:{title:'Local'},posts:[
    {id:'1',title:'Café Guide',labels:['Travel'],url:'/posts/cafe',body:'<p>Morocco</p>'},
    {id:'2',title:'Rail Guide',labels:['Travel'],url:'/posts/rail'},
    {id:'3',title:'Café Other',labels:['Food'],url:'/posts/food',body:'<p>Morocco</p>'}
  ]};
  const search=createPageScope(db,'/search',{query:'CAFE\u0301 morocco'});
  assert.equal(search.view.isSearch,true);
  assert.deepEqual(search.posts.map(p=>p.id),['1','3']);
  assert.equal(search.blog.searchQuery,search.view.search.query);
  assert.deepEqual(createPageScope(db,'/search/label/Travel',{query:'Morocco'}).posts.map(p=>p.id),['1']);
  assert.equal(createPageScope(db,'/search',{query:'missing'}).posts.length,0);
  assert.equal(createPageScope(db,'/',{query:'missing'}).posts.length,3);
});

test('a known Blogger static page enters the Blog widget under its canonical URL and .html alias', () => {
  const db = {...data, pages: [{url:'/p/about',title:'Local about',body:'<p>Static page body</p>'}, {url:'/p/privacy.html',title:'Privacy',body:'<p>Privacy body</p>'}]};
  for (const [path,title,body] of [['/p/about.html','Local about','Static page body'], ['/p/privacy','Privacy','Privacy body']]) {
    const scope = createPageScope(db,path);
    assert.equal(scope.view.isPage,true);
    assert.equal(scope.view.isPost,false);
    assert.equal(scope.post.title,title);
    assert.deepEqual(scope.posts.map(p=>p.title),[title]);
    assert.deepEqual(scope.allPosts.map(p=>p.title),['One','Two']);
    assert.match(renderTemplate('<b:loop values="data:posts" var="post"><data:post.body/></b:loop>',scope), new RegExp(body));
  }
  assert.equal(createPageScope(db,'/p/missing.html').view.isError,true);
  assert.deepEqual(createPageScope(db,'/').posts.map(p=>p.title),['One','Two']);
});

test('unpublished posts and pages never enter public listings, labels, archives or direct routes', () => {
 const db = {...data, posts:[...data.posts,
   {id:'d',title:'Hidden draft',url:'/2026/12/draft.html',labels:['Unpublished'],published:'2026-12-01',status:'draft'},
   {id:'p',title:'Hidden private',url:'/2026/12/private.html',labels:['Unpublished'],published:'2026-12-02',isPrivate:true},
   {id:'s',title:'Hidden scheduled',url:'/2026/12/scheduled.html',labels:['Unpublished'],published:'2026-12-03',status:'SCHEDULED'}
 ], pages:[{title:'Hidden page',url:'/p/draft.html',draft:true}]};
 for (const path of ['/','/search','/search/label/Unpublished','/2026/12']) {
   const scope=createPageScope(db,path,{preview:true});
   assert.ok(!scope.posts.some(p=>p.title.startsWith('Hidden')));
   assert.ok(!scope.allPosts.some(p=>p.title.startsWith('Hidden')));
   assert.ok(!scope.labels.some(l=>l.name==='Unpublished'));
   assert.equal(scope.pages.length,0);
 }
 for (const path of ['/2026/12/draft.html','/2026/12/private.html','/2026/12/scheduled.html','/p/draft.html']) {
   assert.equal(createPageScope(db,path).view.isError,true);
   const preview=createPageScope(db,path,{preview:true});
   assert.equal(preview.view.isSingleItem,true);
   assert.match(preview.post.title,/^Hidden/);
   assert.equal(preview.allPosts.length,2);
   assert.equal(preview.pages.length,0);
 }
});
