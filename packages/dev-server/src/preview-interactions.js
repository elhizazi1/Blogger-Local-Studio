// Local compatibility for recognizable DOM contracts. Leave native HTML and
// working theme handlers in charge; never enable remote scripts or frame capabilities.
export function previewInteractions({offline = false} = {}) {
  const doc = document;
  const q = (selector, root = doc) => root.querySelector(selector);
  const later = (event, read, write) => {
    const before = read();
    requestAnimationFrame(() => { if (!event.defaultPrevented && read() === before) write(); });
  };
  const declared = control => {
    const id = control?.getAttribute('data-toggle') || control?.getAttribute('data-select');
    if (!id || !/^[\w:-]+$/.test(id)) return null;
    const matches = Array.from(doc.querySelectorAll('#' + CSS.escape(id)));
    if (control.matches('.sidenav-btn')) return matches.find(el=>el.matches('.Sidenav')) || null;
    if (control.matches('.modal-btn')) return matches.find(el=>el.matches('.modal') && el.closest('.modal_outer')) || null;
    if (control.matches('.dropdown-btn')) {
      // Hybrid layouts can duplicate the same dropdown id for mobile/desktop.
      // Prefer the populated panel paired with this particular trigger.
      const options = matches.filter(el=>el.matches('.dropdown-menu'));
      return options.find(el=>el.parentElement === control.parentElement && el.childElementCount) ||
        options.find(el=>el.childElementCount) || options.find(el=>el.parentElement === control.parentElement) || options[0] || null;
    }
    return null;
  };
  const controlSelector = 'button.sidenav-btn[data-toggle],button.modal-btn[data-toggle],button.dropdown-btn[data-toggle],button.dropdown-btn[data-select]';
  const openClass = 'bls-control-open';
  const style = doc.createElement('style');
  style.textContent = `
    .Sidenav.bls-control-open{display:block!important;transform:translateX(0)!important;overflow:auto;max-inline-size:min(92vw,380px)}
    .modal_outer.bls-control-open{display:flex!important;position:fixed!important;inset:0!important;z-index:2147483640!important;align-items:center;justify-content:center;box-sizing:border-box;padding:16px;background:#0007}
    .modal_outer.bls-control-open .modal.bls-control-open{display:block!important;transform:none!important;visibility:visible!important;max-inline-size:100%;max-block-size:80dvh;overflow:auto}
    .dropdown-menu.bls-control-open{display:block!important;visibility:visible!important;opacity:1!important}
    .bls-local-submenu-toggle{margin-inline-start:6px;background:transparent;color:inherit;border:1px solid currentColor;border-radius:5px;min-width:28px;cursor:pointer}
    .bls-local-submenu-open{display:block!important;visibility:visible!important;opacity:1!important;transform:none!important}
    .Sidenav.bls-control-open .bls-local-submenu-open{position:static!important;max-inline-size:100%}
  `;
  doc.head.append(style);
  const triggerFor = new WeakMap();
  const nativeAdded = new WeakMap();
  const isOpen = panel => panel.classList.contains(openClass);
  const sync = (panel, opened) => {
    for (const button of doc.querySelectorAll(controlSelector)) {
      if (declared(button) === panel) button.setAttribute('aria-expanded', String(opened));
    }
  };
  function closeControl(panel, restoreFocus = false) {
    if (!isOpen(panel)) return;
    panel.classList.remove(openClass);
    if (nativeAdded.has(panel)) { panel.classList.remove(nativeAdded.get(panel)); nativeAdded.delete(panel); }
    if (panel.matches('.modal')) panel.closest('.modal_outer')?.classList.remove(openClass);
    sync(panel,false);
    if (restoreFocus) triggerFor.get(panel)?.focus({preventScroll:true});
  }
  function toggleControl(panel,trigger) {
    if (isOpen(panel)) return closeControl(panel,true);
    for (const other of doc.querySelectorAll('.Sidenav.'+openClass+',.modal.'+openClass+',.dropdown-menu.'+openClass)) closeControl(other);
    triggerFor.set(panel,trigger);
    panel.classList.add(openClass);
    const native = panel.matches('.dropdown-menu') ? 'visible' : 'active';
    if (!panel.classList.contains(native)) { panel.classList.add(native); nativeAdded.set(panel,native); }
    if (panel.matches('.modal')) {
      panel.closest('.modal_outer')?.classList.add(openClass);
      q('input[name=q]',panel)?.focus({preventScroll:true});
    }
    sync(panel,true);
  }
  function accPair(control) {
    if (!control?.matches('.accordion-widget > .acc-head')) return null;
    const content = control.nextElementSibling;
    return content?.matches('.acc-body') ? content : null;
  }
  function accState(control) {
    return control.classList.contains('open') || control.classList.contains('opened');
  }
  let sequence = 0;
  for (const header of doc.querySelectorAll('.accordion-widget > .acc-head')) {
    const panel = accPair(header);
    if (!panel) continue;
    if (!header.matches('button,a,input,[tabindex]')) header.tabIndex = 0;
    if (!header.matches('button,[role]')) header.setAttribute('role', 'button');
    if (!panel.id) {
      let id;
      do { id = 'bls-accordion-' + ++sequence; } while (doc.getElementById(id));
      panel.id = id;
    }
    header.setAttribute('aria-controls', panel.id);
    header.setAttribute('aria-expanded', String(accState(header)));
  }
  for (const button of doc.querySelectorAll(controlSelector)) {
    const panel = declared(button);
    if (panel) { button.setAttribute('aria-controls',panel.id); button.setAttribute('aria-expanded','false'); }
  }
  // List sections supplied by hybrid templates often depend on their hosted
  // menu binding. Provide a local disclosure only for a real nested list.
  for (const item of doc.querySelectorAll('nav.menu-bar li.sub-menu,nav.menu-bar li.itemsWrapped,.Sidenav li.sub-menu,.Sidenav li.itemsWrapped')) {
    const list = Array.from(item.children).find(child=>child.matches('ul,ol'));
    const label = Array.from(item.children).find(child=>child.matches('a'));
    if (!list || !label || item.querySelector(':scope > button')) continue;
    // A column in the authored mega menu is a group heading with already
    // visible entries, not another disclosure. Keep its link and layout.
    if (item.matches('.chunked-menu > li.itemsWrapped') &&
        list.querySelector(':scope > li.subItem')) continue;
    const arrow = getComputedStyle(label,'::after');
    const hasAuthoredArrow = arrow.content !== 'none' && arrow.content !== 'normal' &&
      (arrow.maskImage !== 'none' || (arrow.webkitMaskImage && arrow.webkitMaskImage !== 'none'));
    if (hasAuthoredArrow) {
      const placeholder = /^(?:#|javascript:;?)$/i.test(label.getAttribute('href') || '');
      label.setAttribute('aria-expanded','false');
      if (placeholder) label.setAttribute('role','button');
      const toggle = event => {
        if (event.defaultPrevented) return;
        event.preventDefault();
        const open = list.classList.toggle('bls-local-submenu-open');
        label.classList.toggle('expanded',open);
        label.setAttribute('aria-expanded', String(open));
      };
      label.addEventListener('click',event=>{
        const r = label.getBoundingClientRect(), css=getComputedStyle(label);
        const fromEnd = css.direction === 'rtl' ? event.clientX-r.left : r.right-event.clientX;
        if (placeholder || (event.detail > 0 && fromEnd >= 0 && fromEnd <= 48)) toggle(event);
      });
      label.addEventListener('keydown',event=>{
        if (event.key === 'ArrowDown' || (placeholder && event.key === ' ')) toggle(event);
      });
      continue;
    }
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'bls-local-submenu-toggle';
    button.textContent = '▾';
    button.setAttribute('aria-expanded','false');
    button.setAttribute('aria-label',label.textContent.trim());
    label.after(button);
    const toggle = () => button.setAttribute('aria-expanded',String(list.classList.toggle('bls-local-submenu-open')));
    button.addEventListener('click',toggle);
    if (/^(?:#|javascript:;?)$/i.test(label.getAttribute('href') || '')) label.addEventListener('click',event=>{event.preventDefault();toggle();});
  }
  doc.addEventListener('click', event => {
    if (event.button !== 0) return;
    const target = event.target;
    const trigger = target.closest?.(controlSelector);
    const panel = declared(trigger);
    const closer = target.closest?.('button.sidenav-close-btn,button.modal-close');
    const closePanel = closer?.closest('.Sidenav,.modal');
    if (panel) {
      const visible = () => {
        const r = panel.getBoundingClientRect(), css = getComputedStyle(panel);
        return css.visibility === 'visible' && Number(css.opacity) > 0 && r.width > 1 && r.height > 1 &&
          r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight;
      };
      const before = visible(), fallback = isOpen(panel);
      // Allow a native handler to finish; a cancelled click alone is not proof
      // of a working menu for these explicit type=button controls.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (panel.isConnected && fallback === isOpen(panel) && before === visible()) toggleControl(panel,trigger);
      }));
    }
    else if (closePanel) closeControl(closePanel,true);
    else if (target.classList?.contains('modal_outer')) {
      const active = q('.modal.'+openClass,target);
      if(active) closeControl(active,true);
    } else {
      for (const menu of doc.querySelectorAll('.dropdown-menu.'+openClass)) if (!menu.contains(target)) closeControl(menu);
    }
    if (event.defaultPrevented) return;
    const header = target.closest?.('.accordion-widget > .acc-head');
    if (accPair(header)) {
      const widget = header.parentElement;
      const headings = Array.from(widget.children).filter(el => accPair(el));
      later(event, () => headings.map(h => accState(h) + ':' + getComputedStyle(accPair(h)).display).join('|'), () => {
        const next = !accState(header);
        for (const h of headings) {
          const expanded = h === header && next;
          h.classList.remove('open');
          h.classList.toggle('opened', expanded);
          h.setAttribute('aria-expanded', String(expanded));
          // Some themes hide panels through a general-sibling selector: ensure
          // an opened item later in the group can actually become visible.
          const p = accPair(h);
          p.style.display = expanded ? 'block' : 'none';
        }
      });
    }
  }, true);
  doc.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0) return;
    const link = event.target.closest?.('a[href]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.hasAttribute('download')) return;
    const mode = new URL(location.href);
    if (mode.searchParams.get('studioFrame') !== '1') return;
    let destination;
    try { destination = new URL(link.getAttribute('href'), location.href); } catch { return; }
    if (destination.origin !== location.origin || !/^\/(?:p\/[^/]+|\d{4}(?:\/\d{2}){0,2})\/?$/.test(destination.pathname) ||
        !['','_self','_top','_parent'].includes((link.target || '').toLowerCase())) return;
    event.preventDefault();
    for (const key of ['m','studioFrame','bar','preview']) {
      if (mode.searchParams.has(key) && !destination.searchParams.has(key)) destination.searchParams.set(key, mode.searchParams.get(key));
    }
    location.assign(destination.href);
  });
  doc.addEventListener('change', event => {
    if (event.defaultPrevented || !event.target.matches?.('select[data-bls-archive-menu="true"]')) return;
    if (!/^\/\d{4}(?:\/\d{2}){0,2}$/.test(event.target.value)) return;
    const url = new URL(event.target.value, location.href), current = new URL(location.href);
    for (const key of ['m','studioFrame','bar','preview']) {
      if (current.searchParams.has(key)) url.searchParams.set(key,current.searchParams.get(key));
    }
    location.assign(url.href);
  });
  // A recognizable hosted translation gadget may take significantly longer than
  // the local renderer. Never suppress its native loading indicator or report a
  // failure just because the remote language catalogue is still being fetched.
  const translateToggle = doc.getElementById('forTranslate');
  const translateConfig = doc.getElementById('json:translateconfig');
  const translatePanel = q('.wTrans .transC');
  if (translateConfig?.type === 'application/json' && translateToggle?.type === 'checkbox' && translatePanel) {
    const outer = translatePanel.closest('.wTrans');
    const language = doc.documentElement.lang || navigator.language || 'en';
    const ar = /^ar(?:-|$)/i.test(language);
    let config = {};
    try { const parsed=JSON.parse(translateConfig.textContent); if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))config=parsed; } catch {}
    const names = config.nm && typeof config.nm==='object' && !Array.isArray(config.nm) ? config.nm : {};
    const excluded = new Set(Array.isArray(config.el)?config.el:[]);
    const languageCodes = [...new Set(Array.isArray(config.il)?config.il:[])].filter(code=>typeof code==='string'&&/^[a-z]{2,3}(?:-[A-Za-z]{2,8})?$/.test(code)&&!excluded.has(code)).slice(0,100);
    let timer, watch, notice, timedOut=false;
    const initSucceeded = () => Boolean(translatePanel.querySelector('button[data-code]'));
    const removeNotice = () => { notice?.remove(); notice=undefined; outer?.classList.remove('bls-translation-open'); };
    const clear = () => { clearTimeout(timer); watch?.disconnect(); removeNotice(); timedOut=false; };
    const showState = () => {
      if(!translateToggle.checked){clear();return;}
      if(initSucceeded()){clear();return;}
      const disconnected=offline||!navigator.onLine;
      const failed=!!translatePanel.querySelector('.n.e')||timedOut;
      const state=disconnected?'offline':failed?'failed':'loading';
      // Prefer the actual theme's loading UI whenever it is visible.
      if(state==='loading' && translatePanel.querySelector('.n.w') && outer&&!outer.hidden){removeNotice();return;}
      if(notice?.isConnected && notice.dataset.state===state)return;
      removeNotice();
      notice=doc.createElement('div');notice.className='bls-translation-status notranslate';notice.dataset.state=state;notice.setAttribute('role','status');notice.dir=ar?'rtl':'ltr';
      const message=doc.createElement('p');
      message.textContent=state==='offline'?(ar?'تحتاج ترجمة القالب إلى الوضع المتصل (Online).':'Theme translation requires Online mode.'):state==='failed'?(ar?'لم تستجب خدمة Google Translate بعد. تحقق من الاتصال وأعد تحميل المعاينة للمحاولة مجدداً.':'Google Translate has not responded. Check your connection and reload the preview to retry.'):(ar?'جارٍ تحميل لغات الترجمة من Google…':'Loading translation languages from Google…');
      notice.append(message);
      if(languageCodes.length){
        const heading=doc.createElement('small');heading.textContent=ar?'اللغات المهيأة في القالب (غير متاحة للاختيار بعد)': 'Languages configured in the theme (not selectable yet)';notice.append(heading);
        const list=doc.createElement('ul');let displayNames;try{displayNames=new Intl.DisplayNames([language],{type:'language'});}catch{}
        for(const code of languageCodes){const item=doc.createElement('li');let name=code;try{name=displayNames?.of(code)||code;}catch{}item.textContent=Object.hasOwn(names,code)&&typeof names[code]==='string'?names[code].slice(0,100):name;item.dir='auto';list.append(item);}notice.append(list);
      }
      translatePanel.append(notice);outer?.classList.add('bls-translation-open');
    };
    const start = () => {
      clear();
      if (!translateToggle.checked || initSucceeded()) return;
      watch = new MutationObserver(showState);
      watch.observe(translatePanel,{childList:true,subtree:true});
      showState();
      if(!offline&&navigator.onLine)timer=setTimeout(()=>{timedOut=true;showState();},45000);
    };
    const translationStyle = doc.createElement('style');
    translationStyle.textContent = '.wTrans.bls-translation-open{display:block!important;visibility:visible!important;opacity:1!important;transform:scale(1)!important}.bls-translation-status{padding:8px;font:inherit;color:inherit;white-space:normal}.bls-translation-status p{margin:0 0 8px;line-height:1.5}.bls-translation-status small{display:block;opacity:.75;line-height:1.4}.bls-translation-status ul{list-style:none;margin:6px 0 0;padding:0;max-height:145px;overflow:auto;opacity:.7}.bls-translation-status li{padding:3px 0;overflow-wrap:anywhere}.transC:has(>.bls-translation-status)>.n.e{display:none!important}';
    doc.head.append(translationStyle);
    translateToggle.addEventListener('change', start);
    window.addEventListener('online',()=>{if(translateToggle.checked)start();});
    window.addEventListener('offline',()=>{if(translateToggle.checked)start();});
    if (translateToggle.checked) start();

    // Google's native widget can populate its own choices in the sandbox but
    // may subsequently require a frame blocked by Studio's isolation policy.
    // Report that specific failure instead of pretending the selected language
    // was applied. Never grant same-origin or frame privileges to imported XML.
    let translationAttempt=0, blockedNotice, blockedTimer;
    const removeBlocked=()=>{clearTimeout(blockedTimer);blockedNotice?.remove();blockedNotice=undefined;};
    const translated=()=>doc.documentElement.classList.contains('translated-ltr')||doc.documentElement.classList.contains('translated-rtl');
    translatePanel.addEventListener('click',event=>{
      const button=event.target.closest?.('button[data-code]');
      if(!button)return;
      removeBlocked();translationAttempt=button.getAttribute('data-code')==='page'?0:Date.now();
    },true);
    doc.addEventListener('securitypolicyviolation',event=>{
      if(!translationAttempt||Date.now()-translationAttempt>30000||event.effectiveDirective!=='frame-src')return;
      clearTimeout(blockedTimer);
      blockedTimer=setTimeout(()=>{
        if(translated()||blockedNotice?.isConnected)return;
        blockedNotice=doc.createElement('p');blockedNotice.className='bls-translation-status notranslate';blockedNotice.setAttribute('role','status');blockedNotice.dir=ar?'rtl':'ltr';
        blockedNotice.textContent=ar?'اختيار اللغة متاح، لكن خدمة Google تتطلب إطاراً محظوراً لحماية المعاينة. جرّب ترجمة الصفحة من المتصفح أو اختبر القالب المنشور على Blogger.':'Language selection is available, but Google needs a frame blocked by preview isolation. Try your browser’s page translation or test the published Blogger theme.';
        translatePanel.append(blockedNotice);
      },1500);
    });
    new MutationObserver(()=>{if(translated())removeBlocked();}).observe(doc.documentElement,{attributes:true,attributeFilter:['class']});
  }
  doc.addEventListener('keydown', event => {
    if (event.defaultPrevented) return;
    const el = event.target;
    if (!el.matches?.('button,a,input') && accPair(el) && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault(); el.click();
    }
    if (event.key === 'Escape') {
      for (const el of doc.querySelectorAll('.Sidenav.'+openClass+',.modal.'+openClass+',.dropdown-menu.'+openClass)) closeControl(el,true);
    }
  });
}
