import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../packages/expression-engine/src/index.js';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';

test('Blogger set membership and negated membership', () => {
 assert.equal(evaluate('data:placement in {"REPLACE", "BEFORE_DESCRIPTION"}', {placement:'REPLACE'}), true);
 assert.equal(evaluate('data:placement not in {"REPLACE", "BEFORE_DESCRIPTION"}', {placement:'BEHIND'}), true);
});
test('Blogger collection lambda operators count, filter and map', () => {
 const scope = {widgets:{AdSense:[{sectionId:'ads'},{sectionId:'mobile'}]}};
 assert.equal(evaluate('data:widgets.AdSense count (w => w.sectionId != "ads")',scope),1);
 assert.deepEqual(evaluate('data:widgets.AdSense filter (w => w.sectionId != "ads") map (w => w.sectionId)',scope),['mobile']);
});
test('preview safely replaces platform inherited include and disables scripts', () => {
 const xml = `<b:defaultmarkups><b:defaultmarkup type="Header"><b:includable id="image"><b:include name="super.image"/></b:includable></b:defaultmarkup></b:defaultmarkups><b:widget id="Header1" type="Header"><b:includable id="main"><b:include name="image"/></b:includable></b:widget><script src="https://example.com/tracker.js"/><b:template-script name="tracking"/><b:message name="messages.poweredByBlogger"/>`;
 const html = renderTemplate(xml,{});
 assert.match(html,/Powered by Blogger/);
 assert.doesNotMatch(html,/tracker.js|<script/);
});
