import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../packages/dev-server/src/index.js';
import { seedProject } from './support.js';

test('inspector follows the preview route and device, classifies static resources, and never fetches or registers an external asset', async()=>{
  const root=await mkdtemp(join(tmpdir(),'bls-asset-audit-'));
  let studio;
  try{
    await seedProject('.',root);
    const data=join(root,'fixtures/data/blog.json');
    const template=join(root,'fixtures/templates/example.xml');
    const existing='a386a4cdc1cb9feb3afa.svg';
    const cache=join(root,'.bls-cache/assets-v1');
    const font='https://fonts.gstatic.com/s/fictional/v1/file.woff2';
    const missingCache='https://blogger.googleusercontent.com/img/foo/s1600/cover.png';
    const id=url=>createHash('sha256').update(url).digest('hex');
    await mkdir(cache,{recursive:true});
    await mkdir(join(root,'fixtures/data/assets'),{recursive:true});
    await cp('fixtures/defaults/assets/'+existing,join(root,'fixtures/data/assets',existing));
    await mkdir(join(root,'apps/vendor'),{recursive:true});
    await cp('apps/vendor/jquery-3.7.0.min.js',join(root,'apps/vendor/jquery-3.7.0.min.js'));
    await writeFile(join(cache,id(font)+'.bin'),Buffer.from('wOF2testfile1234'));
    const xml=`<html><head>
      <style>@font-face{src:url('${font}')}.a{background:url(./missing.png)} @import url('https://demo.invalid/app.css');</style>
      <link rel="canonical" href="https://ignored.invalid/page.html"/>
      <script src="https://code.jquery.com/jquery-3.7.0.min.js"></script>
      <script src="https://project.invalid/app.js?temporary=private-value"></script>
      <b:template-script/>
    </head><body>
      <b:if cond='data:blog.isMobile'><img src="/__studio/assets/${existing}"/></b:if>
      <img src="${missingCache}" srcset="/missing-1.png 1x, https://cdn.invalid/missing-2.png 2x"/>
      <img src="data:image/gif;base64,AAAA" data-src="https://cdn.invalid/hint.png"/>
      <iframe src="https://outside.invalid/video"></iframe>
      <a href="https://ignored.invalid/link">Link</a>
    </body></html>`;
    await writeFile(template,xml);
    const original=await readFile(data,'utf8');
    let touches=0;
    studio=await startServer({root,port:0,offline:false,warmAssets:false,fetchAsset:async()=>{touches++;throw Error('unrequested network');}});
    const host='http://127.0.0.1:'+studio.server.address().port;
    const check=async path=>{
      const res=await fetch(host+'/__studio/api/resources?'+new URLSearchParams({path}));
      assert.equal(res.status,200);return res.json();
    };
    const r=await check('/posts/hello?m=1&__bls_lang=en');
    assert.equal(r.path,'/posts/hello?m=1&__bls_lang=en');
    assert.equal(r.device,'mobile');assert.equal(r.language,'en');assert.equal(r.pageStatus,200);
    const contains=(kind,state,url)=>r.rows.some(row=>row.kind===kind&&row.state===state&&row.reference===url);
    assert.ok(contains('font','cached',font));
    assert.ok(contains('image','remote',missingCache));
    assert.ok(contains('image','missing','/posts/missing.png'));
    assert.ok(contains('image','missing','/missing-1.png'));
    assert.ok(contains('image','remote','https://cdn.invalid/missing-2.png'));
    assert.ok(contains('image','local','/__studio/assets/'+existing));
    assert.ok(contains('style','remote','https://demo.invalid/app.css'));
    assert.ok(contains('script','local','/__studio/vendor/jquery-3.7.0.min.js'));
    assert.ok(contains('script','blocked','https://project.invalid/app.js?…'));
    assert.ok(r.rows.some(row=>row.reason==='blogger-hosted'&&row.line>0));
    assert.ok(r.rows.some(row=>row.hint&&row.reference.endsWith('/hint.png')));
    assert.ok(contains('image','inline',''));
    assert.ok(contains('frame','blocked','https://outside.invalid/video'));
    assert.doesNotMatch(JSON.stringify(r),/private-value|ignored\.invalid|data:image/);
    assert.equal(Object.values(r.counts).reduce((a,b)=>a+b),r.rows.length);
    assert.equal((await check('/posts/hello?m=0')).rows.some(row=>row.reference.endsWith(existing)),false);
    assert.equal((await check('/absent?m=1')).pageStatus,404);
    assert.equal((await fetch(host+'/__studio/api/resources?path=https%3A%2F%2Foutside.invalid')).status,400);
    assert.equal((await fetch(host+'/__studio/cache/'+id(missingCache))).status,404);
    assert.equal(touches,0);
    assert.equal(await readFile(data,'utf8'),original);
    assert.equal(await readFile(template,'utf8'),xml);
  }finally{
    studio?.close();
    await rm(root,{recursive:true,force:true});
  }
});
