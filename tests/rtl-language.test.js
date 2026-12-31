import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createPageScope } from '../packages/mock-data/src/index.js';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';

const db = language => ({ blog: { title: 'T', description: 'D', url: 'http://localhost:4173', language }, posts: [], comments: [] });

test('RTL language codes are detected in every common spelling', () => {
  for (const code of ['ar', 'ar-MA', 'ar_MA', 'AR', 'fa', 'he', 'iw', 'ur', 'ckb'])
    assert.equal(createPageScope(db(code), '/').blog.languageDirection, 'rtl', code);
  for (const code of ['en', 'en-US', 'fr', 'arn', 'es'])
    assert.equal(createPageScope(db(code), '/').blog.languageDirection, 'ltr', code);
});

test('real Blogger theme: logical sides flip when the blog language is Arabic', () => {
  const target = existsSync(new URL('../fixtures/reference/indie.xml', import.meta.url))
    ? new URL('../fixtures/reference/indie.xml', import.meta.url)
    : new URL('../fixtures/reference/mit-v3-reference.xml', import.meta.url);
  const xml = readFileSync(target, 'utf8');
  const style = html => html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const ltr = renderTemplate(xml, createPageScope(db('en'), '/'), { lenient: true, diagnostics: [] });
  const rtl = renderTemplate(xml, createPageScope(db('ar'), '/'), { lenient: true, diagnostics: [] });
  assert.match(rtl, /<html[^>]*dir="rtl"/);
  assert.doesNotMatch(style(rtl), /\$\(?(startSide|endSide)/);
  assert.doesNotMatch(style(ltr), /\$\(?(startSide|endSide)/);
  assert.notEqual(style(ltr), style(rtl));
  // The sidebar's `margin-$startSide:60px` must land on the right edge in RTL.
  assert.match(style(ltr), /margin-left:60px/);
  assert.match(style(rtl), /margin-right:60px/);
});
