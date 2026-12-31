import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,cp,writeFile,readFile,rm,copyFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startServer} from '../packages/dev-server/src/index.js';
import {localizePreview} from '../packages/dev-server/src/preview-language.js';

const parse=file=>readFile(file,'utf8').then(JSON.parse);
const ar=await parse('fixtures/defaults/blog.json');
const en=await parse('fixtures/defaults/blog.en.json');
test('English fixture mirrors Arabic IDs, URLs, images and publication dates',()=>{
  assert.equal(en.posts.length,10);
  for(let i=0;i<ar.posts.length;i++){
    const a=ar.posts[i], b=en.posts[i];
    for(const key of ['id','url','published','updated','featuredImage','thumbnail'])assert.equal(a[key],b[key]);
    for(const key of ['title','summary','body','imageAlt'])assert.ok(b[key]&&a[key]!==b[key],key);
    assert.ok(b.body.includes(b.featuredImage)&&b.body.includes('<figcaption>'));
    assert.equal(a.labels.length,b.labels.length);
  }
});
test('custom edits, additions and deletions are not overwritten by English preview',()=>{
  const db=structuredClone(ar);
  db.blog.title='My working title';
  db.posts[0].title='My published title';
  db.posts[0].body='<p>My own body</p>';
  db.posts.splice(1,1);
  db.posts.push({id:999,url:'/posts/new',title:'My own post'});
  const copy=structuredClone(db);
  const {database}=localizePreview(db,'en',ar,en);
  assert.deepEqual(db,copy);
  assert.equal(database.blog.language,'en');
  assert.equal(database.blog.title,'My working title');
  assert.equal(database.posts[0].title,'My published title');
  assert.equal(database.posts[0].body,'<p>My own body</p>');
  assert.equal(database.posts[1].title,en.posts[2].title);
  assert.equal(database.posts.find(p=>p.id===en.posts[1].id),undefined);
  assert.deepEqual(database.posts.at(-1),db.posts.at(-1));
  assert.equal(localizePreview(db,'invalid',ar,en).database,db);
});
test('every gallery theme renders all ten local articles in both directions; links and context follow the preview',async()=>{
  const root=await mkdtemp(join(tmpdir(),'bls-language-'));
  let instance;
  try {
    await cp('fixtures',join(root,'fixtures'),{recursive:true});
    const data=join(root,'fixtures/data/blog.json');
    await mkdir(join(root,'fixtures/data'),{recursive:true});
    await writeFile(data,JSON.stringify(ar));
    instance=await startServer({root,port:0,offline:true,warmAssets:false});
    const host='http://127.0.0.1:'+instance.server.address().port;
    const get=async path=>{
      const r=await fetch(host+path);assert.equal(r.status,200,path);return r;
    };
    const label='/search/label/'+encodeURIComponent(ar.posts[0].labels[0]);
    const labelEn='/search/label/'+encodeURIComponent(en.posts[0].labels[0]);
    for(const theme of ['white','contempo','soho','emporio','notable','essential']){
      await copyFile(join(root,'fixtures/gallery',theme+'.xml'),join(root,'fixtures/templates/example.xml'));
      for(const [lang,dir,source] of [['ar','rtl',ar],['en','ltr',en]]){
        const query='?m=1&__bls_lang='+lang;
        const home=await (await get('/'+query)).text();
        assert.match(home,new RegExp('<html[^>]*lang="'+lang+'"[^>]*dir="'+dir+'"'));
        assert.ok(home.includes(source.posts[0].url+'?m=1&amp;__bls_lang='+lang));
        for(const post of source.posts){
          const article=await (await get(post.url+query)).text();
          assert.ok(article.includes(post.title),post.title);
          assert.ok(article.includes(post.featuredImage));
          assert.ok(article.includes(post.imageAlt));
          assert.ok(article.includes('<figcaption>'));
        }
      }
    }
    for(const [lang,dir,source,alias] of [['ar','rtl',ar,labelEn],['en','ltr',en,label]]){
      const query='?m=1&__bls_lang='+lang;
      const context=await (await get('/__studio/context?path='+encodeURIComponent(source.posts[0].url+query))).json();
      assert.equal(context.language,lang);
      assert.equal(context.direction,dir);
      assert.equal(context.selectedPost.title,source.posts[0].title);
      const filtered=await (await get('/__studio/context?path='+encodeURIComponent(alias+query))).json();
      assert.equal(filtered.view.type,'label');assert.ok(filtered.posts.some(post=>post.id===source.posts[0].id));
      const picks=await (await get('/__studio/api/preview-data?__bls_lang='+lang)).json();
      assert.deepEqual(picks.posts.map(p=>p.title),source.posts.map(p=>p.title));
      const feed=await (await get('/feeds/posts/default?alt=json&__bls_lang='+lang)).json();
      assert.ok(feed.feed.entry.some(post=>post.title.$t===source.posts[0].title));
      assert.ok(await (await get(source.posts[0].featuredImage)).text());
    }
    assert.deepEqual(await (await get('/__studio/api/data')).json(),ar);
    assert.equal(await readFile(data,'utf8'),JSON.stringify(ar));
  } finally {
    instance?.close();
    await rm(root,{recursive:true,force:true});
  }
});
