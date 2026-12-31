import test from 'node:test';
import assert from 'node:assert/strict';
import {previewInteractions} from '../packages/dev-server/src/preview-interactions.js';

test('hosted translation retains native controls, shows configured languages as non-interactive text, and waits for late success',()=>{
 const source=previewInteractions.toString();
 assert.match(source,/button\[data-code\]/);
 assert.match(source,/Intl\.DisplayNames/);
 assert.match(source,/createElement\('li'\)/);
 assert.match(source,/if\(initSucceeded\(\)\)\{clear\(\);return;\}/);
 assert.match(source,/45000/);
 assert.match(source,/MutationObserver\(showState\)/);
 assert.doesNotMatch(source,/allow-same-origin|translateHtml|apiKey/);
});

test('a blocked native translation frame is diagnosed without changing the security policy',()=>{
 const source=previewInteractions.toString();
 assert.match(source,/securitypolicyviolation/);
 assert.match(source,/event\.effectiveDirective!=='frame-src'/);
 assert.match(source,/translated-ltr/);
 assert.match(source,/Google needs a frame blocked by preview isolation/);
});
