// Run separate, offline Studio imports on original XML files supplied by the tester.
// Pass only themes you are authorized to use. No downloaded archives are bundled.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {startServer} from '../packages/dev-server/src/index.js';
import {seedProject} from '../tests/support.js';

const files=process.argv.slice(2);
if(!files.length){ console.error('Usage: npm run verify:downloads -- path/to/theme.xml [...]');process.exit(2); }
const root=fileURLToPath(new URL('../',import.meta.url));
const routes=[['/',200],['/2026/12/example.html',200],['/p/profile.html',200],['/search?q=Hello',200],
  ['/search/label/'+encodeURIComponent('دروس'),200],['/2026/12',200],['/does-not-exist',404]];
const modes=[['desktop',{m:'0'}],['mobile',{m:'1'}],['studio frame',{m:'1',studioFrame:'1'}]];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
let failures=0;
for(const path of files){
 const scratch=await mkdtemp(join(tmpdir(),'bls-offline-import-'));
 try {
  const bytes=await readFile(path),xml=bytes.toString('utf8'),name=basename(path);
  await seedProject(root,scratch);
  await writeFile(join(scratch,'fixtures/data/blog.json'),await readFile(join(root,'fixtures/reference/bench-blog.json')));
  const studio=await startServer({root:scratch,port:0,offline:true,warmAssets:false,
    fetchAsset:async()=>assert.fail('Offline import tried to download an asset')});
  try {
   const base='http://127.0.0.1:'+studio.server.address().port;
   const send=(action)=>fetch(base+'/__studio/api/template/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({xml})});
   const analyzed=await send('analyze'), analysis=await analyzed.json();
   assert.equal(analyzed.status,200,JSON.stringify(analysis).slice(0,400));
   assert.deepEqual(analysis.report.unsupported.map(tag=>tag.name),[],name+' unsupported tags');
   assert.equal(analysis.preview.ok,true,JSON.stringify(analysis.preview));
   const imported=await send('import');
   const reply=await imported.json();
   assert.equal(imported.status,200,JSON.stringify(reply).slice(0,400));
   assert.equal(hash(await readFile(join(scratch,'fixtures/templates/example.xml'))),hash(bytes),name+' imported bytes');
   for(const [route,status] of routes) for(const [label,params] of modes){
    const url=new URL(route,base),tag=[name,route,label].join(' / ');
    for(const [k,v] of Object.entries({...params,bar:'0'}))url.searchParams.set(k,v);
    const response=await fetch(url), html=await response.text();
    assert.equal(response.status,status,tag);
    assert.match(response.headers.get('content-security-policy'),/connect-src 'self';/,tag);
    assert.match(html,/<(?:html|body)\b/i,tag);
    assert.doesNotMatch(html,/<(?:macro:|b:section-contents)|id="bls-diagnostics"/,tag);
    if(route==='/2026/12/example.html')assert.match(html,/Hello Blogger/,tag);

   }
   assert.equal(hash(await readFile(path)),hash(bytes),name+' original bytes');
   console.log('PASS',name,'strict import +',routes.length*modes.length,'HTTP previews','SHA256',hash(bytes),
    'hosted tags:',analysis.report.hosted.map(tag=>tag.name).join(', ')||'none detected');
  } finally { studio.close(); }
 } catch(error){failures++;console.error('FAIL',basename(path),error.message, String(error.actual ?? "").slice(0,200), error.expected, error.stack);}
 finally {await rm(scratch,{recursive:true,force:true});}
}
process.exitCode=failures?1:0;
