import test from 'node:test';
import assert from 'node:assert/strict';
import {renderTemplate} from '../packages/blogger-runtime/src/index.js';
const icon = paint => '<svg viewBox="0 0 24 24" fill="none"><path d="M0 1L2 3" fill="'+paint+'"/></svg> Section';
const show = paint => renderTemplate('<a><data:link.name/></a>',{link:{name:icon(paint)}});
test('section icons keep their theme variable and safe literal fallback',()=>{
  assert.match(show('var(--key)'), /<path d="M0 1L2 3" fill="var\(--key\)">/);
  assert.match(show('var(--key, #012345)'), /fill="var\(--key, #012345\)"/);
});
test('section icon paint does not allow external resources or declarations',()=>{
  for (const paint of ['url(https://example.com/x)','var(--key, url(https://example.com/x))','var(--key);stroke:red']){
    assert.match(show(paint),/<path d="M0 1L2 3"><\/path>/);
    assert.ok(!show(paint).includes(paint));
  }
});
