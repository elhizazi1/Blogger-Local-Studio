import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {seedProject} from './support.js';
import {startServer} from '../packages/dev-server/src/index.js';
import {acceptedAsset,createAssetCache} from '../packages/dev-server/src/asset-cache.js';

const photo='https://blogger.googleusercontent.com/img/a/preview.png';
const font='https://fonts.gstatic.com/s/test/v2/font.woff2';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==','base64');
const blob=(v=png,type='image/png')=>new Response(v,{headers:{'Content-Type':type}});
const checkedDir=async(t)=>{const p=await mkdtemp(join(tmpdir(),'bls-cache-test-'));t.after(()=>rm(p,{recursive:true,force:true}));return p;};

test('restricts offline download candidates to public passive media on known hosts',()=>{
  assert.equal(acceptedAsset(photo).kind,'image');
  assert.equal(acceptedAsset(font).kind,'font');
  assert.equal(acceptedAsset('https://1.bp.blogspot.com/a/image.png').kind,'image');
  for(const x of [
    'https://blogger.googleusercontent.com/img/a.png?token=private',
    'https://blogger.googleusercontent.com:444/img/a.png',
    'https://blogger.googleusercontent.com/feeds/posts/default',
    'https://fonts.gstatic.com/external_hosted/script.js',
    'https://example.com/img/a.png','file:///tmp/any.png'
  ]) assert.equal(acceptedAsset(x),null);
});

test('aliases only passive asset refs, defends MIME and reuses persisted bytes offline',async(t)=>{
  const directory=await checkedDir(t);let calls=0;
  const a=createAssetCache({directory,fetchAsset:async(u,o)=>{
    calls++;assert.equal(u,photo);assert.equal(o.redirect,'error');assert.equal(o.credentials,'omit');return blob();
  }});
  const {document,ids}=a.rewrite(`<!--<img src="${photo}">--><img src="${photo}"><script>const u="${photo}";</script><a href="${photo}">photo</a><style>.bg{background:url('${photo}')}</style>`);
  assert.equal(ids.length,1);
  assert.match(document,/<img src="\/__studio\/cache\//);
  assert.match(document,/<style>\.bg\{background:url\("\/__studio\/cache\//);
  assert.ok(document.includes(`const u="${photo}"`));
  assert.ok(document.includes(`href="${photo}"`));
  const [one,two]=await Promise.all([a.get(ids[0]),a.get(ids[0])]);
  assert.equal(calls,1);assert.deepEqual(one,two);assert.equal(one.type,'image/png');
  const b=createAssetCache({directory,offline:true,fetchAsset:()=>{throw Error('offline fetched');}});
  assert.deepEqual((await b.get(ids[0])).bytes,png);
  const [missing]=b.rewrite(`<img src="${photo.replace('preview','missing')}">`).ids;
  assert.equal(await b.get(missing),null);

  const c=createAssetCache({directory,fetchAsset:async()=>blob('<html>invalid</html>')});
  const [invalid]=c.rewrite(`<img src="${photo.replace('preview','invalid')}">`).ids;
  assert.equal(await c.get(invalid),null);
  assert.equal(await c.get('not-a-cache-id'),null);
});

test('npm server warms the home assets and serves them in a second offline session',async(t)=>{
  const root=await checkedDir(t);
  await seedProject(process.cwd(),root);
  await writeFile(join(root,'fixtures/templates/example.xml'),`<html><head><title>Offline</title></head><body><img src="${photo}"/></body></html>`);
  let count=0; const a=await startServer({root,port:0,offline:false,fetchAsset:async()=>{count++;return blob()}});
  t.after(a.close);
  const address=s=>'http://127.0.0.1:'+s.server.address().port;
  const html=await (await fetch(address(a))).text();
  const key=html.match(/src="(\/__studio\/cache\/[a-f0-9]{64})"/)?.[1];
  assert.ok(key);
  assert.ok(count>=1,'first start warms the image');
  const first=await fetch(address(a)+key);
  assert.equal(first.status,200);assert.deepEqual(Buffer.from(await first.arrayBuffer()),png);
  a.close();
  const b=await startServer({root,port:0,offline:true,fetchAsset:()=>{throw Error('offline fetched')}});
  t.after(b.close);
  const offline=await fetch(address(b));assert.doesNotMatch(offline.headers.get('Content-Security-Policy'),/https:/);
  const actual=await offline.text();assert.ok(actual.includes(key));
  const next=await fetch(address(b)+key);
  assert.equal(next.headers.get('Content-Type'),'image/png');assert.deepEqual(Buffer.from(await next.arrayBuffer()),png);
  assert.equal(count,1);
});

test('preview upgrades passive Spark fonts and removes unavailable local favicons and redundant jquery preload',()=>{
 const input=`<style>@font-face{src:url(http://cdn.statically.io/gh/Spark-Template/assest@main/sparkfont-bold.woff2)} a{background:url(http://other.test/x.png)}</style>
 <link rel="icon" href="/app/icons/favicon-32x32.png"><link rel="icon" href="https://example.test/app/icons/favicon-32x32.png">
 <link href="https://code.jquery.com/jquery-3.7.0.min.js" as="script" rel="preload"><script src="/__studio/vendor/jquery-3.7.0.min.js"></script>
 <script>const raw="http://cdn.statically.io/gh/Spark-Template/assest@main/sparkfont-bold.woff2";</script>`;
 const {document}=createAssetCache({offline:true}).rewrite(input);
 assert.match(document,/url\("https:\/\/cdn\.statically\.io\/gh\/Spark-Template\/assest@main\/sparkfont-bold\.woff2"\)/);
 assert.match(document,/http:\/\/other\.test/);
 assert.doesNotMatch(document,/href="\/app\/icons\/favicon/);
 assert.match(document,/href="https:\/\/example\.test\/app\/icons\/favicon/);
 assert.doesNotMatch(document,/rel="preload"/);
 assert.match(document,/src="\/__studio\/vendor\/jquery-3\.7\.0\.min\.js"/);
 assert.match(document,/const raw="http:\/\/cdn\.statically\.io/);
});
