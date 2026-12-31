// Local equivalent of Blogger's head feed discovery, not its hosted API, branding or scripts.
const esc = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tokenPattern = /<!--[\s\S]*?(?:-->|$)|<(script|style|title|textarea|template|noscript)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|<(meta|link)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const attrPattern = /([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/g;

function publishedUrl(raw, base) {
  if (!raw) return null;
  try {
    const u=new URL(raw,base);
    return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u : null;
  } catch { return null; }
}

export function addHeadMetadata(html, blog, view, slots) {
  if ((!slots.all && !slots.feeds) || !blog || view?.isError || view?.isLayoutMode || /^x-content-/.test(blog.view || '')) return html;
  const base = publishedUrl(blog.homepageUrl || blog.url);
  if (!base) return html;
  let canonical = false, encoding = false;
  const feedTypes = new Set();
  for (const match of html.matchAll(tokenPattern)) {
    const tag = match[2]?.toLowerCase();
    if (!tag) continue;
    const attrs = new Map([...match[3].matchAll(attrPattern)].map(m => [m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '']));
    if (tag === 'meta') {
      if (attrs.has('charset') || (attrs.get('http-equiv') || '').toLowerCase() === 'content-type') encoding = true;
    } else {
      const rel = (attrs.get('rel') || '').toLowerCase().split(/\s+/);
      if (rel.includes('canonical')) canonical = true;
      if (rel.includes('alternate') && attrs.get('href')) feedTypes.add((attrs.get('type') || '').split(';')[0].trim().toLowerCase());
    }
  }
  const title=blog.title || 'Blog';
  let before='', after='';
  if (slots.all && !encoding) before='<meta charset="utf-8">';
  if (slots.all && !canonical) {
    const url=publishedUrl(blog.canonicalUrl || view?.url,base);
    if (url && url.origin===base.origin) {
      url.hash='';
      after+=`<link rel="canonical" href="${esc(url.href)}">`;
    }
  }
  const url=new URL('/feeds/posts/default',base);
  for (const [type,label,query] of [['application/atom+xml','Atom',''],['application/rss+xml','RSS','?alt=rss']]) {
    if (!feedTypes.has(type)) after+=`<link rel="alternate" type="${type}" title="${esc(title)} - ${label}" href="${esc(url.href+query)}">`;
  }
  return before+html+after;
}
