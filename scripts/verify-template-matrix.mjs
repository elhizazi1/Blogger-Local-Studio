// Test the local HTTP preview through isolated copies without fetching remote assets.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {startServer} from '../packages/dev-server/src/index.js';
import {scanTemplate} from '../packages/dev-server/src/template-scan.js';
import {seedProject} from '../tests/support.js';

const base = fileURLToPath(new URL('../',import.meta.url));
const outside = process.env.BLS_EXTERNAL_FIXTURES;
const themes = [
  ['White starter','fixtures/gallery/white.xml',[]],
  ...['contempo','soho','emporio','notable','essential'].map(id=>[id,'fixtures/gallery/'+id+'.xml',[]]),
  ['Studio regression','fixtures/reference/studio-regression-theme.xml',[]],
  ['Legacy v2 test theme','fixtures/reference/legacy-layout.xml',[]],
  ['Minimal reference','fixtures/reference/test-reference.xml',[]],
  ...(outside ? [
    ['Contempo',resolve(outside,'theme.xml'),['b:template-script']],
    ['Plus UI',resolve(outside,'plus-ui.xml'),[]],
    ['Custom RTL',resolve(outside,'theme-795893336585538239.xml'),[]],
    ['Original Siwane',resolve(outside,'siwane.xml'),[]]
  ] : []),
];
const routes = [
  ['home','/',200],['post','/2026/12/example.html',200],
  ['static','/p/profile.html',200],['search','/search?q=Hello',200],
  ['label','/search/label/'+encodeURIComponent('دروس'),200],
  ['archive','/2026/12',200],['not-found','/does-not-exist',404],
];
const modes = [
  ['desktop',{m:'0'}],['mobile',{m:'1'}],['studio-frame',{m:'1',studioFrame:'1'}],
];
const hash = bytes=>createHash('sha256').update(bytes).digest('hex');
const scratch = await mkdtemp(join(tmpdir(),'bls-template-matrix-'));
let passes = 0;
try {
  await seedProject(base,scratch);
  const sourceDB=JSON.parse(await readFile(outside?resolve(outside,'bench-blog.json'):join(base,'fixtures/reference/bench-blog.json'),'utf8'));
  const db={...sourceDB,posts:sourceDB.posts.map((post,i)=>i===0?{...post,author:{name:'ليلى & Ada'}}:post)};
  await writeFile(join(scratch,'fixtures/data/blog.json'),JSON.stringify(db));
  const studio=await startServer({root:scratch,port:0,offline:true,warmAssets:false,
    fetchAsset:async()=>assert.fail('Offline template matrix requested a remote asset')});
  try {
    const origin='http://127.0.0.1:'+studio.server.address().port;
    const local=join(scratch,'fixtures/templates/example.xml');
    for(const [label,relative,expectedHosted] of themes) {
      const path=resolve(base,relative), xml=await readFile(path);
      const structure=scanTemplate(xml.toString());
      assert.deepEqual(structure.unsupported.map(tag=>tag.name),[],label);
      assert.deepEqual(structure.hosted.map(tag=>tag.name),expectedHosted,label);
      await writeFile(local,xml);
      for(const [route,path,status] of routes) {
        for(const [mode,query] of modes) {
          const tag=[label,route,mode].join(' / ');
          const url=new URL(path,origin);
          for(const [key,value] of Object.entries({...query,bar:'0'}))url.searchParams.set(key,value);
          const response=await fetch(url);
          const html=await response.text();
          assert.equal(response.status,status,tag);
          assert.match(response.headers.get('content-security-policy'),/connect-src 'self';/,tag);
          assert.match(html,/<html\b/i,tag);
          assert.match(html,/<body\b/i,tag);
          assert.doesNotMatch(html,/id="bls-diagnostics"/,tag);
          if(label==='Legacy v2 test theme') {
            assert.match(html,/color:#18445d/,tag);
            assert.equal(html.includes('Desktop legacy sidebar'),mode==='desktop',tag);
            if(route==='post') assert.match(html,/<span class="legacy-author">ليلى &amp; Ada<\/span><span class="modern-author">ليلى &amp; Ada<\/span>/,tag);
          }
          passes++;
        }
      }
      assert.equal(hash(await readFile(path)),hash(xml),label+' original unchanged');
      console.log('PASS',label,routes.length*modes.length,expectedHosted.length?'(hosted script excluded)':'');
    }
  } finally {
    studio.close();
  }
} finally {
  await rm(scratch,{recursive:true,force:true});
}
console.log('PASS',passes,'local HTTP cases; no template changes');
