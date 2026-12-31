import { readFile } from 'node:fs/promises';

const stripTags = html => String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();
// Cut at a word boundary so list snippets never end mid-word.
const makeSnippet = (text, max = 160) => text.length <= max ? text : text.slice(0, max).replace(/\s+\S*$/, '') + '…';
const withToString = (object, text) => Object.defineProperty(object, 'toString', { value: () => text, enumerable: false });
// Intl construction is expensive: use six bounded, immutable formatters for
// the two Studio preview languages instead of rebuilding four per article.
const dateFormatters = new Map();
function getDateFormatters(locale) {
  if (!dateFormatters.has(locale)) {
    dateFormatters.set(locale, {
      header: new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
      time: new Intl.DateTimeFormat(locale, { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }),
      date: new Intl.DateTimeFormat(locale, { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' })
    });
  }
  return dateFormatters.get(locale);
}
// The old data tag is a display name, while newer themes traverse its fields.
const authorData = (value, fallback, defaults) => {
  const details = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const candidate = typeof value === 'string' ? value : details.name;
  const name = typeof candidate === 'string' && candidate.trim() ? candidate : fallback;
  const profileUrl = details.profileUrl ?? details.url ?? defaults.profileUrl ?? '#';
  const avatarUrl = details.avatarUrl ?? details.authorPhoto?.image ?? details.authorPhoto?.url ?? defaults.avatarUrl ?? '';
  const authorPhoto = {
    image: details.authorPhoto?.image ?? avatarUrl,
    url: details.authorPhoto?.url ?? avatarUrl
  };
  return withToString({ ...defaults, ...details, name, profileUrl, url: details.url ?? profileUrl, avatarUrl, authorPhoto }, name);
};
// Theme code prefixes `https:` to anything that is not absolute, so local image paths must be absolute URLs.
const absoluteImage = (value, blog) => typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? `${String(blog.url || '').replace(/\/+$/, '')}${value}` : value;
const parsePostDate = value => {
  if (typeof value !== 'string') return null;
  const input = value.trim();
  const day = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(input)?.[1];
  if (!day) return null;
  // Imported feeds already carry a timestamp and offset. Date-only fixtures
  // keep their old default hour; do not append a second time to feed values.
  if (input !== day && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(input)) return null;
  const calendar = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0,10) !== day) return null;
  const parsed = new Date(input === day ? day + 'T09:00:00Z' : input);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
};
const labelObject = (value, isLast) => {
  const name = typeof value === 'string' ? value : String(value.name ?? '');
  const url = '/search/label/' + encodeURIComponent(name);
  return withToString({ name, url, ...(typeof value === 'object' ? value : {}), isLast }, name);
};

