import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, ExpressionSyntaxError } from '../packages/expression-engine/src/index.js';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
test('conditional syntax errors carry original expression and offset', () => {
  assert.throws(() => evaluate('data:ok ? 1', {ok:true}), error => {
    assert.ok(error instanceof ExpressionSyntaxError);
    assert.equal(error.expression, 'data:ok ? 1');
    assert.equal(error.code, 'EXPRESSION_SYNTAX');
    assert.ok(Number.isInteger(error.offset));
    return true;
  });
});
test('runtime errors identify XML element line and column', () => {
  const xml = '<html>\n<b:eval expr="data:ok ? 1"/>\n</html>';
  assert.throws(() => renderTemplate(xml, {ok:true}), error => {
    assert.equal(error.templateLocation.element, 'b:eval');
    assert.equal(error.templateLocation.line, 2);
    assert.equal(error.expression, 'data:ok ? 1');
    return true;
  });
});
test('valid nested ternary and object expressions still work', () => {
  assert.deepEqual({...evaluate('{x: data:a ? 1 : 2, y: [true, false]}', {a:false})}, {x:2,y:[true,false]});
});
