import test from 'node:test';
import assert from 'node:assert/strict';
import {createPageScope} from '../packages/mock-data/src/index.js';
import {renderTemplate} from '../packages/blogger-runtime/src/index.js';

const posts = [1,2,3,4,5,6].map(id=>({id:String(id),url:'/posts/'+id,title:'Blogger '+id,published:'2026-12-0'+id,labels:[id%2?'Tech':'Web']}));
const database = {blog:{title:'Test',postsPerPage:2},posts};
const render = scope => renderTemplate('<b:section id="main"><b:widget type="Blog" id="Blog1"><b:includable id="main" var="this"><b:loop values="data:posts" var="post"><i><data:post.id/></i></b:loop><b:if cond="data:newerPageUrl"><a id="newer" expr:href="data:newerPageUrl"><data:newerPageTitle/></a></b:if><b:if cond="data:this.olderPageUrl"><a id="older" expr:href="data:this.olderPageUrl"><data:olderPageTitle/></a></b:if></b:includable></b:widget></b:section>',scope);
const scope=(path,q='',extra={})=>createPageScope(database,path,{params:new URLSearchParams(q),...extra});
test('a Blog widget renders functional older and newer links without duplicate posts',()=>{
  const first=scope('/');
  assert.deepEqual(first.posts.map(x=>x.id),['6','5']);
  assert.match(render(first), /<a id="older" href="\/\?start-index=3">Older Posts<\/a>/);
  assert.doesNotMatch(render(first), /id="newer"/);
  const second=scope('/','start-index=3');
  assert.deepEqual(second.posts.map(x=>x.id),['4','3']);
  assert.match(render(second), /<a id="newer" href="\/">Newer Posts<\/a>/);
  const last=scope('/','start-index=5');
  assert.deepEqual(last.posts.map(x=>x.id),['2','1']);
  assert.doesNotMatch(render(last), /id="older"/);
  assert.equal(second.allPosts.length,6);
});
test('filters and local preview modes survive navigation, not arbitrary inputs',()=>{
  const first=scope('/search/label/Tech','q=Blogger&m=1&studioFrame=1&bar=0&next=https://example.com',{query:'Blogger'});
  const link=new URL(first.pagination.olderPageUrl,'http://localhost');
  assert.equal(link.pathname,'/search/label/Tech');
  assert.deepEqual(Object.fromEntries(link.searchParams),{q:'Blogger',m:'1',studioFrame:'1',bar:'0','start-index':'3'});
  const last=scope(link.pathname,link.search,{query:'Blogger'});
  assert.deepEqual(last.posts.map(x=>x.id),['1']);
  assert.equal(last.pagination.olderPageUrl,'');
  const single=scope('/posts/2','m=0&studioFrame=1');
  assert.equal(single.pagination.olderPageUrl,'/posts/1?m=0&studioFrame=1');
  assert.equal(single.pagination.newerPageUrl,'/posts/3?m=0&studioFrame=1');
  assert.equal(scope('/2026/12','max-results=1&start-index=90000').posts[0].id,'1');
  assert.equal(createPageScope({posts},'/').posts.length,6);
});

test('date-based older-page requests retain the boundary and never repeat its anchor article',()=>{
  const q='max-results=2&updated-max=2026-12-05T09%3A00%3A00Z';
  const first=scope('/search',q);
  assert.deepEqual(first.posts.map(x=>x.id),['4','3']);
  const older=new URL(first.pagination.olderPageUrl,'http://localhost');
  assert.equal(older.searchParams.get('updated-max'),'2026-12-05T09:00:00Z');
  assert.deepEqual(scope(older.pathname,older.search).posts.map(x=>x.id),['2','1']);
});