// Turn a plain fixture post into the shape Blogger templates expect
// (`data:post.body`, `data:post.author.name`, `data:post.labels` as objects, ...).
// Explicit fixture values always win over derived ones.
const escapeHtml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const boxedString = value => {
  const text = String(value ?? '');
  return Object.assign(new String(text), { escaped: escapeHtml(text) });
};
function enrichPost(post, blog, commentsByPost) {
  const date = parsePostDate(post.published);
  const updated = parsePostDate(post.updated) || date;
  const formatLocale=blog.studioPreviewLanguage==='ar'?'ar-MA':'en-US';
  const body = post.body ?? (post.summary ? `<p>${String(post.summary).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>` : '');
  const plainText = stripTags(body);
  const formats = getDateFormatters(formatLocale);
  const validLabels = (Array.isArray(post.labels) ? post.labels : []).filter(label =>
    (typeof label === 'string' && label.length > 0) || (label && typeof label === 'object' && typeof label.name === 'string' && label.name.length > 0));
  const labels = validLabels.map((value,index) => labelObject(value,index === validLabels.length - 1));
  const comments = commentsByPost.get(String(post.id ?? "")) || [];
  const featuredImage = absoluteImage(post.featuredImage, blog) ?? absoluteImage(post.image, blog) ?? `${String(blog.url || '').replace(/\/+$/, '')}/__studio/placeholder/${Math.abs(Number.parseInt(post.id, 10) || 0) % 6}.svg`;
  const dateHeader = date ? formats.header.format(date) : '';
  return {
    ...post,
    // Mock posts without an image get a local placeholder; set "featuredImage": "" in blog.json to opt out.
    featuredImage,
    firstImageUrl: post.firstImageUrl ?? featuredImage,
    thumbnailUrl: post.thumbnailUrl ?? featuredImage,
    resizeableUrl: post.resizeableUrl ?? featuredImage,
    body,
    snippet: post.snippet ?? makeSnippet(plainText),
    author: authorData(post.author, blog.authorName || 'Local Author', { profileUrl: '#', avatarUrl: '', authorPhoto: { image: '', url: '' }, aboutMe: '' }),
    labels,
    hasLabels: labels.length > 0,
    timestampISO8601: date ? date.toISOString() : '',
    timestamp: date ? formats.time.format(date) : '',
    dateHeader,
    isDateStart: Boolean(dateHeader),
    isFirstPost: post.isFirstPost ?? false,
    date: withToString({ iso8601: date ? date.toISOString() : '' }, date ? formats.date.format(date) : ''),
    lastUpdated: withToString({ iso8601: updated?.toISOString() || '' }, updated ? formats.date.format(updated) : ''),
    snippets: { short: makeSnippet(plainText, 100), long: post.snippet ?? makeSnippet(plainText, 320) },
    link: post.url || '',
    shareUrl: `${String(blog.url || '').replace(/\/+$/, '')}${post.url || ''}`,
    sharePostUrl: post.sharePostUrl ?? `${String(blog.url || '').replace(/\/+$/, '')}${post.url || ''}`,
    editUrl: post.editUrl ?? '',
    addCommentUrl: post.addCommentUrl ?? `${post.url || ''}#comment-form`,
    commentPagingRequired: post.commentPagingRequired ?? false,
    noNewCommentsText: post.noNewCommentsText ?? 'Comments are closed.',
    allowNewComments: post.allowNewComments ?? true,
    // Blogger commonly uses embedded comments; preview provides only a local notice.
    embedCommentForm: post.embedCommentForm ?? (post.allowComments !== false && post.allowNewComments !== false),
    commentFormIframeSrc: post.commentFormIframeSrc ?? '',
    location: post.location ?? null,
    allowComments: post.allowComments ?? true,
    // The legacy and modern names describe the same count.
    numComments: comments.length,
    numberOfComments: comments.length,
    comments,
    commentsUrl: `${post.url || ''}#comments`,
    commentsUrlOnclick: '',
    hasJumpLink: post.hasJumpLink ?? false,
    jumpText: post.jumpText ?? blog.jumpLinkMessage ?? 'Read more',
    showThreadedComments: post.showThreadedComments ?? true,
    includeAd: false,
    adNumber: post.adNumber ?? 0,
    adStart: post.adStart ?? false,
    adEnd: post.adEnd ?? false,
    enclosures: Array.isArray(post.enclosures) ? post.enclosures : []
  };
}

