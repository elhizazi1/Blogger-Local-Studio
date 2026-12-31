import test from 'node:test';
import assert from 'node:assert/strict';
import {renderTemplate,sanitizeHtml} from '../packages/blogger-runtime/src/index.js';
import {createPageScope} from '../packages/mock-data/src/index.js';

test('large label indexes count each published post once without disturbing order or cloud size',()=>{
  const posts=Array.from({length:3000},(_,i)=>({
    id:String(i),url:'/posts/'+i,title:'Article '+i,published:'2026-12-01T11:00:00Z',
    labels:['Common','Label '+(i%100),{name:'Common',url:'/search/label/Common'},'Unique '+i]
  }));
  posts.push({id:'draft',url:'/posts/draft',draft:true,labels:['Common','Draft label']});
  const result=createPageScope({blog:{postsPerPage:2},posts},'/',{origin:'http://127.0.0.1:4173'});
  assert.deepEqual(result.posts.map(post=>post.id),['0','1']);
  assert.equal(result.allPosts.length,3000);
  assert.equal(result.labels.length,3101);
  assert.deepEqual(result.labels.map(label=>label.name),result.labels.map(label=>label.name).sort());
  const labels=new Map(result.labels.map(label=>[label.name,label]));
  assert.equal(labels.get('Common').count,3000);
  assert.equal(labels.get('Common').cssSize,5);
  assert.equal(labels.get('Label 0').count,30);
  assert.equal(labels.get('Unique 1').count,1);
  assert.equal(labels.get('Unique 1').url,'http://127.0.0.1:4173/search/label/Unique%201');
  assert.equal(labels.get('Unique 1').cssSize,1);
  assert.equal(labels.has('Draft label'),false);
});

test('cached date formats preserve preview locale and UTC imported timestamps, including intermediate repeat renders',()=>{
  const post={id:'1',url:'/posts/one',title:'Example',published:'2026-12-01T11:15:00+02:00',updated:'2026-12-02T12:30:00Z',body:'<p>Hello &amp; world.</p>'};
  for(const [previewLanguage,locale] of [['ar','ar-MA'],['en','en-US'],['ar','ar-MA']]){
    const scope=createPageScope({blog:{studioPreviewLanguage:previewLanguage},posts:[post]});
    const item=scope.posts[0],date=new Date(post.published);
    assert.equal(item.dateHeader,date.toLocaleDateString(locale,{timeZone:'UTC',weekday:'long',year:'numeric',month:'long',day:'numeric'}));
    assert.equal(item.timestamp,date.toLocaleTimeString(locale,{timeZone:'UTC',hour:'2-digit',minute:'2-digit'}));
    assert.equal(String(item.date),date.toLocaleDateString(locale,{timeZone:'UTC',year:'numeric',month:'short',day:'numeric'}));
    assert.equal(String(item.lastUpdated),new Date(post.updated).toLocaleDateString(locale,{timeZone:'UTC',year:'numeric',month:'short',day:'numeric'}));
    assert.equal(item.snippet,'Hello &amp; world.');
  }
});

test('void active tags are removed from article content without dropping text or retaining script',()=>{
  const raw='<p>before</p><link rel="stylesheet" href="https://example.test/a?q=>"><meta content="x"/><base href="https://example.test/"><embed src="https://example.test/b"><script>bad()</script><p>after</p>';
  assert.equal(sanitizeHtml(raw),'<p>before</p><p>after</p>');
  const rendered=renderTemplate('<html><body><data:post.body/></body></html>',{post:{body:raw}});
  assert.equal(rendered,'<html><body><p>before</p><p>after</p></body></html>');
});

test('legacy macro conditionals use the same truthiness as regular Blogger conditions',()=>{
  for(const cond of ['{}','[]','false','0','null',"''"]){
    const xml=`<macro:if cond="${cond}">wrong<macro:else/>right</macro:if><b:if cond="${cond}">wrong<b:else/>right</b:if>`;
    assert.equal(renderTemplate(xml,{}),'rightright',cond);
  }
  assert.equal(renderTemplate('<macro:if cond="{1}">yes<macro:else/>no</macro:if>',{}),'yes');
});

test('terminal computed jsonEscaped and jsEscaped keep raw script string semantics, not HTML entities',async()=>{
  const {runInNewContext}=await import('node:vm');
  const title='A "quoted" & <tag> with apostrophe \' and ` backtick ${literal} \n</script>';
  const xml='<script>globalThis.one="<b:eval expr=\'(data:title + &quot;&quot;).jsonEscaped\'/>";globalThis.two=\'<b:eval expr=\'(data:title).jsEscaped\'/>\';globalThis.three=`<b:eval expr=\'(data:title).jsonEscaped\'/>`;</script>';
  const html=renderTemplate(xml,{title});
  assert.equal((html.match(/<\/script>/gi)||[]).length,1,'data cannot close its original script');
  assert.doesNotMatch(html,/&quot;|&lt;|&amp;/);
  const globals={};
  runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],globals);
  for(const key of ['one','two','three'])assert.equal(globals[key],title);
  const markup=renderTemplate('<p><b:eval expr=\'(data:title + &quot;&quot;).jsonEscaped\'/></p>',{title});
  assert.match(markup,/&quot;/,'regular markup keeps HTML escaping');
  const unsafeBranch=renderTemplate('<script>globalThis.one="<b:eval expr=\'true ? data:title : data:title.jsonEscaped\'/>";</script>',{title:'" and <tag>'});
  assert.match(unsafeBranch,/&quot; and &lt;tag&gt;/,'a final-looking escape member in an unused branch cannot bypass ordinary escaping');
});
