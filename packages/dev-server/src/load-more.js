// Local support for templates that already declare a Blog feed and a
// load-more button. This keeps their markup, styles, and page controls.
export function wireLocalLoadMore() {
  const selector = 'button.loadMore[data-fetch]';
  const page = new URL(location.href);
  const doc = document;
  const seenPages = new WeakMap();
  const active = new WeakSet();
  const safeNext = raw => {
    if (!raw || raw.length > 2000) return null;
    try {
      const url = new URL(raw,page);
      if (url.origin !== page.origin || url.pathname !== page.pathname || url.username || url.password ||
          !['start-index','updated-max'].some(key=>url.searchParams.has(key))) return null;
      return url;
    } catch { return null; }
  };
  const feedOf = widget => Array.from(widget.querySelectorAll('.blog-posts')).find(list =>
    Array.from(list.children).some(el=>el.matches('article.post-outer')));
  const articleKey = article => article.getAttribute('data-post-id') || article.id ||
    article.querySelector('.post-title a[href],.entry-title a[href]')?.getAttribute('href') ||
    article.getAttribute('aria-labelledby');
  const importPost = article => {
    const clean = doc.importNode(article,true);
    for (const element of clean.querySelectorAll('script,iframe,object,embed,base,meta,link,style,form')) element.remove();
    for (const element of [clean,...clean.querySelectorAll('*')]) {
      for (const attr of [...element.attributes]) {
        if (/^on/i.test(attr.name) || (/(?:^|:)href$|^(?:src|srcdoc)$/i.test(attr.name) &&
            /^\s*(?:javascript|vbscript):/i.test(attr.value))) element.removeAttribute(attr.name);
      }
    }
    return clean;
  };
  doc.addEventListener('click',async event=>{
    const button = event.target.closest?.(selector);
    const pager = button?.closest('.blogPager');
    const widget = pager?.closest('.widget.Blog');
    const target = widget && feedOf(widget);
    const next = button && safeNext(button.getAttribute('data-fetch'));
    if (!target || !next) return;
    // This is an explicitly marked local page, not the site's hosted widget
    // request. Prevent the template and preview from appending it twice.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (active.has(button)) return;
    if (!seenPages.has(button)) seenPages.set(button,new Set());
    const seen = seenPages.get(button);
    if (seen.has(next.href)) return;
    const fragment = new URL(next);
    fragment.searchParams.set('view','x-content-pagination');
    for (const key of ['m','studioFrame','bar','preview','__bls_lang']) {
      if (page.searchParams.has(key)) fragment.searchParams.set(key,page.searchParams.get(key));
    }
    active.add(button);
    button.disabled = true; button.setAttribute('aria-busy','true');
    const status = pager.querySelector('.loading-post');
    status?.classList.remove('hide');
    try {
      const res = await fetch(fragment.href,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)});
      if (!res.ok || !res.headers.get('content-type')?.startsWith('text/html')) throw new Error('invalid fragment');
      const incoming = new DOMParser().parseFromString(await res.text(),'text/html');
      const remote = incoming.getElementById(widget.id);
      const feed = remote && feedOf(remote);
      if (!feed || !target.isConnected) throw new Error('fragment missing Blog feed');
      const keys = new Set(Array.from(target.children).filter(n=>n.matches('article.post-outer')).map(articleKey).filter(Boolean));
      const posts = doc.createDocumentFragment();
      for (const article of feed.children) {
        if (!article.matches('article.post-outer')) continue;
        const key = articleKey(article);
        if (key && keys.has(key)) continue;
        if (key) keys.add(key);
        posts.appendChild(importPost(article));
      }
      const added = posts.childElementCount;
      target.appendChild(posts);
      seen.add(next.href);
      const later = added && safeNext(remote.querySelector('.blogPager '+selector)?.getAttribute('data-fetch'));
      if (later && !seen.has(later.href)) {
        button.setAttribute('data-fetch',later.pathname+later.search);
      } else {
        button.querySelector('.loadmore-text')?.classList.add('hide');
        const end = button.querySelector('.nomore-posts');
        if (end) end.classList.remove('hide');
        else button.hidden = true;
        button.removeAttribute('data-fetch');
      }
    } catch {
      // Leave the same URL available for a manual retry, without a stuck spinner.
    } finally {
      status?.classList.add('hide');
      button.removeAttribute('aria-busy');
      button.disabled = !button.hasAttribute('data-fetch');
      active.delete(button);
    }
  },true);
}
