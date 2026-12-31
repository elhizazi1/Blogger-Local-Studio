import test from 'node:test';
import assert from 'node:assert/strict';
import {cp,mkdir,mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startServer} from '../packages/dev-server/src/index.js';
import {feedPath,parseFeed} from '../apps/modules/feed-inspector.js';
import {seedProject} from './support.js';

test('feed inspector uses only a fixed local feed and safe parameters',()=>{
  const path=feedPath({format:'json-in-script',limit:10000,query:'https://example.test/?x=1&alt=rss',language:'fr'});
  const url=new URL(path,'http://localhost:1234');
  assert.equal(url.pathname,'/feeds/posts/default');
  assert.equal(url.searchParams.get('alt'),'json');
  assert.equal(url.searchParams.get('max-results'),'10');
  assert.equal(url.searchParams.get('q'),'https://example.test/?x=1&alt=rss');
  assert.equal(url.searchParams.has('__bls_lang'),false);
});
test('feed parser distinguishes empty JSON from malformed or inconsistent responses',()=>{
  const empty=JSON.stringify({feed:{'openSearch$totalResults':{$t:'0'},entry:[]}});
  assert.deepEqual(parseFeed('json',empty),{total:0,entries:[]});
  for(const input of ['not JSON','null','{}',empty.replace('"0"','"1"'),empty.replace('"0"','"-1"')])assert.throws(()=>parseFeed('json',input));
  assert.throws(()=>parseFeed('atom','<html/>',()=>({documentElement:{namespaceURI:'',localName:'html'}})));
});
test('module is served as read-only JS and reads the real local JSON and Atom feed without data changes',async()=>{
  const root=await mkdtemp(join(tmpdir(),'bls-feed-ui-'));
  let server;
  try{
    await seedProject('.',root);
    await cp('fixtures/defaults',join(root,'fixtures/defaults'),{recursive:true});
    await cp('fixtures/defaults/blog.json',join(root,'fixtures/data/blog.json'));
    await mkdir(join(root,'apps/modules'),{recursive:true});
    await cp('apps/modules/feed-inspector.js',join(root,'apps/modules/feed-inspector.js'));
    const working=join(root,'fixtures/data/blog.json'),before=await readFile(working,'utf8');
    server=await startServer({root,port:0,offline:true,warmAssets:false,fetchAsset:async()=>assert.fail('Unexpected external request')});
    const base='http://127.0.0.1:'+server.server.address().port;
    const get=(path,options)=>fetch(base+path,options);
    const scriptPath='/__studio/modules/feed-inspector.js';
    const script=await get(scriptPath);
    assert.equal(script.status,200);assert.match(script.headers.get('content-type'),/javascript/);
    assert.match(await script.text(),/export function mountFeedInspector/);
    const head=await get(scriptPath,{method:'HEAD'});
    assert.equal(head.status,200);assert.equal(await head.text(),'');
    assert.equal((await get(scriptPath,{method:'POST'})).status,405);
    const valid=await get(feedPath({format:'json',limit:5,language:'en'}));
    const json=parseFeed('json',await valid.text());
    assert.equal(json.total,10);assert.equal(json.entries.length,5);
    assert.ok(json.entries.some(e=>e.title==='An offline development kit'));
    const atom=await get(feedPath({format:'atom',limit:25,language:'ar'}));
    assert.match(atom.headers.get('content-type'),/atom\+xml/);
    assert.match(await atom.text(),/<openSearch:totalResults>10<\/openSearch:totalResults>.*حقيبة تطوير تعمل بلا إنترنت/);
    const empty=await get(feedPath({format:'json',query:'not-a-post-94177'}));
    assert.deepEqual(parseFeed('json',await empty.text()),{total:0,entries:[]});
    assert.equal(await readFile(working,'utf8'),before);
  }finally{
    server?.close();
    await rm(root,{recursive:true,force:true});
  }
});
