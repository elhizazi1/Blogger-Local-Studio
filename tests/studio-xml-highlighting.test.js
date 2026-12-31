import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tokenizeStudioXml,indexStudioXml} from '../apps/modules/studio-extras.js';
import {readFile} from 'node:fs/promises';
const join=tokens=>tokens.map(t=>t.text).join('');
test('XML lexer preserves exact bytes and distinguishes tag attributes, strings, entities and comments',()=>{
 const input='<?xml version="1.0"?>\n<b:widget id="a>b" title="جمال الحزازي">&amp;<!--comment--><x/></b:widget>\n';
 const tokens=tokenizeStudioXml(input);assert.equal(join(tokens),input);
 for(const kind of ['declaration','tag','attribute','string','entity','comment','punctuation'])assert.ok(tokens.some(t=>t.kind===kind),kind);
 assert.ok(tokens.some(t=>t.text.includes('a>b')&&t.kind==='string'));
});
test('CSS and JavaScript are colored only inside explicit script and skin regions',()=>{
 const input='<b:skin><![CDATA[/* comment */ .a { color: #abc; margin: 10px; }]]></b:skin><script><![CDATA[const n = 10; //hi\nif(n<20){return "x";}]]></script><p>const plain</p>';
 const t=tokenizeStudioXml(input);assert.equal(join(t),input);
 assert.ok(t.some(x=>x.kind==='property'&&x.text==='color'));assert.ok(t.some(x=>x.kind==='keyword'&&x.text==='const'));assert.ok(t.some(x=>x.kind==='comment'&&x.text.includes('hi')));
 assert.ok(t.some(x=>x.kind==='plain'&&x.text.includes('const plain')));
});
test('partial input, text, malformed XML, CDATA and highlighter bounds remain safe',()=>{
 for(const input of ['<b:widget id="abc','<!-- broken','<![CDATA[<b:tag','a<b>c</','x < 2','<!DOCTYPE html [<!ELEMENT html ANY>]>','<style>.x{content:"<";}</style><script>if(a<b){}</script>','\u{1f600} İ\n\t<&amp;\n','<b:skin><![CDATA[.x{content:"</b:skin>"}]]></b:skin>']){
  assert.equal(join(tokenizeStudioXml(input)),input,input);
 }
 assert.equal(tokenizeStudioXml('x'.repeat(200),{maxChars:100}),null);
 assert.equal(tokenizeStudioXml('<a id="x"/>'.repeat(20),{maxTokens:10}),null);
});
test('real built-in theme remains byte-identical through lexical highlighting',async()=>{
 const text=await readFile(new URL('../fixtures/defaults/theme.xml',import.meta.url),'utf8');
 assert.equal(join(tokenizeStudioXml(text)),text);
});

test('large template with more than 65,000 lexical segments preserves every character',()=>{
 const source='<html>\n'+Array.from({length:6500},(_,i)=>`<b:widget id="item${i}" title="عنوان ${i}" visible="true"><b:includable id="main">&amp;</b:includable></b:widget>`).join('\n')+'\n</html>';
 const tokens=tokenizeStudioXml(source);assert.ok(tokens.length>65000);assert.ok(tokens.length<350000);assert.equal(join(tokens),source);
});

test('worker index compactly describes exact UTF-16 token and line boundaries',()=>{
 const source='<b:skin><![CDATA[.x{color:#abc}]]></b:skin>\n<b:widget id="x" title="عربي 😀"><!-- text --></b:widget>\n';
 const tokens=tokenizeStudioXml(source),index=indexStudioXml(source);
 assert.ok(index.starts instanceof Uint32Array);assert.ok(index.kinds instanceof Uint8Array);assert.ok(index.lines instanceof Uint32Array);
 assert.equal(index.starts.length,tokens.length+1);assert.equal(index.starts.at(-1),source.length);
 for(let i=0;i<tokens.length;i++)assert.equal(source.slice(index.starts[i],index.starts[i+1]),tokens[i].text);
 assert.deepEqual([...index.lines],[0,source.indexOf('\n')+1,source.length]);
 assert.equal(indexStudioXml('x'.repeat(2_000_001)),null);
});
