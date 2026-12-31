import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../packages/blogger-runtime/src/index.js';
import { createPageScope } from '../packages/mock-data/src/index.js';

test('legacy scalar and modern member tags output the same post and comment authors', () => {
  const db = { blog: {authorName:'Default author'}, posts:[
    {id:'1',url:'/posts/one',author:{name:'ليلى & Ada',profileUrl:'/p/leila'}},
    {id:'2',url:'/posts/two',author:'Eve'},
  ], comments:[{postId:1,author:{name:'عمر & Omar',avatarUrl:'/avatar.png'}}]};
  const scope = createPageScope(db, '/posts/one');
  const xml = `<b:loop var="p" values="data:posts">
    <p><data:p.author/>|<data:p.author.name/>|<data:p.author.profileUrl/></p>
    <b:loop var="c" values="data:p.comments"><p><data:c.author/>|<data:c.author.name/>|<data:c.author.avatarUrl/></p></b:loop>
  </b:loop>`;
  const html = renderTemplate(xml, scope);
  assert.match(html, /<p>ليلى &amp; Ada\|ليلى &amp; Ada\|\/p\/leila<\/p>/);
  assert.match(html, /<p>عمر &amp; Omar\|عمر &amp; Omar\|\/avatar\.png<\/p>/);
  assert.equal(String(createPageScope(db,'/posts/two').post.author),'Eve');
  assert.equal(JSON.parse(JSON.stringify(scope.post.author)).name,'ليلى & Ada');
  assert.equal(db.posts[0].author.toString,Object.prototype.toString);
});
