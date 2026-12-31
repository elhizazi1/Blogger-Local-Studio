import test from 'node:test';
import assert from 'node:assert/strict';
import {renderTemplate} from '../packages/blogger-runtime/src/index.js';

test('in-list evaluated inert structural markup is rendered, but active or out-of-list HTML remains text',()=>{
  const xml=`<ul><b:eval expr='data:open'/><a>Category</a><b:eval expr='data:close'/><b:eval expr='data:unsafe'/></ul><p><b:eval expr='data:open'/></p>`;
  const html=renderTemplate(xml,{open:"<li class='sub-menu'>",close:'</li>',unsafe:"<li onclick='oops()'><script>bad()</script>"});
  assert.match(html,/<ul><li class='sub-menu'><a>Category<\/a><\/li>/);
  assert.doesNotMatch(html,/<script>|<li onclick/);
  assert.match(html,/<p>&lt;li/);
});