export function createPageScope(database, pathname = '/', options = {}) {
  const blog = { ...(database.blog || {}) };
  const langParts = String(blog.language || 'en').split(/[-_]/);
  blog.locale ??= { language: langParts[0] || 'en', country: langParts[1] || '', variant: langParts[2] || '', languageAlignment: 'left', toString() { return String(blog.language || 'en'); } };
  // Accept ar, ar-MA, ar_MA, ar-Arab ... (\b would not split `ar_MA`); `iw` is Blogger's legacy code for Hebrew.
  const rtlLanguages = /^(ar|fa|he|iw|ur|ps|sd|ckb|ug|yi|dv)(?:$|[-_\s])/i;
  blog.languageDirection ??= rtlLanguages.test(String(blog.language || '')) ? 'rtl' : 'ltr';
  if (blog.languageDirection === 'rtl' && blog.locale.languageAlignment === 'left') blog.locale = { ...blog.locale, languageAlignment: 'right', toString: () => String(blog.language || 'ar') };
  blog.isMobileRequest = options.mobile === true ? true : options.mobile === false ? false : (blog.isMobileRequest ?? false);
  blog.isMobile = blog.isMobileRequest;
  blog.mobileClass = blog.isMobile ? ' mobile' : '';
  blog.encoding ??= 'UTF-8';
  blog.isPrivateBlog ??= false;
  blog.isPrivate ??= blog.isPrivateBlog;
  blog.httpsEnabled ??= false;
  blog.adultContent ??= false;
  blog.enabledCommentProfileImages ??= true;
  blog.adsenseHasAds ??= false;
  blog.adsenseClientId ??= '';
  blog.adsenseHostId ??= '';
  blog.blogspotFaviconUrl ??= '/favicon.ico';
  blog.description ??= '';
  blog.blogId ??= '1000000000000000001'; // numeric like a real Blogger id, so URLs built from it stay valid
  blog.sharing ??= {
    platforms: [
      { key: 'facebook', name: 'Facebook', shareMessage: 'Share to Facebook', target: 'facebook' },
      { key: 'twitter', name: 'Twitter', shareMessage: 'Share to Twitter', target: 'twitter' },
      { key: 'pinterest', name: 'Pinterest', shareMessage: 'Share to Pinterest', target: 'pinterest' },
      { key: 'email', name: 'Email', shareMessage: 'Email', target: 'email' },
      { key: 'link', name: 'Get link', shareMessage: 'Get link', target: 'link' }
    ]
  };
  // Blogger's `?view=x-content-*` requests (themes fetch lazy modules and post fragments this way).
  if (typeof options.view === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(options.view)) blog.view = options.view;
  // The preview is served from whatever loopback origin the browser used; the fixture's static
  // blog.url must not bounce the visitor to another host or port.
  if (typeof options.origin === 'string') { blog.url = options.origin; blog.homepageUrl = options.origin + '/'; }
  blog.homepageUrl ??= (blog.url || '/').replace(/\/?$/, '/');
  if (typeof options.origin === 'string' || !blog.canonicalHomepageUrl) blog.canonicalHomepageUrl = blog.homepageUrl;
  if (typeof options.origin === 'string' || !blog.searchUrl) blog.searchUrl = blog.homepageUrl + 'search';
  blog.jumpLinkMessage ??= 'Read more';

  const comments = Array.isArray(database.comments) ? database.comments : [];
  const commentsByPost = new Map();
  for (const comment of comments) {
    if (!comment || comment.postId == null || comment.postId === '') continue;
    const postId = String(comment.postId);
    if (!commentsByPost.has(postId)) commentsByPost.set(postId, []);
    commentsByPost.get(postId).push({ ...comment, author: authorData(comment.author, 'Anonymous', { avatarUrl: '' }) });
  }
  const publishedEntry = entry => entry && entry.draft !== true && entry.isPrivate !== true
    && !/^(?:draft|private|scheduled)$/i.test(String(entry.status || '').trim());
  const storedPosts = Array.isArray(database.posts) ? database.posts : [];
  const posts = storedPosts.filter(publishedEntry).map(post => enrichPost(post, blog, commentsByPost));
  const clean = pathname.replace(/\/+$/, '') || '/';
  const rawFind = list => list.find(item => item.url === clean);
  // Unpublished material stays out of lists, archives and widgets. An explicit
  // local preview of its exact permalink is still available to the editor.
  const previewPost = options.preview === true ? rawFind(storedPosts) : undefined;
  const post = posts.find(item => item.url === clean) || (previewPost ? enrichPost(previewPost, blog, commentsByPost) : undefined);
  const isHomepage = clean === '/';
  const isPost = Boolean(post);
  const isLabel = clean.startsWith('/search/label/');
  let label = null;
  if (isLabel) { try { label = decodeURIComponent(clean.slice('/search/label/'.length)); } catch { label = clean.slice('/search/label/'.length); } }
  if (label && options.labelAliases?.has(label) && !posts.some(post=>post.labels.some(item=>item.name===label))) label=options.labelAliases.get(label);

  const isSearch = clean === '/search' || (clean.startsWith('/search/') && !isLabel);
  const query = (isSearch || isLabel) ? String(options.query ?? '').trim().slice(0, 400) : '';
  const searchFold = text => String(text ?? '').normalize('NFKC').toLowerCase();
  const queryWords = searchFold(query).split(/\s+/).filter(Boolean);
  const archiveMatch = /^\/(\d{4})(?:\/(0[1-9]|1[0-2])(?:\/(0[1-9]|[12]\d|3[01]))?)?$/.exec(clean);
  const isArchive = Boolean(archiveMatch);
  const storedPages = Array.isArray(database.pages) ? database.pages : [];
  const rawPages = storedPages.filter(publishedEntry);
  const pageCandidates = options.preview === true ? storedPages : rawPages;
  const pageSource = rawFind(pageCandidates) ?? (/^\/p\/[^/]+$/.test(clean)
    ? pageCandidates.find(item => item.url?.replace(/\.html$/i, '') === clean.replace(/\.html$/i, ''))
    : undefined);
  const page = pageSource ? enrichPost(pageSource, blog, commentsByPost) : undefined;
  const notFound = !isHomepage && !isPost && !isLabel && !isSearch && !isArchive && !page;
  let visiblePosts = posts;
  if (isPost) visiblePosts = [post];
  else if (page) visiblePosts = [page]; // The Blog widget renders static pages through data:posts as well.
  else if (isLabel) visiblePosts = posts.filter(item => item.labels.some(entry => entry.name === label));
  else if (isArchive) visiblePosts = posts.filter(item => String(item.published || '').startsWith(archiveMatch.slice(1).filter(Boolean).join('-')));
  else if (notFound) visiblePosts = [];
  if (queryWords.length) visiblePosts = visiblePosts.filter(item => {
    const text = searchFold([item.title, item.summary, stripTags(item.body), ...item.labels.map(entry=>entry.name)].join(' '));
    return queryWords.every(word=>text.includes(word));
  });
  const params = options.params instanceof URLSearchParams ? options.params : new URLSearchParams();
  const positiveInt = (raw, ceiling) => /^\d{1,9}$/.test(String(raw ?? '')) &&
    Number(raw) > 0 ? Math.min(Number(raw),ceiling) : 0;
  const cursor = parsePostDate(params.get('updated-max'));
  const pageSize = positiveInt(params.get('max-results'),100) || positiveInt(blog.postsPerPage,100) || positiveInt(options.defaultPageSize,100);
  const pagination = { olderPageUrl:'', newerPageUrl:'', olderPageTitle:'Older Posts', newerPageTitle:'Newer Posts' };
  const chronological = list => [...list].sort((a,b) => {
    const earlier = Date.parse(a.timestampISO8601) || 0, later = Date.parse(b.timestampISO8601) || 0;
    return later - earlier;
  });
  const preserved = new URLSearchParams();
  for (const key of ['m','studioFrame','bar','preview','__bls_ads']) {
    const value = params.get(key);
    if (value === '0' || value === '1') preserved.set(key,value);
  }
  const pageLink = (path, inputs) => {
    if (typeof path !== 'string' || !/^\/(?![\/\\])|^\/$/.test(path) || /[\\\x00-\x20]/.test(path)) return '';
    const url = new URL(path,'http://blogger-preview.invalid');
    if (url.origin !== 'http://blogger-preview.invalid') return '';
    for (const [key,value] of inputs) url.searchParams.set(key,value);
    return url.pathname + url.search + url.hash;
  };
  if (pageSize && !isPost && !page && !notFound) {
    const ordered = chronological(cursor ? visiblePosts.filter(item => {
      const stamp = Date.parse(item.timestampISO8601);
      return Number.isFinite(stamp) && stamp < cursor.getTime();
    }) : visiblePosts);
    const requested = positiveInt(params.get('start-index'),100000) || 1;
    const lastStart = Math.floor(Math.max(0,ordered.length - 1) / pageSize) * pageSize;
    const offset = Math.min(lastStart,Math.floor((requested - 1) / pageSize)*pageSize);
    const listingLink = start => {
      const inputs = new URLSearchParams(preserved);
      if (query) inputs.set('q',query);
      if (cursor) inputs.set('updated-max',params.get('updated-max'));
      if (positiveInt(params.get('max-results'),100)) inputs.set('max-results',String(pageSize));
      if (start) inputs.set('start-index',String(start+1));
      return pageLink(clean,inputs);
    };
    if (offset) pagination.newerPageUrl = listingLink(Math.max(0,offset-pageSize));
    if (offset + pageSize < ordered.length) pagination.olderPageUrl = listingLink(offset+pageSize);
    visiblePosts = ordered.slice(offset,offset+pageSize);
  } else if (isPost) {
    const ordered=chronological(posts), index=ordered.indexOf(post);
    if (index > 0) pagination.newerPageUrl=pageLink(ordered[index-1]?.url,preserved);
    pagination.olderPageUrl=pageLink(ordered[index+1]?.url,preserved);
  }
  // A page's first visible post gets its day's title, including on filtered
  // views; further posts from that day must not repeat the title.
  const representedDates = new Set();
  visiblePosts = visiblePosts.map((entry, index) => {
    // Listing widgets can show comment counts, but only an item opens its comment records.
    const item = { ...(isPost ? entry : { ...entry, comments: [] }), isFirstPost: index === 0 };
    const day = item.timestampISO8601.slice(0,10);
    if (!day) return item;
    if (representedDates.has(day)) return { ...item, dateHeader: '', isDateStart: false };
    representedDates.add(day);
    return { ...item, isDateStart: Boolean(item.dateHeader) };
  });
  const type = isHomepage ? 'homepage' : isPost ? 'item' : page ? 'static_page' : isLabel ? 'label' : isArchive ? 'archive' : isSearch ? 'search' : 'error';
  const titleText = post?.title || page?.title || (isLabel ? label : blog.title);
  const rawDescription = (isPost ? (post?.metaDescription ?? post?.snippet) : page ? (page?.metaDescription ?? page?.snippet) : (blog.metaDescription ?? blog.description)) || '';
  const searchMessage = isLabel ? `Showing posts with label ${label}` : isSearch && query ? `Showing posts matching ${query}` : '';
  const view = {
    isHomepage, isPost, isSingleItem: isPost || Boolean(page), isPage: Boolean(page), isMultipleItems: !(isPost || page || notFound),
    isLabelSearch: isLabel, isSearch, isArchive, isError: notFound, isLayoutMode: false, isPreview: options.preview === true,
    type, url: clean, titleEscaped: titleText,
    description: boxedString(rawDescription),
    featuredImage: (isPost ? post?.featuredImage : page ? page?.featuredImage : visiblePosts[0]?.featuredImage) || '',
    postId: isPost ? (post?.id ?? '') : '',
    pageId: page ? (page?.id ?? '') : '',
    search: { label, query, resultsMessage: searchMessage, resultsMessageHtml: escapeHtml(searchMessage) },
    archive: isArchive ? { year: Number(archiveMatch[1]), month: archiveMatch[2] ? Number(archiveMatch[2]) : null, day: archiveMatch[3] ? Number(archiveMatch[3]) : null, rangeMessage: archiveMatch.slice(1).filter(Boolean).join('-') } : { year: null, month: null, day: null, rangeMessage: '' }
  };
  view.title = { escaped: view.titleEscaped, toString() { return this.escaped || ''; } };
  blog.metaDescription ??= rawDescription;
  blog.pageType = type === 'item' ? 'item' : type === 'static_page' ? 'static_page' : ['homepage','search','label'].includes(type) ? 'index' : type;
  blog.pageName = titleText || '';
  blog.pageTitle = isHomepage ? blog.title : `${titleText} | ${blog.title}`;
  const currentQuery = new URLSearchParams();
  if (query) currentQuery.set('q', query);
  const currentPath = clean + (currentQuery.size ? '?' + currentQuery : '');
  try {
    const current = new URL(blog.homepageUrl);
    current.pathname = clean; // a path must never be interpreted as a new authority
    current.search = currentQuery.toString();
    current.hash = '';
    blog.canonicalUrl = current.href;
  } catch { blog.canonicalUrl = currentPath.replace(/^\/{2,}/,'/'); }
  // Keep the homepage/root available to asset code, but expose the current document to a theme.
  blog.url = blog.canonicalUrl;
  blog.searchLabel = label || '';
  blog.searchQuery = query;
  // Count each published article once for each of its labels, even when a
  // feed lists the same label twice. Avoid a full post scan for every label.
  const labelTotals = new Map();
  let maxCount = 1;
  for (const item of posts) {
    for (const name of new Set(item.labels.map(entry => entry.name))) {
      const count = (labelTotals.get(name) || 0) + 1;
      labelTotals.set(name, count);
      if (count > maxCount) maxCount = count;
    }
  }
  const labelNames = [...labelTotals.keys()].sort();
  const blogRoot = String(blog.homepageUrl || '').replace(/\/+$/, '');
  // Blogger gives every label an absolute url, its post count and a 1-5 cloud size.
  const labelCounts = labelNames.map(name => {
    const count = labelTotals.get(name);
    return withToString({ name, url: `${blogRoot}/search/label/${encodeURIComponent(name)}`, count, cssSize: Math.max(1, Math.min(5, Math.ceil(count / maxCount * 5))) }, name);
  });
  const monthBuckets = new Map(), yearBuckets = new Map();
  for (const entry of posts) {
    const match = /^([0-9]{4})-(0[1-9]|1[0-2])-/.exec(String(entry.published || ''));
    if (!match) continue;
    const [, year, month] = match;
    const key = year + '-' + month;
    if (!monthBuckets.has(key)) monthBuckets.set(key, []);
    monthBuckets.get(key).push(entry);
  }
  const archive = [...monthBuckets.keys()].sort().reverse().map(key => {
    const [year, month] = key.split('-'), items = monthBuckets.get(key);
    const entry = {name:key, url:`/${year}/${month}`, count:items.length, 'post-count':items.length, posts:items};
    if (!yearBuckets.has(year)) yearBuckets.set(year, []);
    yearBuckets.get(year).push(entry);
    return entry;
  });
  const archiveHierarchy = [...yearBuckets].map(([year, units]) => {
    const count = units.reduce((total, unit) => total + unit.count, 0);
    return {name:year, url:'/' + year, data:units, count, 'post-count':count};
  });
  const pages = rawPages.map(item => ({ ...item }));
  return { blog, view, pagination, posts: visiblePosts, allPosts: posts, post: post || page || null, pages, labels: labelCounts, archive, archiveHierarchy, widgets: database.widgets || {}, label };
}

export async function loadPageScope(file, pathname) {
  return createPageScope(JSON.parse(await readFile(file, 'utf8')), pathname);
}
