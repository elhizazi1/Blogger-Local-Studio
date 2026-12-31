import test from 'node:test';
import assert from 'node:assert/strict';
import { renderLocalFeed } from '../packages/dev-server/src/feeds.js';
const data = {blog:{title:'Local & Blog',url:'http://localhost:4173'},posts:[{id:'1',title:'One < two',url:'/posts/one',body:'<p>Content</p>',labels:['News']},{id:'2',title:'Two',url:'/posts/two',labels:['Other']}]};
test('JSON feed filters labels and reports total results',()=>{const r=renderLocalFeed('/feeds/posts/default/-/News',new URLSearchParams('alt=json'),data);assert.equal(r.status,200);const f=JSON.parse(r.body).feed;assert.equal(f.entry.length,1);assert.equal(f['openSearch$totalResults'].$t,'1')});
test('Atom escapes XML and contains entries',()=>{const r=renderLocalFeed('/feeds/posts/default',new URLSearchParams(),data);assert.match(r.body,/One &lt; two/);assert.match(r.body,/<entry>/)});
test('JSONP rejects unsafe callbacks',()=>{const r=renderLocalFeed('/feeds/posts/default',new URLSearchParams('alt=json-in-script&callback=alert(1)//'),data);assert.equal(r.status,400)});
test('Pagination and unknown paths',()=>{const r=renderLocalFeed('/feeds/posts/summary',new URLSearchParams('alt=json&start-index=2&max-results=1'),data);assert.equal(JSON.parse(r.body).feed.entry[0].title.$t,'Two');assert.equal(renderLocalFeed('/feeds/comments/default',new URLSearchParams(),data).status,200);assert.equal(renderLocalFeed('/feeds/unknown/default',new URLSearchParams(),data),null)});

test('local feed filters by multiple labels, text, date and excludes drafts', () => {
  const database = { posts: [
    { id:'1', title:'Ali first', url:'/posts/ali', published:'2026-01-01', labels:['News','التعليم'] },
    { id:'2', title:'ALI recent', url:'/posts/new', published:'2026-01-03', labels:['News',{name:'التعليم'}] },
    { id:'3', title:'Ali draft', draft:true, labels:['News','التعليم'] },
    { id:'4', title:'Ali other', published:'2026-01-04', labels:['News'] },
    { id:'5', title:'Other', published:'2026-01-05', labels:['News','التعليم'] }
  ] };
  const read = params => JSON.parse(renderLocalFeed('/feeds/posts/default/-/News/'+encodeURIComponent('التعليم'), new URLSearchParams('alt=json&'+params), database, 'http://127.0.0.1:9000').body).feed;
  const page = read('q=ali&max-results=1');
  assert.deepEqual(page.entry.map(x=>x.id.$t), ['2']);
  assert.equal(page['openSearch$totalResults'].$t, '2');
  assert.equal(new URL(page.link.find(x=>x.rel==='next').href).searchParams.get('start-index'), '2');
  assert.deepEqual(read('q=ali&published-max=2026-01-02').entry.map(x=>x.id.$t), ['1']);
  assert.deepEqual(read('path=%2Fposts%2Fnew').entry.map(x=>x.id.$t), ['2']);
});

test('metadata references preview origin and only HTTP(S) item links', () => {
  const r = renderLocalFeed('/feeds/posts/default', new URLSearchParams('alt=json'), {
    blog:{ url:'https://origin.invalid', authorName:'Local' },
    posts:[{ id:'1', url:'/posts/one', image:{url:'/photo.png'}, published:'2026-01-01' }, { id:'2', url:'javascript:void(0)', thumbnail:'data:text/html,x', author:{name:'Second'} }]
  }, 'http://127.0.0.1:9000');
  const [first, second] = JSON.parse(r.body).feed.entry;
  assert.equal(first.link[0].href,'http://127.0.0.1:9000/posts/one');
  assert.equal(first['media$thumbnail'].url,'http://127.0.0.1:9000/photo.png');
  assert.equal(first.author[0].name.$t,'Local');
  assert.equal(second.author[0].name.$t,'Second');
  assert.equal(second['media$thumbnail'],undefined);
  assert.deepEqual(second.link,[]);
});

test('template allows local feed scripts and leaves unrelated scripts blocked', async () => {
  const { renderTemplate } = await import('../packages/blogger-runtime/src/index.js');
  const result=renderTemplate(`<html><body>
    <script src="/feeds/posts/default/-/News?alt=json-in-script&amp;callback=showPosts"></script>
    <script src="/feeds/posts/default?alt=json"></script>
    <script src="/feeds/posts/default/-/../../../../unrelated?alt=json-in-script&amp;callback=x"></script>
    <script src="https://unrelated.invalid/feeds/posts/default?alt=json-in-script&amp;callback=x"></script>
  </body></html>`, {});
  assert.match(result, /src="\/feeds\/posts\/default\/-\/News\?alt=json-in-script&amp;callback=showPosts"/);
  assert.equal((result.match(/<script/g)||[]).length,1);
});

test('offline page JSON preserves string IDs and never exposes drafts or emits JSONP',()=>{
 const id='7317598424819051988';
 const db={pages:[{id,title:'Local page',url:'/p/local.html',body:'<p>Local content</p>'},
  {id:'19',status:'DRAFT',title:'Private draft'}]};
 const read=(n,qs='alt=json')=>renderLocalFeed('/feeds/pages/default/'+n,new URLSearchParams(qs),db,'http://127.0.0.1:4173');
 const response=read(id);
 assert.equal(response.status,200);
 assert.equal(JSON.parse(response.body).entry.id.$t,id);
 assert.equal(JSON.parse(response.body).entry.content.$t,'<p>Local content</p>');
 assert.equal(read('19').status,404);
 assert.equal(read('20').status,404);
 assert.equal(read(id,'alt=json-in-script&callback=garen'),null);
});

test('public JSON, Atom and RSS feeds do not count or include unpublished posts',()=>{
  const posts=[
    {id:'1',title:'Published example',url:'/posts/example',status:'PUBLISHED'},
    {id:'2',title:'Draft sentinel example',status:'DRAFT'},
    {id:'3',title:'Private sentinel example',status:' Private '},
    {id:'4',title:'Scheduled sentinel example',status:'scheduled'},
    {id:'5',title:'Flagged sentinel example',isPrivate:true},
    {id:'6',title:'Unpublished sentinel example',draft:true}
  ];
  for(const alt of ['json','atom','rss']){
    const result=renderLocalFeed('/feeds/posts/default',new URLSearchParams({alt}),{posts});
    assert.equal(result.status,200);
    assert.match(result.body,/Published example/);
    assert.doesNotMatch(result.body,/sentinel example/);
    if(alt==='json')assert.equal(JSON.parse(result.body).feed['openSearch$totalResults'].$t,'1');
    if(alt==='atom')assert.match(result.body,/<openSearch:totalResults>1<\/openSearch:totalResults>/);
  }
});
