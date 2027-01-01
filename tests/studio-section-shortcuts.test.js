import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const dashboard=readFileSync(new URL('../apps/dashboard/index.html',import.meta.url),'utf8');
const extras=readFileSync(new URL('../apps/modules/studio-extras.js',import.meta.url),'utf8');
const lang=code=>JSON.parse(readFileSync(new URL('../locales/'+code+'.json',import.meta.url),'utf8')).strings;

test('preview and validator download the same active XML through the lightweight export route',()=>{
  const preview=dashboard.slice(dashboard.indexOf("byId('download-template').addEventListener"),dashboard.indexOf('// Independent Blogger Theme Designer:'));
  assert.match(preview,/fetch\('\/__studio\/api\/template\/export'/);
  assert.match(preview,/response\.blob\(\)/);
  assert.match(preview,/a\.download='blogger-theme\.xml'/);
  assert.doesNotMatch(preview,/api\('template'\)/);
  assert.match(extras,/href: '\/__studio\/api\/template\/export', download: 'blogger-theme\.xml'/);
});

test('builtin tools are shortcuts, distinct from installable Studio plugins in both languages',()=>{
  assert.match(extras,/\['local','إضافات Studio'\],\['builtin','اختصارات الأدوات'\]/);
  assert.match(extras,/if\(meta\.tab==='feeds'\)/);
  assert.match(extras,/if\(meta\.tab==='resources'\)/);
  assert.match(extras,/if\(meta\.target\)/);
  for(const code of ['ar','en']){
    const l=lang(code);
    assert.notEqual(l['pluginExperience.21'],l['pluginExperience.22']);
    assert.match(l['pluginExperience.30'],code==='ar'?/اختصارات/:/Shortcuts/);
  }
});
