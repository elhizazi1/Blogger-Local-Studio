import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';

test('Blogger skin groups are declarations, not browser CSS', () => {
  const html = renderTemplate('<html><head><b:skin><![CDATA[<Group description="Text"><Variable name="ink" value="#123456"/><Variable name="space" value="20px"/></Group>.a{color:$(ink);margin:$(space)}]]></b:skin></head></html>', {});
  assert.match(html, /color:#123456;margin:20px/);
  assert.doesNotMatch(html, /<Group|<Variable|\$\(ink\)/);
});

test('Blogger derived color channels and numeric CSS expressions are resolved', () => {
  const html = renderTemplate('<html><b:skin><![CDATA[<Variable name="ink" value="#123456"/><Variable name="width" value="200px"/>.a{color:rgba($(ink.red),$(ink.green),$(ink.blue),0.5);width:$(width * 2)}]]></b:skin></html>', {});
  assert.match(html, /rgba\(18,52,86,0\.5\)/);
  assert.match(html, /width:calc\(200px \* 2\)/);
});

test('startSide/endSide follow the blog language direction (both $x and $(x) forms)', () => {
  const skin = '<html><b:skin><![CDATA[<Variable name="startSide" default="left"/><Variable name="endSide" default="right"/>.a{margin-$endSide:8px;float:$(startSide);text-align:$(endSide)}]]></b:skin></html>';
  const ltr = renderTemplate(skin, { blog: { languageDirection: 'ltr' } });
  assert.match(ltr, /margin-right:8px;float:left;text-align:right/);
  const rtl = renderTemplate(skin, { blog: { languageDirection: 'rtl' } });
  assert.match(rtl, /margin-left:8px;float:right;text-align:left/);
  assert.doesNotMatch(rtl, /\$\(?(startSide|endSide)/);
});
