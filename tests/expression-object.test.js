import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate} from '../packages/expression-engine/src/index.js';
test('Blogger object expression with nested values',()=>{
  const obj=evaluate('{ status: (data:vars.active == true), nested: { count: data:vars.count }, label: "ready" }',{vars:{active:true,count:3}});
  assert.deepEqual({...obj,nested:{...obj.nested}},{status:true,nested:{count:3},label:'ready'});
});
test('object expression cannot inject prototype keys',()=>{
  assert.throws(()=>evaluate('{ __proto__: data:value }',{value:1}),/Unsafe object key/);
  assert.equal({}.polluted,undefined);
});
test('malformed object expressions fail',()=>{
  assert.throws(()=>evaluate('{ status: true'),/Missing/);
  assert.throws(()=>evaluate('{ status: true, other }'),/Missing object key colon/);
});
