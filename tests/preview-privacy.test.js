import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate} from '../packages/expression-engine/src/index.js';
import {renderTemplate} from '../packages/blogger-runtime/src/index.js';
test('any lambda evaluates widget metadata without loading ads', () => {
  const scope={widgets:{AdSense:[{sectionId:'ads'}]}};
  assert.equal(evaluate('data:widgets.AdSense any (w => w.sectionId == "ads")',scope),true);
  assert.equal(evaluate('data:widgets.AdSense any (w => w.sectionId == "other")',scope),false);
});
test('advertising widgets are suppressed and optionally replaced',()=>{
  const xml='<html><b:widget id="AdSense1" type="AdSense"><b:includable id="main"><script>track()</script></b:includable></b:widget></html>';
  assert.doesNotMatch(renderTemplate(xml,{}),/Ad placeholder|track\(/);
  assert.match(renderTemplate(xml,{}, {showAdPlaceholders:true}),/Ad placeholder/);
});
test('scripts and tracking include never appear in preview',()=>{
  const xml='<html><script src="https://example.org/tracker.js">track()</script><b:template-script src="https://example.org/a.js"/><b:include name="google-analytics"/></html>';
  assert.doesNotMatch(renderTemplate(xml,{}),/tracker|track\(|template-script|google-analytics/);
});
