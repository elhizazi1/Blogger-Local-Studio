import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {startServer} from '../packages/dev-server/src/index.js';
import {inspectTheme} from '../packages/dev-server/src/theme-designer.js';
const engineRoot=resolve(import.meta.dirname,'..');
const xml='<html xmlns:b="http://www.google.com/2005/gml/b"><head><b:skin><![CDATA[/* <Variable name="accent" type="color" value="#112233" default="#112233"/> */body{color:$(accent)}]]></b:skin></head><body><h1>Preview</h1></body></html>';
test('draft preview uses an opaque one-use iframe render, never writes the active XML or backup',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bls-draft-')),template=join(dir,'theme.xml');await writeFile(template,xml);
 const app=await startServer({root:dir,engineRoot,templateFile:template,port:0,offline:true,warmAssets:false});
 try{
  const base='http://127.0.0.1:'+app.server.address().port,revision=inspectTheme(xml).revision,headers={'content-type':'application/json'};
  const make=(changes,rev=revision,extra={})=>fetch(base+'/__studio/api/theme/preview',{method:'POST',headers:{...headers,...extra},body:JSON.stringify({revision:rev,changes})});
  assert.equal((await make({accent:'#abbaaa'},revision,{origin:'null'})).status,403);
  assert.equal((await make({accent:'bad; color:red'})).status,422);assert.equal((await make({accent:'#abbaaa'},'stale')).status,409);
  const result=await make({accent:'#aabbcc'});assert.equal(result.status,200);
  const {token}=await result.json(),url=base+'/?bar=0&__bls_theme_draft='+token;
  assert.equal((await fetch(url)).status,404);
  const iframeHeaders={'sec-fetch-site':'same-origin','sec-fetch-dest':'iframe'};
  const rendered=await fetch(url,{headers:iframeHeaders});assert.equal(rendered.status,200);assert.match(rendered.headers.get('content-security-policy'),/sandbox allow-scripts/);assert.equal(rendered.headers.get('cache-control'),'no-store');assert.match(await rendered.text(),/color:#aabbcc/);
  assert.equal((await fetch(url,{headers:iframeHeaders})).status,404);
  assert.equal(await readFile(template,'utf8'),xml);assert.match(await fetch(base+'/?bar=0').then(r=>r.text()),/color:#112233/);
  await assert.rejects(access(join(dir,'fixtures/templates/example.before-customize.xml')));
 }finally{await app.close();await rm(dir,{recursive:true,force:true})}
});
