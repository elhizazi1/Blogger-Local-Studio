import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';

test('widget main data variable resolves to widget-specific data', () => {
  const xml = '<b:widget id="Blog1" type="Blog"><b:includable id="main" var="data"><h2><data:data.title/></h2><b:include name="summary" data="data:data"/></b:includable><b:includable id="summary" var="entry"><span><data:entry.title/></span></b:includable></b:widget>';
  assert.equal(renderTemplate(xml, { widgets: { Blog1: { title: 'Local posts' } } }), '<h2>Local posts</h2><span>Local posts</span>');
});
test('widget data is isolated across widgets', () => {
  const xml = '<main><b:widget id="A"><b:includable id="main"><data:data.title/></b:includable></b:widget><b:widget id="B"><b:includable id="main"><data:data.title/></b:includable></b:widget></main>';
  assert.equal(renderTemplate(xml, { widgets: { A: { title: 'One' }, B: { title: 'Two' } } }), '<main>OneTwo</main>');
});
test('b:loop index attribute exposes a scoped index', () => {
  const xml = '<ul><b:loop values="data:posts" var="post" index="i"><li><data:i/>:<data:post.title/></li></b:loop></ul>';
  assert.equal(renderTemplate(xml, { posts: [{ title: 'A' }, { title: 'B' }] }), '<ul><li>0:A</li><li>1:B</li></ul>');
});
