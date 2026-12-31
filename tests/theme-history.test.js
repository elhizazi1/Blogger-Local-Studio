import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import vm from 'node:vm';
const dashboard=await readFile(new URL('../apps/dashboard/index.html',import.meta.url),'utf8');const script=dashboard.match(/<script id="studio-theme-history">([\s\S]*?)<\/script>/)?.[1];assert.ok(script);const context=vm.createContext({});vm.runInContext(script,context);const History=context.StudioThemeHistory;
const unpack=x=>x===null?null:[x.key,x.value];
test('theme edits undo and redo one step, including multiple fields, without losing current data',()=>{
 const h=new History();h.reset([['a','#000'],['b','12px']]);
 assert.equal(h.record('a','#123'),true);assert.equal(h.record('b','14px'),true);assert.equal(h.record('a','#abc'),true);assert.equal(h.undoCount,3);
 assert.deepEqual(unpack(h.undo()),['a','#123']);assert.deepEqual(unpack(h.undo()),['b','12px']);assert.deepEqual(unpack(h.undo()),['a','#000']);assert.equal(h.undo(),null);
 assert.deepEqual(unpack(h.redo()),['a','#123']);assert.deepEqual(unpack(h.redo()),['b','14px']);assert.deepEqual(unpack(h.redo()),['a','#abc']);assert.equal(h.redo(),null);
});
test('text edits coalesce in one focus session; new edit clears redo; untouched color applies are not steps',()=>{
 const h=new History();h.reset([['a','12']]);const g=Symbol();h.record('a','1',g);h.record('a','16',g);assert.equal(h.undoCount,1);assert.equal(h.record('a','16'),false);
 h.undo();assert.equal(h.redoCount,1);h.record('a','18');assert.equal(h.redoCount,0);assert.deepEqual(unpack(h.undo()),['a','12']);
 const z=Symbol();h.record('a','20',z);h.record('a','12',z);assert.equal(h.undoCount,0);
});
test('same-revision save preserves history and canonical entity values; external changes reset it',()=>{
 const h=new History();h.reset([['font','Arial'],['color','#fff']]);h.record('font',"'Noto Sans' & Arial");
 const saved='&apos;Noto Sans&apos; &amp; Arial';assert.equal(h.reconcileSaved([['font',saved],['color','#fff']]),true);assert.equal(h.undoCount,1);
 assert.deepEqual(unpack(h.undo()),['font','Arial']);assert.deepEqual(unpack(h.redo()),['font',saved]);h.record('color','#000');assert.equal(h.reconcileSaved([['font','Unexpected'],['color','#000']]),false);assert.equal(h.undoCount,0);assert.equal(h.redoCount,0);
});
test('history is bounded and switching templates clears state even for identically named variable keys',()=>{
 const h=new History(3);h.reset([['a','0']]);for(let i=1;i<8;i++)h.record('a',String(i));assert.equal(h.undoCount,3);h.undo();h.reset([['a','other-template']]);assert.equal(h.undoCount,0);assert.equal(h.redoCount,0);assert.equal(h.get('a'),'other-template');assert.equal(h.record('unknown','x'),false);
});
test('group defaults undo and redo as one transaction across a save',()=>{
 const h=new History();h.reset([['a','12px'],['b','#eee']]);
 assert.equal(h.recordBatch([['a','24px'],['b','#abc']]),true);assert.equal(h.undoCount,1);
 assert.equal(h.reconcileSaved([['a','24px'],['b','#abc']]),true);
 assert.deepEqual(Array.from(h.undo().changes, x=>[x.key,x.value]),[['a','12px'],['b','#eee']]);
 assert.deepEqual(Array.from(h.redo().changes, x=>[x.key,x.value]),[['a','24px'],['b','#abc']]);
});
