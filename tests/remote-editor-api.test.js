import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { startServer } from '../packages/dev-server/src/index.js';
import { listBlogLabels, listPosts, createPost, saveBloggerConfig, saveBloggerTokens, clearBloggerTokens } from '../packages/blogger-api/src/index.js';

const jsonRes=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const basePath='/__studio/api/blogger/';
const googlePrefix='/blogger/v3/blogs/123/';
const datePast='2020-06-01T09:15:00.000Z';

test('timeouts distinguish safe read retries from uncertain remote writes',async()=>{
  const fetchImpl=async()=>{throw new DOMException('timed out','TimeoutError');};
  await assert.rejects(listPosts({blogId:'123',accessToken:'fake',fetchImpl}),e=>e.status===504&&/Please retry/.test(e.message)&&!/may have completed/.test(e.message));
  await assert.rejects(createPost({blogId:'123',accessToken:'fake',post:{title:'Draft'},isDraft:true,fetchImpl}),e=>e.status===504&&/may have completed/.test(e.message)&&/Refresh the remote list/.test(e.message));
  await assert.rejects(createPost({blogId:'123',accessToken:'fake',post:{title:'Draft'},isDraft:true,fetchImpl:async()=>new Response('not JSON')}),e=>e.status===502&&/may have completed/.test(e.message));
  await assert.rejects(createPost({blogId:'123',accessToken:'fake',post:{title:'Draft'},isDraft:true,fetchImpl:async()=>jsonRes({error:{message:'Backend unavailable'}},503)}),e=>e.status===503&&/may have completed/.test(e.message));
});

async function fixture(){
  const root=await mkdtemp(join(tmpdir(),'bls-remote-editor-'));
  await mkdir(join(root,'fixtures/defaults'),{recursive:true});
  await mkdir(join(root,'apps/dashboard'),{recursive:true});
  await copyFile(resolve('fixtures/defaults/blog.json'),join(root,'fixtures/defaults/blog.json'));
  await copyFile(resolve('fixtures/defaults/theme.xml'),join(root,'fixtures/defaults/theme.xml'));
  await writeFile(join(root,'apps/dashboard/index.html'),'<h1>Studio</h1>');
  await saveBloggerTokens(join(root,'.bls-auth'),{access_token:'fake-editor-token',expires_in:3600});
  return root;
}

test('label suggestions use bounded lightweight Google pagination with truthful completeness',async()=>{
  const calls=[];
  const fetchImpl=async(raw,init)=>{
    const url=new URL(raw);calls.push(url);
    assert.equal(url.pathname,googlePrefix+'posts');
    assert.equal(init.headers.Authorization,'Bearer fake');
    assert.equal(url.searchParams.get('fetchBodies'),'false');
    assert.equal(url.searchParams.get('fetchImages'),'false');
    assert.equal(url.searchParams.get('fields'),'items(labels),nextPageToken');
    if(url.searchParams.get('pageToken')==='next')return jsonRes({items:[{labels:['Tech','مقالة']},{labels:['News']}]});
    return jsonRes({items:[{labels:['Tech','News']},{}],nextPageToken:'next'});
  };
  const full=await listBlogLabels({blogId:'123',accessToken:'fake',fetchImpl});
  assert.deepEqual(new Set(full.labels),new Set(['Tech','News','مقالة']));
  assert.equal(full.complete,true);assert.equal(calls.length,2);
  const partial=await listBlogLabels({blogId:'123',accessToken:'fake',maxPages:1,fetchImpl});
  assert.equal(partial.complete,false);assert.equal(partial.labels.length,2);
  let loops=0;
  const cyclic=await listBlogLabels({blogId:'123',accessToken:'fake',fetchImpl:async()=>{loops++;return jsonRes({items:[{labels:['Tech']}],nextPageToken:'same'});}});
  assert.deepEqual(cyclic,{labels:['Tech'],complete:false});assert.equal(loops,2);
  let cap=0;
  const bounded=await listBlogLabels({blogId:'123',accessToken:'fake',maxPages:999,fetchImpl:async()=>jsonRes({items:[{labels:['Tech']}],nextPageToken:'page'+(++cap)})});
  assert.equal(cap,5);assert.equal(bounded.complete,false);
  let failures=0;
  const recovered=await listBlogLabels({blogId:'123',accessToken:'fake',fetchImpl:async()=>++failures===1?jsonRes({items:[{labels:['Tech']}],nextPageToken:'n'}):jsonRes({error:{message:'rate limited'}},429)});
  assert.deepEqual(recovered,{labels:['Tech'],complete:false});
  await assert.rejects(listBlogLabels({blogId:'123',accessToken:'fake',fetchImpl:async()=>jsonRes({error:{message:'forbidden'}},403)}),/forbidden/);
});

