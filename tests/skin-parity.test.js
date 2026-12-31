import test from 'node:test';
import assert from 'node:assert/strict';
import {renderTemplate} from '../packages/blogger-runtime/src/index.js';

test('Blogger-documented legacy b:skin wrapping a style keeps its CSS and font declaration',()=>{
  const xml = `<html><head><b:skin><style type="text/css">/* <Variable name="ink" type="color" default="#125532"/> <Variable name="headfont" type="font" default="italic bold 18px Arial"/> */ .sample {color:$ink; font:$headfont}</style></b:skin></head><body><p class="sample">Theme</p></body></html>`;
  const rendered=renderTemplate(xml,{});
  assert.match(rendered,/\.sample \{color:#125532; font:italic bold 18px Arial\}/);
  assert.equal([...rendered.matchAll(/<style>/g)].length,1);
  assert.doesNotMatch(rendered,/<Variable|\$ink|\$headfont/);
});

test('skin declarations outside CDATA resolve aliases consistently for CSS and Blogger expressions',()=>{
  const xml = `<html><head><b:skin><Group description="Colors"><Variable name="accent.color" default="#125532"/><Variable name="alias.color" default="$(accent.color)"/></Group>.sample { color:$(alias.color) }</b:skin></head><body><b:if cond="data:skin.vars.alias_color == &quot;#125532&quot;"><p class="sample">Styled</p></b:if></body></html>`;
  const rendered=renderTemplate(xml,{});
  assert.match(rendered,/color:#125532/);
  assert.match(rendered,/<p class="sample">Styled<\/p>/);
});
test('a circular skin field cannot drop independent CSS or visible HTML',()=>{
  const xml = `<html><head><b:skin><![CDATA[/* <Variable name="accent" value="#125532"/><Variable name="cyclic" size="$(size)" value="$(size)"/> */ .one {margin:$(cyclic)} .two {color:$(accent)}]]></b:skin></head><body><p class="two">Present</p></body></html>`;
  const rendered=renderTemplate(xml,{});
  assert.match(rendered,/\.two \{color:#125532\}/);
  assert.match(rendered,/<p class="two">Present<\/p>/);
});

test('a font family derived from shorthand does not include the line-height segment',()=>{
  const xml = `<b:skin><![CDATA[/* <Variable name="headline" default="italic bold 18px/1.5 Arial, sans-serif"/> */ .x{font-family:$(headline.family);font-size:$(headline.size)}]]></b:skin>`;
  assert.match(renderTemplate(xml,{}),/font-family:Arial, sans-serif;font-size:18px/);
});
