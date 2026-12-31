import test from 'node:test';
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
import {parseXml} from '../packages/xml-parser/src/index.js';
import {renderTemplate} from '../packages/blogger-runtime/src/index.js';

test('hybrid templates understand semicolon-terminated HTML named entities, including multi-codepoint entities', () => {
  const xml='<p title="Copyright &copy; &amp; review">&nbsp;&NotEqualTilde; &amp;copy; &#X1F319;</p>';
  assert.equal(renderTemplate(xml,{}), '<p title="Copyright © &amp; review">\u00a0\u2242\u0338 &amp;copy; 🌙</p>');
  assert.throws(()=>parseXml('<p>&somethingInvented;</p>'), /Unsupported XML entity.*1:4/);
  assert.throws(()=>parseXml('<p>&constructor;</p>'), /Unsupported XML entity/);
  assert.throws(()=>parseXml('<p>&#xD800;</p>'), /Unsupported XML entity/);
});

test('Blogger directives still execute inside inline JavaScript and CSS with raw comparison operators', () => {
  const xml=`<html><head><style>b::before {content:"<em>&copy;</em>"}<b:if cond="data:on">b{color:red}</b:if></style></head><body>
  <b:tag name="script">
    let out = '';
    for(let n=0;n<2 && n < 4;n++) out += '<em>' + n + '</em>';
    <b:if cond="data:on">globalThis.result = out;</b:if>
  </b:tag>
  </body></html>`;
  const h=renderTemplate(xml,{on:true}), code=h.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  const context={}; new Script(code).runInNewContext(context);
  assert.equal(context.result,'<em>0</em><em>1</em>');
  assert.match(h,/<style>b::before \{content:"<em>&copy;<\/em>"\}b\{color:red\}<\/style>/);
  assert.doesNotMatch(h,/<b:(?:if|tag)/);
});

test('escaped closing text cannot terminate style or script early and external script policy applies to uppercase tags', () => {
  const xml=`<style><![CDATA[x::after{content:"</style><button>"}]]></style><script>globalThis.x = "&lt;/script&gt;";</script>
  <SCRIPT SRC="https://example.com/unknown.js"/>`;
  const h=renderTemplate(xml,{});
  assert.match(h,/<style>.*<\\\/style>.*<\/style>/s);
  assert.match(h,/<script>.*<\\\/script>.*<\/script>/s);
  assert.doesNotMatch(h,/unknown\.js/);
  assert.throws(()=>parseXml('<!DOCTYPE a [<!ENTITY example SYSTEM "file:///tmp/example">]><a/>'), /DTD/);
});
