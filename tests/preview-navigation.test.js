import assert from 'node:assert/strict';
import test from 'node:test';
import { preservePreviewNavigation } from '../packages/dev-server/src/preview-navigation.js';
const origin='http://127.0.0.1:4190';
const base=new URL('/?m=1&studioFrame=1&bar=0&irrelevant=skip',origin);
const data={posts:[{url:'/2026/12/post.html'}],pages:[{url:'/p/account.html'}]};
const run=html=>preservePreviewNavigation(html,base,origin,data);
test('authored internal links keep mobile and iframe preview settings',()=>{
  assert.equal(run('<a href="/p/account#form">a</a>'),'<a href="/p/account?m=1&amp;studioFrame=1&amp;bar=0#form">a</a>');
  assert.equal(run("<a href='/search?q=a%20b&amp;m=0#p'>a</a>"),"<a href='/search?q=a%20b&amp;m=0&amp;studioFrame=1&amp;bar=0#p'>a</a>");
  assert.match(run('<a href="/search/label">sections</a>'),/\/search\/label\?m=1/);
  assert.match(run(`<a href="${origin}/2026/12/post.html">post</a>`),/post\.html\?m=1&amp;studioFrame=1&amp;bar=0/);
});
test('resource, view, unknown, external and fragment links stay byte-for-byte unchanged',()=>{
  for(const href of ['#panel','/feeds/posts/default','/p/missing.html','/__studio','https://blog.example.test/p/account.html','//elsewhere.test/p/account','/\\elsewhere.test','/p/account.html?view=x-content-posts','/p/account.html?one=&quot;']){
    const before=`<a href="${href}">x</a>`; assert.equal(run(before),before);
  }
  const before='<a download href="/p/account.html">a</a><script>let a=\'<a href="/p/account.html">\';</script><!-- <a href="/p/account.html"> --><template><a href="/p/account.html"></a></template>';
  assert.equal(run(before),before);
  assert.equal(run('<a title=\'a href="/p/missing.html"\' href="/p/account.html">a</a>'),'<a title=\'a href="/p/missing.html"\' href="/p/account.html?m=1&amp;studioFrame=1&amp;bar=0">a</a>');
});

test('a CLI landing page does not replace the blog home link in a rendered preview',()=>{
  const page=new URL('/posts/hello',origin);
  const html='<a href="/#top">home</a><a href="/?m=1">mobile</a><a href="/__studio">studio</a>';
  assert.equal(preservePreviewNavigation(html,page,origin,{}, {rootWelcome:true}),
    '<a href="/?__bls_preview=1#top">home</a><a href="/?m=1">mobile</a><a href="/__studio">studio</a>');
  assert.equal(preservePreviewNavigation(html,page,origin,{}),html);
});
