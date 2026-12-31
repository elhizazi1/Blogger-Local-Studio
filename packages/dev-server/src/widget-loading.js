// A preview-owned status for declarative feed slots. Never fetch or evaluate
// a theme's hosted code, or substitute content behind its own access checks.
export function showStalledWidgets({offline = false, delay = 6500} = {}) {
  const doc = document;
  const widgetSlots = '[data-fetch]';
  const loaderClass = 'posts-loading';
  const slots = [];
  for (const slot of doc.querySelectorAll(widgetSlots)) {
    if (slots.length >= 48) break;
    const spec = (slot.getAttribute('data-fetch') || '').trim();
    if (!/^[a-z][a-z0-9-]{0,31}\[[^\[\]\r\n<>]{1,160}\]\d{1,3}$/i.test(spec)) continue;
    const direct = Array.from(slot.children).find(child => child.classList.contains(loaderClass));
    const beforeSlider = slot.closest('.splide')?.previousElementSibling;
    const spinner = direct || (beforeSlider?.classList.contains(loaderClass) ? beforeSlider : null);
    if (spinner) slots.push({slot, spinner, spec});
  }
  if (!slots.length) return;
  const ar = /^(ar)(-|$)/i.test(doc.documentElement.lang || navigator.language || '');
  const message = offline || !navigator.onLine
    ? (ar ? 'هذا القسم لم يُحمَّل في المعاينة دون إنترنت.' : 'This section did not load in the offline preview.')
    : (ar ? 'تعذّر تحميل هذا القسم في المعاينة المحلية.' : 'This section could not load in the local preview.');
  const style = doc.createElement('style');
  style.textContent = '.bls-feed-spinner-stalled{display:none!important}.bls-feed-status{box-sizing:border-box;display:block;align-self:center;min-inline-size:0;max-inline-size:100%;margin:8px;padding:6px 10px;border:1px solid currentColor;border-radius:8px;color:inherit;font:13px/1.5 system-ui,sans-serif;white-space:normal;overflow-wrap:break-word}';
  doc.head.append(style);
  // Keep both references intact for the theme; if it loads later, remove
  // only our status and let the native widget take over.
  const isEmpty = ({slot, spinner, spec}) =>
    slot.isConnected && spinner.isConnected && slot.getAttribute('data-fetch')?.trim() === spec &&
    !Array.from(slot.children).some(el => el !== spinner && !el.classList.contains('bls-feed-status')) &&
    !Array.from(slot.childNodes).some(n => n.nodeType === 3 && n.textContent.trim());
  setTimeout(() => {
    for (const item of slots) {
      if (!isEmpty(item) || item.spinner.hidden || getComputedStyle(item.spinner).display === 'none') continue;
      const notice = doc.createElement('span');
      notice.className = 'bls-feed-status';
      notice.textContent = message;
      notice.setAttribute('role','status');
      notice.dir = ar ? 'rtl' : 'ltr';
      item.spinner.classList.add('bls-feed-spinner-stalled');
      item.spinner.before(notice);
      const restore = () => {
        if (isEmpty(item) && !item.spinner.hidden) return;
        observer.disconnect();
        clearTimeout(expiration);
        item.spinner.classList.remove('bls-feed-spinner-stalled');
        notice.remove();
      };
      const observer = new MutationObserver(restore);
      const expiration = setTimeout(() => observer.disconnect(), 180000);
      observer.observe(item.slot, {childList:true, attributes:true, attributeFilter:['data-fetch']});
      if (item.spinner.parentElement !== item.slot) observer.observe(item.spinner.parentElement, {childList:true});
      observer.observe(item.spinner,{attributes:true,attributeFilter:['hidden']});
    }
  }, delay);
}
