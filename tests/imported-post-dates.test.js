import test from 'node:test';
import assert from 'node:assert/strict';
import {feedsToDatabase} from '../packages/importer/src/index.js';
import {createPageScope} from '../packages/mock-data/src/index.js';
import {renderTemplate} from '../packages/blogger-runtime/src/index.js';

const entry = (id, day, labels, updated = '') => ({
  id: {$t: 'tag:blogger.com,1999:blog-999.post-'+id}, title: {$t: 'Post '+id},
  link: [{rel:'alternate',href:'https://example.blogspot.com/posts/post-'+id}],
  published: {$t:day}, updated: {$t:updated}, category: labels.map(term=>({term}))
});
const database = feedsToDatabase({origin:'https://example.blogspot.com',posts:[
  entry(1,'2026-10-02T22:30:12.345-03:00',['One','Café'],'2026-10-05T17:42:00+01:00'),
  entry(2,'2026-10-03T00:00:00+00:00',['Café']),
  entry(3,'2026-10-02',['Café']),
  entry(4,'bad-time',[],'bad-update')
]});
const theme = '<b:loop values="data:posts" var="post"><b:if cond="data:post.dateHeader"><h2><data:post.dateHeader/></h2></b:if><time expr:datetime="data:post.timestampISO8601"><data:post.timestamp/></time><output><b:loop var="label" values="data:post.labels"><data:label.name/><b:if cond="not data:label.isLast">, </b:if></b:loop></output></b:loop>';

test('real Blogger feed timestamps survive import and XML rendering in all local views',()=>{
  for(const mobile of [false,true]){
    const scope=createPageScope(database,'/',{mobile});
    assert.equal(scope.posts[0].timestampISO8601,'2026-10-03T01:30:12.345Z');
    assert.equal(scope.posts[0].lastUpdated.iso8601,'2026-10-05T16:42:00.000Z');
    assert.equal(scope.posts[2].timestampISO8601,'2026-10-02T09:00:00.000Z');
    assert.equal(scope.posts[3].timestampISO8601,'');
    assert.equal(String(scope.posts[3].lastUpdated),'');
    const html=renderTemplate(theme,scope);
    assert.match(html,/<time datetime="2026-10-03T01:30:12.345Z">01:30 AM<\/time>/);
    assert.equal([...html.matchAll(/<h2>/g)].length,2);
    assert.match(html,/<output>One, Café<\/output>/);
    assert.match(html,/<output>Café<\/output>/);
    assert.match(renderTemplate(theme,createPageScope(database,'/posts/post-2',{mobile})),/<h2>Saturday, October 3, 2026<\/h2>/);
    assert.equal([...renderTemplate(theme,createPageScope(database,'/search/label/Caf%C3%A9',{mobile})).matchAll(/<h2>/g)].length,2);
  }
});

test('label flags do not mutate the project and a failed updated timestamp keeps the published date',()=>{
  const raw={posts:[{id:'post',url:'/posts/local',published:'2026-06-14',updated:'broken',labels:[{name:'X',url:'/search/label/X'},'Y']}]};
  const p=createPageScope(raw,'/').posts[0];
  assert.deepEqual(p.labels.map(x=>x.isLast),[false,true]);
  assert.equal(String(p.labels[0]),'X');
  assert.equal(p.lastUpdated.iso8601,p.timestampISO8601);
  assert.equal(String(p.lastUpdated),String(p.date));
  assert.equal(raw.posts[0].labels[0].isLast,undefined);
});
