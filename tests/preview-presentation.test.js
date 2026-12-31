import test from 'node:test';
import assert from 'node:assert/strict';
import {renderTemplate} from '../packages/blogger-runtime/src/index.js';
const scope={};
test('theme CSS variables are resolved and styles retained',()=>{
 const html=renderTemplate('<html><head><b:skin><![CDATA[<Variable name="brand" value="#123456"/>body{color:$(brand)}]]></b:skin></head><body/></html>',scope);
 assert.match(html,/body\{color:#123456\}/);assert.doesNotMatch(html,/<Variable/);
});
test('theme inline scripts retained but ad and analytics scripts removed',()=>{
 const html=renderTemplate('<html><script>window.menuReady = true;</script><script src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"/><script>gtag("config","G-TEST")</script></html>',scope);
 assert.match(html,/window.menuReady = true/);assert.doesNotMatch(html,/adsbygoogle|gtag/);
});
