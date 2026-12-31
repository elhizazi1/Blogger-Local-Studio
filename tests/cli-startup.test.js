import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {seedProject} from './support.js';

const start=(cwd,port,welcome='1')=>spawn(process.execPath,[resolve('packages/cli/src/index.js'),'start'],{
  cwd,env:{...process.env,HOME:cwd,PORT:String(port),BLS_OFFLINE:'1',BLS_WELCOME:welcome},stdio:['ignore','pipe','pipe']
});
const exited=async child=>{
  const output=[];
  child.stdout.on('data',x=>output.push(String(x)));child.stderr.on('data',x=>output.push(String(x)));
  const [code]=await once(child,'close');
  return {code,output:output.join('')};
};
test('CLI handles a busy loopback port and suggests a different port without crashing', {timeout:5000},async()=>{
  const cwd=await mkdtemp(join(tmpdir(),'bls-port-'));
  const occupied=createServer();
  try{
    await seedProject('.',cwd);
    occupied.listen(0,'127.0.0.1');await once(occupied,'listening');
    const port=occupied.address().port;
    const result=await exited(start(cwd,port));
    assert.equal(result.code,1);
    assert.match(result.output,new RegExp('Port '+port+' is already in use'));
    assert.match(result.output,/PORT=418[01] npm start/);
    assert.doesNotMatch(result.output,/Unhandled|at Server\.|node:events/);
    assert.doesNotMatch(result.output,/Ready in|Welcome :/);
    assert.ok(occupied.listening);
  }finally{
    occupied.close();
    await rm(cwd,{recursive:true,force:true});
  }
});
test('CLI rejects invalid ports and reports the actual bound address when using port 0', {timeout:7000},async()=>{
  const cwd=await mkdtemp(join(tmpdir(),'bls-cli-'));
  let child,closed;
  try{
    await seedProject('.',cwd);
    const invalid=await exited(start(cwd,'-1'));
    assert.equal(invalid.code,1);
    assert.match(invalid.output,/Invalid PORT/);
    child=start(cwd,0);closed=once(child,'close');
    let output='',url;
    for await(const chunk of child.stdout){
      output+=chunk;
      url=output.match(/Studio\s*:\s*(http:\/\/127\.0\.0\.1:[1-9]\d*\/__studio)/)?.[1];
      if(url)break;
    }
    assert.ok(url,output);
    const health=await fetch(new URL('/health',url));
    assert.equal(health.status,200);
    assert.ok((await health.json()).ok);
    const base = new URL(url).origin;
    const welcome = await fetch(base);
    const html = await welcome.text();
    assert.equal(welcome.status,200);
    assert.equal(welcome.headers.get('cache-control'),'no-store');
    assert.match(html,/<html lang="ar" dir="rtl">/);
    assert.match(html,/المحرّك خدام محلياً/);
    assert.match(html,/دون اتصال/);
    assert.match(html,/id="open-studio"[^>]+href="\/__studio"/);
    assert.ok(output.includes(`Welcome : ${base}/`));
    assert.match(output,/Ready in \d+ ms/);
    const bannerVersion=output.match(/Blogger Local Studio (\S+) · Ready/)?.[1];
    assert.ok(bannerVersion && html.includes(`v${bannerVersion}<`));
    assert.ok(output.includes(`Preview : ${base}/?__bls_preview=1`));
    const english=await fetch(base+'/__welcome?lang=en').then(r=>r.text());
    assert.match(english,/<html lang="en" dir="ltr">/);
    assert.match(english,/Engine running locally/);
    const head=await fetch(base,{method:'HEAD'});
    assert.equal(head.status,200);
    assert.equal(await head.text(),'');
    assert.equal((await fetch(base,{method:'POST'})).status,405);
    const preview=await fetch(base+'/?__bls_preview=1').then(r=>r.text());
    assert.doesNotMatch(preview,/id="open-studio"/);
    assert.match(preview, /id="header-wrap"/);
    assert.doesNotMatch(await fetch(base+'/?m=1').then(r=>r.text()),/id="open-studio"/);
    assert.doesNotMatch(await fetch(base+'/?studioFrame=1').then(r=>r.text()),/id="open-studio"/);
    assert.equal((await fetch(base+'/__studio')).status,200);
    assert.equal((await fetch(base+'/feeds/posts/default?alt=json')).status,200);
  }finally{
    if(child){child.kill();await closed;}
    await rm(cwd,{recursive:true,force:true});
  }
});

test('BLS_WELCOME=0 keeps the preview at the root and leaves the separate welcome available', {timeout:7000},async()=>{
  const cwd=await mkdtemp(join(tmpdir(),'bls-cli-optout-'));
  let child,closed;
  try{
    await seedProject('.',cwd);
    child=start(cwd,0,'0');closed=once(child,'close');
    let output='',base;
    for await(const chunk of child.stdout){
      output+=chunk;
      base=output.match(/Studio\s*:\s*(http:\/\/127\.0\.0\.1:[1-9]\d*)\/__studio/)?.[1];
      if(base)break;
    }
    assert.ok(base,output);
    assert.ok(output.includes(`Welcome : ${base}/__welcome`));
    assert.ok(output.includes(`Preview : ${base}/\n`));
    assert.doesNotMatch(await fetch(base).then(r=>r.text()),/id="open-studio"/);
    assert.match(await fetch(base+'/__welcome').then(r=>r.text()),/id="open-studio"/);
  }finally{
    if(child){child.kill();await closed;}
    await rm(cwd,{recursive:true,force:true});
  }
});
