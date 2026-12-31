// Offline Blogger-style post feeds backed only by the current project's mock data.
const xmlEscape = value => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const plainText = value => String(value ?? '').replace(/<[^>]*>/g, '').trim();
const validCallback = value => /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(value);

const stamp = value => {
  const time = Date.parse(value || '');
  return Number.isFinite(time) ? time : null;
};
const terms = post => (Array.isArray(post.labels) ? post.labels : []).map(x => typeof x === 'string' ? x : x?.name).filter(Boolean);
const safeUrl = (value, base) => {
  try {
    const url = new URL(value, base + '/');
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
};
const asText = value => ({ $t: String(value ?? '') });
const fold = value => String(value ?? '').normalize('NFKC').toLowerCase();
const publishedEntry = entry => entry && entry.draft !== true && entry.isPrivate !== true &&
  !/^(?:draft|private|scheduled)$/i.test(String(entry.status || '').trim());


// Legacy-shaped JSON from an explicitly imported local page, not Blogger's
// hosted page and never an executable callback. IDs remain strings.
function renderLocalPage(pathname, params, database, origin) {
  const match = /^\/feeds\/pages\/default\/(\d{1,32})\/?$/.exec(pathname);
  if (!match) return null;
  if (params.getAll('alt').length !== 1 || params.get('alt') !== 'json' || params.has('callback')) return null;
  const candidates = Array.isArray(database.pages) ? database.pages : [];
  const page = candidates.find(item => publishedEntry(item) && String(item.id) === match[1]);
  if (!page) return {status:404,type:'application/json; charset=utf-8',body:'{"error":"Page is not available in the local project"}'};
  const base=String(origin || database.blog?.url || 'http://localhost:4173').replace(/\/$/,'');
  const href=page.url ? safeUrl(page.url,base) : '';
  const entry={
    id:asText(page.id), title:{type:'text',...asText(page.title)},
    published:asText(page.published), updated:asText(page.updated || page.published),
    content:{type:'html',...asText(page.body ?? page.content)},
    link:href ? [{rel:'alternate',type:'text/html',href}] : []
  };
  return {status:200,type:'application/json; charset=utf-8',body:JSON.stringify({version:'1.0',encoding:'UTF-8',entry})};
}

function renderLocalCommentsFeed(pathname, params, database, origin) {
  const allMatch = /^\/feeds\/comments\/(?:default|summary)\/?$/.exec(pathname);
  const postMatch = /^\/feeds\/([^/]+)\/comments\/(?:default|summary)\/?$/.exec(pathname);
  if (!allMatch && !postMatch) return null;
  const targetPostId = postMatch ? decodeURIComponent(postMatch[1]) : null;
  const postsById = new Map((Array.isArray(database.posts) ? database.posts : []).filter(publishedEntry).map(p => [String(p.id), p]));
  const rawComments = (Array.isArray(database.comments) ? database.comments : []).filter(c => {
    if (!c) return false;
    const pid = String(c.postId ?? '');
    if (targetPostId && pid !== targetPostId) return false;
    return !database.posts?.length || postsById.has(pid) || !targetPostId;
  }).sort((a, b) => (stamp(b.published) ?? -Infinity) - (stamp(a.published) ?? -Infinity));
  const start = Math.max(1, Math.min(100000, Number.parseInt(params.get('start-index') || '1', 10) || 1));
  const max = Math.max(1, Math.min(500, Number.parseInt(params.get('max-results') || '25', 10) || 25));
  const selected = rawComments.slice(start - 1, start - 1 + max);
  const base = String(origin || database.blog?.url || 'http://localhost:4173').replace(/\/$/, '');
  const entries = selected.map(comment => {
    const post = postsById.get(String(comment.postId ?? ''));
    const href = post?.url ? safeUrl(`${post.url}#c${comment.id ?? ''}`, base) : '';
    const author = typeof comment.author === 'string' ? comment.author : comment.author?.name || 'Anonymous';
    const body = String(comment.body ?? '');
    return {
      id: asText(comment.id ?? ''),
      title: { type: 'text', ...asText(plainText(body).slice(0, 80)) },
      published: asText(comment.published || '1970-01-01'),
      updated: asText(comment.updated || comment.published || '1970-01-01'),
      content: { type: 'html', ...asText(body) },
      author: [{ name: asText(author) }],
      ...(comment.postId ? { 'thr$in-reply-to': { ref: `post-${comment.postId}`, ...(comment.inReplyTo ? { parent: String(comment.inReplyTo) } : {}) } } : {}),
      link: href ? [{ rel: 'alternate', type: 'text/html', href }] : []
    };
  });
  const feed = {
    version: '1.0', encoding: 'UTF-8', feed: {
      id: asText(base + pathname), title: { type: 'text', ...asText(`${database.blog?.title || 'Blog'} - Comments`) },
      'openSearch$totalResults': asText(rawComments.length),
      'openSearch$startIndex': asText(start),
      'openSearch$itemsPerPage': asText(max),
      entry: entries
    }
  };
  const alt = params.get('alt') || 'atom';
  if (alt === 'json' || alt === 'json-in-script') {
    const callback = params.get('callback');
    if (alt === 'json-in-script' && (!callback || !validCallback(callback))) return { status: 400, type: 'text/plain; charset=utf-8', body: 'Invalid JSONP callback' };
    const payload = JSON.stringify(feed).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    return { status: 200, type: alt === 'json-in-script' ? 'application/javascript; charset=utf-8' : 'application/json; charset=utf-8', body: alt === 'json-in-script' ? `${callback}(${payload});` : payload };
  }
  if (alt === 'rss') {
    const items = entries.map(e => `<item><title>${xmlEscape(e.title.$t)}</title>${e.link[0] ? '<link>' + xmlEscape(e.link[0].href) + '</link>' : ''}<description>${xmlEscape(e.content.$t)}</description></item>`).join('');
    return { status: 200, type: 'application/rss+xml; charset=utf-8', body: `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${xmlEscape(feed.feed.title.$t)}</title><link>${xmlEscape(base + '/')}</link>${items}</channel></rss>` };
  }
  if (alt !== 'atom') return { status: 400, type: 'text/plain; charset=utf-8', body: 'Unsupported feed format' };
  const items = entries.map(e => `<entry><id>${xmlEscape(e.id.$t)}</id><title type="text">${xmlEscape(e.title.$t)}</title><published>${xmlEscape(e.published.$t)}</published><updated>${xmlEscape(e.updated.$t)}</updated><author><name>${xmlEscape(e.author[0].name.$t)}</name></author><content type="html">${xmlEscape(e.content.$t)}</content>${e.link.map(l => `<link rel="alternate" href="${xmlEscape(l.href)}"/>`).join('')}</entry>`).join('');
  return { status: 200, type: 'application/atom+xml; charset=utf-8', body: `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:openSearch="http://a9.com/-/spec/opensearchrss/1.0/"><id>${xmlEscape(feed.feed.id.$t)}</id><title>${xmlEscape(feed.feed.title.$t)}</title><openSearch:totalResults>${rawComments.length}</openSearch:totalResults><openSearch:startIndex>${start}</openSearch:startIndex><openSearch:itemsPerPage>${max}</openSearch:itemsPerPage>${items}</feed>` };
}

export function renderLocalFeed(pathname, params, database, origin) {
  if (pathname.startsWith('/feeds/pages/')) return renderLocalPage(pathname,params,database,origin);
  if (/^\/feeds\/(?:[^/]+\/)?comments\//.test(pathname)) return renderLocalCommentsFeed(pathname, params, database, origin);
  const match = /^\/feeds\/posts\/(default|summary)(?:\/-\/([^/]+(?:\/[^/]+)*))?\/?$/.exec(pathname);
  if (!match) return null;
  const summary = match[1] === 'summary';
  const labels = (match[2] || '').split('/').filter(Boolean).map(decodeURIComponent);
  const q = fold(params.get('q')).trim().split(/\s+/).filter(Boolean);
  const path = params.get('path');
  const dateValue = (post, field) => stamp(post[field] || post.published);
  const inRange = (value, lo, hi) => (lo === null || value !== null && value >= lo) && (hi === null || value !== null && value <= hi);
  const publishedMin = stamp(params.get('published-min')), publishedMax = stamp(params.get('published-max'));
  const byUpdated = ['lastmodified', 'updated'].includes(params.get('orderby') ?? 'lastmodified');
  const updatedMin = stamp(params.get('updated-min')), updatedMax = stamp(params.get('updated-max'));
  const posts = (Array.isArray(database.posts) ? database.posts : []).filter(post => {
    if (!publishedEntry(post)) return false;
    if (path && path !== post.url || !labels.every(label => terms(post).includes(label))) return false;
    if (!inRange(stamp(post.published), publishedMin, publishedMax)) return false;
    if (params.get('orderby') === 'updated' && !inRange(dateValue(post, 'updated'), updatedMin, updatedMax)) return false;
    return !q.length || q.every(term => fold([post.title, post.summary, plainText(post.body), ...terms(post)].join(' ')).includes(term));
  }).sort((a,b) => (dateValue(b, byUpdated ? 'updated' : 'published') ?? -Infinity) -
                  (dateValue(a, byUpdated ? 'updated' : 'published') ?? -Infinity));
  const start = Math.max(1, Math.min(100000, Number.parseInt(params.get('start-index') || '1', 10) || 1));
  const max = Math.max(1, Math.min(500, Number.parseInt(params.get('max-results') || '25', 10) || 25));
  const selected = posts.slice(start - 1, start - 1 + max);
  const base = String(origin || database.blog?.url || 'http://localhost:4173').replace(/\/$/, '');
  const pageLink = index => {
    const copy = new URLSearchParams(params);
    copy.set('start-index', String(index));
    return base + pathname + '?' + copy;
  };
  const entries = selected.map(post => {
    const href = safeUrl(post.url || '/', base);
    const image = post.thumbnail || post.featuredImage || post.image;
    const thumbnail = image && safeUrl(typeof image === 'string' ? image : image.url || '', base);
    const author = typeof post.author === 'string' ? post.author : post.author?.name;
    const snippet = String(post.summary || plainText(post.body).slice(0, 500));
    return {
      id: asText(post.id), title: { type: 'text', ...asText(post.title) },
      published: asText(post.published || '1970-01-01'),
      updated: asText(post.updated || post.published || '1970-01-01'),
      summary: { type: 'html', ...asText(snippet) },
      content: { type: 'html', ...asText(summary ? snippet : post.body || '') },
      link: href ? [{ rel: 'alternate', type: 'text/html', href }] : [],
      category: terms(post).map(term => ({ term })),
      ...(author || database.blog?.authorName ? { author: [{ name: asText(author || database.blog.authorName) }] } : {}),
      ...(thumbnail && thumbnail !== base + '/' ? { 'media$thumbnail': { url: thumbnail } } : {})
    };
  });
  const feed = { version: '1.0', encoding: 'UTF-8', feed: {
    id: asText(base), title: { type: 'text', ...asText(database.blog?.title) },
    'openSearch$totalResults': asText(posts.length),
    'openSearch$startIndex': asText(start),
    'openSearch$itemsPerPage': asText(max),
    link: [
      { rel: 'alternate', type: 'text/html', href: base + '/' },
      { rel: 'self', href: pageLink(start) },
      ...(start > 1 ? [{ rel: 'previous', href: pageLink(Math.max(1, start - max)) }] : []),
      ...(start - 1 + max < posts.length ? [{ rel: 'next', href: pageLink(start + max) }] : [])
    ],
    entry: entries
  }};
  const alt = params.get('alt') || 'atom';
  if (alt === 'json' || alt === 'json-in-script') {
    const callback = params.get('callback');
    if (alt === 'json-in-script' && (!callback || !validCallback(callback))) return { status: 400, type: 'text/plain; charset=utf-8', body: 'Invalid JSONP callback' };
    const payload = JSON.stringify(feed).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    return { status: 200, type: alt === 'json-in-script' ? 'application/javascript; charset=utf-8' : 'application/json; charset=utf-8', body: alt === 'json-in-script' ? `${callback}(${payload});` : payload };
  }
  if (alt === 'rss') {
    const items = entries.map(entry => {
      const href = entry.link[0]?.href;
      const date = stamp(entry.published.$t);
      const guid = entry.id.$t ? `${base}/#post-${encodeURIComponent(entry.id.$t)}` : href || '';
      return `<item><title>${xmlEscape(entry.title.$t)}</title>${href ? '<link>'+xmlEscape(href)+'</link>' : ''}${guid ? '<guid isPermaLink="false">'+xmlEscape(guid)+'</guid>' : ''}${date !== null ? '<pubDate>'+new Date(date).toUTCString()+'</pubDate>' : ''}<description>${xmlEscape(entry.content.$t || entry.summary.$t)}</description>${entry.category.map(({term})=>'<category>'+xmlEscape(term)+'</category>').join('')}</item>`;
    }).join('');
    const links = feed.feed.link.filter(({rel})=>rel !== 'alternate').map(({rel,href})=>`<atom:link rel="${rel}" href="${xmlEscape(href)}"${rel === 'self' ? ' type="application/rss+xml"' : ''}/>`).join('');
    return {status:200,type:'application/rss+xml; charset=utf-8',body:`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${xmlEscape(database.blog?.title || 'Blog')}</title><link>${xmlEscape(base+'/')}</link><description>${xmlEscape(database.blog?.description || database.blog?.title || 'Blog')}</description>${links}${items}</channel></rss>`};
  }
  if (alt !== 'atom') return { status: 400, type: 'text/plain; charset=utf-8', body: 'Unsupported feed format' };
  const items = entries.map(entry => `<entry><id>${xmlEscape(entry.id.$t)}</id><title type="text">${xmlEscape(entry.title.$t)}</title><published>${xmlEscape(entry.published.$t)}</published><updated>${xmlEscape(entry.updated.$t)}</updated>${entry.link.map(link => `<link rel="alternate" href="${xmlEscape(link.href)}"/>`).join('')}<summary type="html">${xmlEscape(entry.summary.$t)}</summary><content type="html">${xmlEscape(entry.content.$t)}</content>${entry.category.map(({term}) => `<category term="${xmlEscape(term)}"/>`).join('')}</entry>`).join('');
  const links = feed.feed.link.map(({rel, href}) => `<link rel="${rel}" href="${xmlEscape(href)}"/>`).join('');
  return { status: 200, type: 'application/atom+xml; charset=utf-8', body: `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:openSearch="http://a9.com/-/spec/opensearchrss/1.0/"><id>${xmlEscape(base)}</id><title>${xmlEscape(database.blog?.title)}</title>${links}<openSearch:totalResults>${posts.length}</openSearch:totalResults><openSearch:startIndex>${start}</openSearch:startIndex><openSearch:itemsPerPage>${max}</openSearch:itemsPerPage>${items}</feed>` };
}