test('remote editor routes validate official fields, patch edits, and use explicit draft actions',async()=>{
  const root=await fixture(),nativeFetch=globalThis.fetch,calls=[];
  let server;
  try{
    globalThis.fetch=async(raw,init)=>{
      const url=new URL(raw);
      if(url.hostname==='127.0.0.1')return nativeFetch(raw,init);
      assert.equal(url.hostname,'www.googleapis.com','only mocked official Google calls allowed');
      const body=init.body===undefined?undefined:JSON.parse(init.body);
      calls.push({url,method:init.method,body,authorization:init.headers.Authorization});
      if(init.method==='GET')return jsonRes({items:[{id:'456',labels:['News']}]});
      return jsonRes({id:'456',status:'DRAFT',...body});
    };
    // The OAuth token wins over a configured optional public-read API key.
    await saveBloggerConfig(join(root,'.bls-auth'),{clientId:'fake-client',apiKey:'fake-read-key'});
    server=await startServer({root,port:0,offline:false,warmAssets:false});
    const base='http://127.0.0.1:'+server.server.address().port+basePath;
    const local=(path,method='GET',body)=>nativeFetch(base+path,{method,...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
    const location={name:'Casablanca',lat:33.5731,lng:-7.5898};
    const payload={title:' Introduction ',body:'<h2>Hello</h2>',labels:[' News ','Tech','News'],published:datePast,location,readerComments:'DONT_ALLOW_SHOW_EXISTING',description:'not a Blogger API field',url:'/fake.html'};
    const created=await local('blogs/123/posts','POST',payload);
    assert.equal(created.status,201);
    assert.equal(calls.at(-1).method,'POST');assert.equal(calls.at(-1).url.searchParams.get('isDraft'),'true');
    assert.deepEqual(calls.at(-1).body,{kind:'blogger#post',title:'Introduction',content:'<h2>Hello</h2>',labels:['News','Tech'],published:datePast,location,readerComments:'DONT_ALLOW_SHOW_EXISTING'});
    assert.equal((await local('blogs/123/posts','POST',{title:'Live',body:'',isDraft:false})).status,201);
    assert.equal(calls.at(-1).url.searchParams.get('isDraft'),'false');
    assert.equal((await local('blogs/123/posts/456','PUT',{title:'Updated',body:'',labels:[],location:null})).status,200);
    assert.equal(calls.at(-1).method,'PATCH');assert.deepEqual(calls.at(-1).body,{title:'Updated',content:'',labels:[],location:null});
    assert.equal((await local('blogs/123/posts/456','PUT',{title:'Another',readerComments:'ALLOW'})).status,200);
    assert.deepEqual(calls.at(-1).body,{title:'Another',readerComments:'ALLOW'});
    assert.equal((await local('blogs/123/posts/456','PUT',{labels:['Single']})).status,200);
    assert.deepEqual(calls.at(-1).body,{labels:['Single']});
    const future=new Date(Date.now()+24*60*60*1000).toISOString();
    assert.equal((await local('blogs/123/posts/456/publish','POST',{publishDate:future})).status,200);
    assert.equal(calls.at(-1).url.pathname,googlePrefix+'posts/456/publish');
    assert.equal(calls.at(-1).url.searchParams.get('publishDate'),future);assert.equal(calls.at(-1).body,undefined);
    assert.equal((await local('blogs/123/posts/456/publish','POST',{})).status,200);
    assert.equal(calls.at(-1).url.searchParams.has('publishDate'),false);
    assert.equal((await local('blogs/123/posts/456/publish','POST')).status,200);
    assert.equal((await local('blogs/123/posts/456/revert','POST',{})).status,200);
    assert.equal(calls.at(-1).url.pathname,googlePrefix+'posts/456/revert');

    assert.equal((await local('blogs/123/pages','POST',{title:'About',body:'<p>Hi</p>',labels:['irrelevant']})).status,201);
    assert.equal(calls.at(-1).url.searchParams.get('isDraft'),'true');
    assert.deepEqual(calls.at(-1).body,{kind:'blogger#page',title:'About',content:'<p>Hi</p>'});
    assert.equal((await local('blogs/123/pages','POST',{title:'Live page',isDraft:false})).status,201);
    assert.equal(calls.at(-1).url.searchParams.get('isDraft'),'false');
    assert.equal((await local('blogs/123/pages/456','PUT',{title:'About updated',body:'<p>New</p>'})).status,200);
    assert.equal(calls.at(-1).method,'PATCH');assert.deepEqual(calls.at(-1).body,{title:'About updated',content:'<p>New</p>'});
    assert.equal((await local('blogs/123/pages/456/publish','POST',{})).status,200);
    assert.equal(calls.at(-1).url.pathname,googlePrefix+'pages/456/publish');
    assert.equal((await local('blogs/123/pages/456/revert','POST',{})).status,200);
    assert.equal(calls.at(-1).url.pathname,googlePrefix+'pages/456/revert');
    assert.equal((await local('blogs/123/posts?pageToken=next')).status,200);
    assert.deepEqual(calls.at(-1).url.searchParams.getAll('status'),['LIVE','DRAFT','SCHEDULED']);
    assert.equal(calls.at(-1).authorization,'Bearer fake-editor-token');
    assert.equal(calls.at(-1).url.searchParams.has('key'),false);
    assert.equal(calls.at(-1).url.searchParams.get('pageToken'),'next');
    assert.equal((await local('blogs/123/pages?status=draft')).status,200);
    assert.deepEqual(calls.at(-1).url.searchParams.getAll('status'),['DRAFT']);

    const beforeInvalid=calls.length;
    const invalid=[
      {title:'bad date',published:'2020-02-31T12:00:00Z'},
      {title:'future create',published:future},
      {title:'bad location',location:{lat:91,lng:0}},
      {title:'bad location',location:{lat:10,lng:'3'}},
      {title:'bad label',labels:['']},
      {title:'bad label',labels:['Good',{}]},
      {title:'too many labels',labels:Array.from({length:21},(_,i)=>String(i))},
      {title:'bad comments',readerComments:'INVALID'},
      {title:'bad body',body:{}},{title:'bad draft',isDraft:'false'},
    ];
    for(const input of invalid)assert.equal((await local('blogs/123/posts','POST',input)).status,400,JSON.stringify(input));
    assert.equal((await local('blogs/123/posts/456/publish','POST',{publishDate:datePast})).status,400);
    assert.equal((await local('blogs/123/posts/456/publish','POST',{publishDate:''})).status,400);
    assert.equal((await local('blogs/123/posts/456/publish','POST',{scheduledDate:future})).status,400);
    assert.equal((await nativeFetch(base+'blogs/123/posts/456/publish',{method:'POST',headers:{'Content-Type':'application/json'},body:'{broken'})).status,400);
    assert.equal((await local('blogs/123/pages/456','PUT',{})).status,400);
    assert.equal(calls.length,beforeInvalid,'invalid input must not trigger Google writes');
  } finally{globalThis.fetch=nativeFetch;server?.close();await rm(root,{recursive:true,force:true});}
});

test('suggestion route is authenticated, account-scoped, cached, and invalidated on post edits',async()=>{
  const root=await fixture(),nativeFetch=globalThis.fetch;
  let calls=0,server;
  try{
    globalThis.fetch=async(raw,init)=>{
      const url=new URL(raw);
      if(url.hostname==='127.0.0.1')return nativeFetch(raw,init);
      assert.equal(url.hostname,'www.googleapis.com');
      if(init.method==='GET'){
        calls++;
        const label=init.headers.Authorization==='Bearer another'?'Other account':'Initial';
        return jsonRes({items:[{labels:[label]}]});
      }
      return jsonRes({id:'456'});
    };
    server=await startServer({root,port:0,offline:false,warmAssets:false});
    const base='http://127.0.0.1:'+server.server.address().port+basePath;
    const route=base+'blogs/123/labels';
    const load=()=>nativeFetch(route).then(r=>r.json());
    assert.deepEqual(await Promise.all([load(),load()]),[{labels:['Initial'],complete:true},{labels:['Initial'],complete:true}]);
    assert.equal(calls,1);
    assert.equal((await nativeFetch(route,{headers:{Origin:'null'}})).status,403);assert.equal(calls,1);
    const edit=await nativeFetch(base+'blogs/123/posts/456',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({labels:[]})});
    assert.equal(edit.status,200);assert.deepEqual(await load(),{labels:['Initial'],complete:true});assert.equal(calls,2);
    await saveBloggerTokens(join(root,'.bls-auth'),{access_token:'another',expires_in:3600});
    assert.deepEqual(await load(),{labels:['Other account'],complete:true});assert.equal(calls,3);
    await clearBloggerTokens(join(root,'.bls-auth'));
    assert.notEqual((await nativeFetch(route)).status,200);assert.equal(calls,3);
  }finally{globalThis.fetch=nativeFetch;server?.close();await rm(root,{recursive:true,force:true});}
});
