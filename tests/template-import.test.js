import test from 'node:test';
import { seedProject } from './support.js';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,copyFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {startServer} from '../packages/dev-server/src/index.js';
const source=resolve(import.meta.dirname,'..');
async function fixture(run){
 const root=await mkdtemp(join(tmpdir(),'bls-template-'));
 await seedProject(source,root);
 const {server,close}=await startServer({root,port:0});const base=`http://127.0.0.1:${server.address().port}`;
 const call=(path,method='GET',body)=>fetch(base+path,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
 try{await run({call,root});}finally{close();await rm(root,{recursive:true,force:true});}
}
test('template scanner reports unsupported blogger elements',()=>fixture(async({call})=>{
 const xml='<html><body><b:unknown/><b:if cond="true">Hi</b:if></body></html>';
 const r=await call('/__studio/api/template/analyze','POST',{xml});assert.equal(r.status,200);const body=await r.json();assert.equal(body.report.unsupported[0].name,'b:unknown');
}));
test('template import creates backup, renders and restores',()=>fixture(async({call,root})=>{
 const path=join(root,'fixtures/templates/example.xml');const original=await readFile(path,'utf8');
 const xml='<!DOCTYPE html><html><body><h1>Imported demo</h1></body></html>';
 const r=await call('/__studio/api/template/import','POST',{xml});assert.equal(r.status,200,await r.text());
 assert.equal(await readFile(path,'utf8'),xml);
 assert.equal(await readFile(join(root,'fixtures/templates/example.before-import.xml'),'utf8'),original);
 assert.match(await (await call('/')).text(),/Imported demo/);
 assert.equal((await call('/__studio/api/template/restore','POST',{})).status,200);
 assert.equal(await readFile(path,'utf8'),original);
}));
test('invalid DTD import leaves active template unchanged',()=>fixture(async({call,root})=>{
 const path=join(root,'fixtures/templates/example.xml');const before=await readFile(path,'utf8');
 const r=await call('/__studio/api/template/import','POST',{xml:'<!DOCTYPE html SYSTEM "file:///etc/passwd"><html/>'});assert.equal(r.status,400);
 assert.equal(await readFile(path,'utf8'),before);
}));
test('unrenderable XML is rejected without replacing active template',()=>fixture(async({call,root})=>{
 const path=join(root,'fixtures/templates/example.xml');const before=await readFile(path,'utf8');
 const r=await call('/__studio/api/template/import','POST',{xml:'<html><b:include name="missing"/></html>'});assert.equal(r.status,422);
 assert.equal(await readFile(path,'utf8'),before);
}));

test('template above 512 KiB can be analyzed and imported safely',()=>fixture(async({call,root})=>{
 const xml='<html><body><style>'+ 'a'.repeat(600*1024) +'</style></body></html>';
 const analyzed=await call('/__studio/api/template/analyze','POST',{xml});
 assert.equal(analyzed.status,200,await analyzed.text());
 const imported=await call('/__studio/api/template/import','POST',{xml});
 assert.equal(imported.status,200,await imported.text());
 assert.equal(await readFile(join(root,'fixtures/templates/example.xml'),'utf8'),xml);
}));
test('template above 5 MiB is rejected without replacing current template',()=>fixture(async({call,root})=>{
 const path=join(root,'fixtures/templates/example.xml');const before=await readFile(path,'utf8');
 const xml='<html><body>'+ 'x'.repeat(5*1024*1024) +'</body></html>';
 const r=await call('/__studio/api/template/import','POST',{xml});
 assert.equal(r.status,400);
 assert.equal(await readFile(path,'utf8'),before);
}));
test('oversized request is rejected before parsing',()=>fixture(async({call})=>{
 const r=await call('/__studio/api/template/analyze','POST',{xml:'x'.repeat(6*1024*1024)});
 assert.equal(r.status,413);
}));

test('scanner locates unknown tags in inactive branches and separates hosted tags',()=>fixture(async({call})=>{
 const xml='<html>\n<body><b:if cond="false">\n  <b:unknown/>\n</b:if><b:template-script name="blogger"/><b:include name="missing" cond="false"/></body></html>';
 const reply=await (await call('/__studio/api/template/analyze','POST',{xml})).json();
 assert.equal(reply.preview.ok,true);
 assert.equal(reply.report.analysisScope,'static');
 assert.equal(reply.report.unsupported[0].locations[0].line,3);
 assert.equal(reply.report.unsupported[0].locations[0].column,3);
 assert.equal(reply.report.hosted[0].name,'b:template-script');
 assert.equal(reply.report.hosted[0].supported,false);
 assert.equal(reply.report.blogger.find(t=>t.name==='b:include').status,'contextual');
}));

test('compatibility analysis returns per-route diagnostics without installing the template',()=>fixture(async({call,root})=>{
 const path=join(root,'fixtures/templates/example.xml'),before=await readFile(path,'utf8');
 const xml='<html><body><p>Only test</p><b:if cond="data:view.isPost and data:blog.isMobile"><b:include name="missingOnMobile"/></b:if></body></html>';
 const response=await call('/__studio/api/template/analyze','POST',{xml});
 assert.equal(response.status,200);
 const result=await response.json();
 assert.equal(result.preview.ok,true);
 assert.equal(result.coverage.scope,'local-render-only');
 assert.equal(result.coverage.rows.length,14);
 assert.equal(result.coverage.rows.find(row=>row.view==='post'&&row.mode==='mobile').status,'partial');
 assert.equal(await readFile(path,'utf8'),before);
}));

test('failing XML analysis classifies syntax, fragments and non-HTML documents without writing',()=>fixture(async({call,root})=>{
 const path=join(root,'fixtures/templates/example.xml'), before=await readFile(path);
 const wrong=[
  ['<html>\n<body></html>','xml-syntax',{line:2,column:7}],
  ['<widget/>','incomplete-document',null],
  ['<html></html><html></html>','incomplete-document',null],
  ['instructions\n<html></html>','incomplete-document',null],
 ];
 for(const [xml,category,where] of wrong)for(const endpoint of ['analyze','import']){
  const response=await call('/__studio/api/template/'+endpoint,'POST',{xml});
  assert.equal(response.status,400);
  const result=await response.json();assert.equal(result.issue.category,category);
  if(where)assert.deepEqual(result.issue.location,where);
 }
 assert.deepEqual(await readFile(path),before);
}));
