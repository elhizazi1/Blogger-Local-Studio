import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../packages/expression-engine/src/index.js';

test('ternary operator chooses the correct branch', () => {
  assert.equal(evaluate('data:enabled ? 1 : 2', { enabled: true }), 1);
  assert.equal(evaluate('data:enabled ? 1 : 2', { enabled: false }), 2);
});
test('nested ternary expressions are right associative', () => {
  assert.equal(evaluate('false ? 1 : true ? 2 : 3', {}), 2);
  assert.equal(evaluate('true ? false ? 1 : 2 : 3', {}), 2);
});
test('ternary expressions inside object values and arrays', () => {
  const value = evaluate('{ status: (data:vars.count > 1 ? 1 : 2), active: (data:vars.active ? true : false), items: [false ? 3 : 4] }', {vars:{count:3,active:true}});
  assert.deepEqual({...value}, {status:1,active:true,items:[4]});
});
test('conditional branches are evaluated lazily', () => {
  assert.equal(evaluate('true ? 7 : (data:missing.value)', {}), 7);
  assert.equal(evaluate('false and data:missing.value ? 1 : 2', {}), 2);
});
test('unsafe prototype keys remain blocked', () => {
  assert.throws(() => evaluate('true ? 7 : { constructor: 1 }', {}), /Unsafe object key/);
});
test('missing ternary delimiter is rejected', () => {
  assert.throws(() => evaluate('true ? 1', {}), /Missing ternary colon/);
});
