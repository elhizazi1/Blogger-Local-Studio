import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
import { createPageScope } from '../packages/mock-data/src/index.js';
import { scanTemplate } from '../packages/dev-server/src/template-scan.js';

const template = `<html b:version="2"><head><b:template-skin><b:variable name="column.width" default="300px" type="length"/><![CDATA[.sidebar {width:$(column.width)}]]></b:template-skin>
<b:if cond="data:blog.isMobile"><meta name="viewport" content="width=device-width"/><b:else/><meta name="viewport" content="width=1100"/></b:if></head>
<body expr:class="'loading' + data:blog.mobileClass">
<macro:include name="sections"><macro:param name="prefix" default="side"/><macro:param name="num" default="2"/><macro:param name="extra" default="false"/></macro:include>
</body>
<macro:includable id="sections" var="args">
<macro:if cond="data:args.num &gt; 1"><b:section mexpr:id="data:args.prefix + '-1'" class="sidebar"/><macro:else/><p>Wrong branch</p></macro:if>
<macro:if cond="data:args.extra"><p>Unrequested section</p></macro:if>
</macro:includable>
<b:section-contents id="side-1">
<b:widget id="Header1" type="Header"><b:includable id="main">Header</b:includable></b:widget>
<b:widget id="Text1" type="Text"><b:includable id="main">Desktop widget</b:includable></b:widget>
</b:section-contents></html>`;

test('v2 layout expands macros, joins section contents, and uses legacy desktop and mobile fields',()=>{
  assert.deepEqual(scanTemplate(template).unsupported,[]);
  for(const mobile of [false,true]){
    const result=renderTemplate(template,createPageScope({blog:{title:'Test'}},'/',{mobile}));
    assert.match(result,/<div id="side-1" class="section sidebar">[\s\S]*id="Header1"/);
    assert.match(result,/\.sidebar \{width:300px\}/);
    assert.doesNotMatch(result,/<(?:macro:|b:section-contents)|Wrong branch|Unrequested section/);
    assert.equal(result.includes('Desktop widget'),!mobile);
    assert.equal(result.includes('<body class="loading mobile">'),mobile);
    assert.equal(result.includes('content="width=device-width"'),mobile);
  }
});

test('a recursive macro is bounded; lenient preview retains independent parts and reports the error',()=>{
  const xml='<html><body><macro:include name="one"/><p>Still here</p></body><macro:includable id="one"><macro:include name="one"/></macro:includable></html>';
  assert.throws(()=>renderTemplate(xml,{}),/Recursive Blogger layout macro/);
  const diagnostics=[];
  assert.match(renderTemplate(xml,{},{lenient:true,diagnostics}),/<p>Still here<\/p>/);
  assert.match(diagnostics[0].message,/Recursive Blogger layout macro/);
  assert.equal(diagnostics[0].location.element,'macro:include');
  assert.deepEqual(scanTemplate('<xl><macro:unknown/></xl>').unsupported.map(tag=>tag.name),['macro:unknown']);
});
