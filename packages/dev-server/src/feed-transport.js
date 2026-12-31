// Some published themes always build HTTPS feed URLs. The local preview serves
// public mock feeds over HTTP. Adjust only read-only JSON requests back to this
// same loopback server, without fetching external URLs. A narrowly validated
// jQuery-generated JSONP callback can be served within the opaque preview.
export function installFeedTransport(win = window, frameToken = null) {
  const page = win.location;
  const host = page.hostname;
  if (page.protocol !== 'http:' || !['127.0.0.1','localhost','[::1]'].includes(host) || !page.port) return;
  const language=new win.URL(page.href).searchParams.get('__bls_lang');
  const localized=language==='ar'||language==='en';
  const local = (raw, method) => {
    if (!/^(?:GET|HEAD)$/i.test(method || 'GET')) return null;
    try {
      const url = new win.URL(raw, page.href);
      // Concatenating Blogger's trailing-slash homepage URL with /feeds is common.
      url.pathname = url.pathname.replace(/^\/{2,}(?=feeds\/posts\/(?:default|summary)(?:\/|$))/, '/');
      if ((url.protocol !== 'https:' && !((frameToken||localized) && url.protocol === 'http:')) || url.host !== page.host || url.username || url.password ||
          !/^\/feeds\/(?:posts\/(?:default|summary)(?:\/-\/[^/]+(?:\/[^/]+)*)?|pages\/default\/\d{1,32})\/?$/.test(url.pathname)) return null;
      const types = url.searchParams.getAll('alt');
      if (types.length !== 1 || types[0] !== 'json') return null;
      if (url.searchParams.has('callback')) {
        // jQuery's getJSON(...callback=?) chooses XHR when the URL is same-host.
        // Allow only the generated identifier, only in an isolated local preview.
        if (!frameToken || !/^\/feeds\/posts\//.test(url.pathname) ||
            url.searchParams.getAll('callback').length !== 1 ||
            !/^jQuery\d{1,48}_\d{1,20}$/.test(url.searchParams.get('callback'))) return null;
        url.searchParams.set('alt','json-in-script');
      }
      if (localized) url.searchParams.set('__bls_lang',language);
    if (frameToken) url.searchParams.set('__bls_feed',frameToken);
      return page.origin + url.pathname + url.search;
    } catch { return null; }
  };
  const fetch = win.fetch;
  if (typeof fetch === 'function') win.fetch = function(input, options) {
    const request = typeof win.Request === 'function' && input instanceof win.Request;
    const mapped = local(request ? input.url : input, options?.method ?? (request ? input.method : 'GET'));
    if (!mapped) return fetch.apply(this,arguments);
    return fetch.call(this, request ? new win.Request(mapped,input) : mapped, options);
  };
  const proto = win.XMLHttpRequest?.prototype;
  if (typeof proto?.open === 'function') {
    const open = proto.open;
    const mappedRequests = new WeakSet();
    proto.open = function(method, url, ...rest) {
      const mapped = local(url,method);
      if (mapped) mappedRequests.add(this); else mappedRequests.delete(this);
      return open.call(this,method,mapped || url,...rest);
    };
    if (typeof proto.setRequestHeader === 'function') {
      const set = proto.setRequestHeader;
      proto.setRequestHeader = function(name, value) {
        // A local read-only feed needs no non-simple jQuery XHR marker.
        if (mappedRequests.has(this) && String(name).toLowerCase()==='x-requested-with') return;
        return set.call(this,name,value);
      };
    }
  }
}
