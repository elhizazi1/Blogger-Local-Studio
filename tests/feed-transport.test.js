import test from 'node:test';
import assert from 'node:assert/strict';
import { installFeedTransport } from '../packages/dev-server/src/feed-transport.js';

test('only same-preview read-only Blogger JSON requests get HTTP normalization', async()=>{
  const calls=[];
  class XHR {open(...args){calls.push(args);}}
  const preview={location:new URL('http://127.0.0.1:4173/posts/live-preview'),URL,Request,XMLHttpRequest:XHR,
    fetch(...args){calls.push(args);return Promise.resolve(args[0]);}};
  installFeedTransport(preview);
  const root='https://127.0.0.1:4173';
  const feed='/feeds/posts/default/-/Preview?alt=json&redirect=false&start-index=1&max-results=6';
  await preview.fetch(root+feed);
  assert.equal(calls.pop()[0],'http://127.0.0.1:4173'+feed);
  new preview.XMLHttpRequest().open('GET',root+feed,true);
  assert.deepEqual(calls.pop(),['GET','http://127.0.0.1:4173'+feed,true]);
  const request=new Request(root+feed,{headers:{Accept:'application/json'},credentials:'omit'});
  await preview.fetch(request);
  const mapped=calls.pop()[0];
  assert.equal(mapped.url,'http://127.0.0.1:4173'+feed);
  assert.equal(mapped.headers.get('Accept'),'application/json');
  assert.equal(mapped.credentials,'omit');
  for (const target of [
    'https://localhost:4173'+feed,
    'https://127.0.0.1:4444'+feed,
    'https://wrong.example'+feed,
    'https://foo@127.0.0.1:4173'+feed,
    root+'/__studio/api/blog',
    root+'/feeds/posts/default?alt=json-in-script&callback=garen',
    root+'/feeds/posts/default?alt=json&alt=json-in-script'
  ]){
    await preview.fetch(target);
    assert.equal(calls.pop()[0],target);
  }
  await preview.fetch(root+feed,{method:'POST'});
  assert.equal(calls.pop()[0],root+feed);
});

test('the iframe token is attached only to mapped local JSON feeds',async()=>{
 const seen=[];
 const preview={location:new URL('http://localhost:4173/?studioFrame=1'), URL, Request,
  fetch(...args){seen.push(args[0]);return Promise.resolve();}};
 installFeedTransport(preview,'example-token');
 await preview.fetch('/feeds/posts/default/-/Preview?alt=json');
 assert.equal(new URL(seen.pop()).searchParams.get('__bls_feed'),'example-token');
 await preview.fetch('https://www.blogger.com/feeds/99/pages/default/1?alt=json-in-script&callback=garen');
 assert.doesNotMatch(seen.pop(),/example-token/);
 await preview.fetch('/__studio/api/theme');
 assert.equal(seen.pop(),'/__studio/api/theme');
});

test('opaque local preview maps legacy jQuery JSONP feed reads without opening other endpoints',()=>{
 const calls=[];class XHR{open(...args){calls.push(args)}setRequestHeader(...args){calls.push(args)}}
 const preview={location:new URL('http://127.0.0.1:4173/'),URL,Request,XMLHttpRequest:XHR};
 installFeedTransport(preview,'example-token');
 const xhr=new XHR();
 xhr.open('GET','http://127.0.0.1:4173//feeds/posts/default?alt=json&callback=jQuery37012345_12345');
 const mapped=new URL(calls.pop()[1]);assert.equal(mapped.pathname,'/feeds/posts/default');assert.equal(mapped.searchParams.get('alt'),'json-in-script');assert.equal(mapped.searchParams.get('__bls_feed'),'example-token');
 xhr.setRequestHeader('X-Requested-With','XMLHttpRequest');assert.equal(calls.length,0);
 for(const path of ['/feeds/posts/default?alt=json&callback=bad','/feeds/posts/default?alt=json&callback=jQuery1_2&callback=jQuery3_4','/__studio/api/data?alt=json&callback=jQuery1_2']){
  xhr.open('GET','http://127.0.0.1:4173'+path);assert.equal(calls.pop()[1],'http://127.0.0.1:4173'+path);
 }
});
