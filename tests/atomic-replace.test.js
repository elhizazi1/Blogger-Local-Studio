import test from 'node:test';
import assert from 'node:assert/strict';
import { atomicReplace } from '../packages/dev-server/src/atomic-replace.js';

test('Windows atomic replacement retries transient file locks, but never retries permanent errors or non-Windows failures', async()=>{
  const lock=Object.assign(new Error('locked'),{code:'EPERM'});
  let calls=0;const waits=[];
  await atomicReplace('temp','target',{platform:'win32',move:async(source,target)=>{
    assert.equal(source,'temp');assert.equal(target,'target');
    if(++calls<3)throw lock;
  },wait:async ms=>waits.push(ms)});
  assert.equal(calls,3);assert.deepEqual(waits,[20,40]);
  calls=0;
  await assert.rejects(atomicReplace('t','d',{platform:'win32',move:async()=>{calls++;throw lock;},wait:async()=>{}}),e=>e===lock);
  assert.equal(calls,8);
  for(const [platform,code] of [['linux','EPERM'],['win32','ENOENT']]){
    calls=0;const error=Object.assign(new Error(code),{code});
    await assert.rejects(atomicReplace('t','d',{platform,move:async()=>{calls++;throw error;},wait:async()=>assert.fail('unexpected retry')}),e=>e===error);
    assert.equal(calls,1);
  }
});
