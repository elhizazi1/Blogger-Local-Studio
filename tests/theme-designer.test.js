import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectTheme, changeTheme } from '../packages/dev-server/src/theme-designer.js';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
const xml = `<html><head><b:skin><![CDATA[/* <Group description="Colors"><Variable name="accent.color" type="color" description="Accent" default="#000000" value="#112233"/></Group> */ .x{color:$(accent.color)}]]></b:skin><b:template-skin><![CDATA[<Variable name="layout.fake" value="bad"/>]]></b:template-skin></head></html>`;
test('theme designer edits b:skin only and updates rendered CSS', () => {
 const initial=inspectTheme(xml);
 assert.equal(initial.variables.length,1);
 assert.equal(initial.variables[0].name,'accent.color');
 const next=changeTheme(xml,initial.revision,{'accent.color':'#aabbcc'});
 assert.match(renderTemplate(next.xml,{}),/color:#aabbcc/);
 assert.match(next.xml,/layout.fake/);
 assert.throws(()=>changeTheme(next.xml,initial.revision,{'accent.color':'#123456'}));
 assert.throws(()=>changeTheme(xml,initial.revision,{'layout.fake':'#123456'}));
});
