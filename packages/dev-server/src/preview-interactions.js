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
  // Plus UI opens a native checkbox panel but populates its language choices
  // asynchronously through a hosted integration. Keep the theme in charge
  // and expose a local failure state if initialization never completes.
  const translateToggle = doc.getElementById('forTranslate');
  const translateConfig = doc.getElementById('json:translateconfig');
  const translatePanel = q('.wTrans .transC');
  if (translateConfig?.type === 'application/json' && translateToggle?.type === 'checkbox' && translatePanel) {
    const language = doc.documentElement.lang || navigator.language || 'en';
    const ar = /^ar(?:-|$)/i.test(language);
    let timer, watch, notice;
    const initSucceeded = () => Boolean(translatePanel.querySelector('button[data-code]'));
    const clear = () => {
      clearTimeout(timer);
      watch?.disconnect();
      notice?.remove();
      notice = undefined;
      translatePanel.classList.remove('bls-translation-failed');
    };
    const showFailure = () => {
      if (!translateToggle.checked || initSucceeded() || notice?.isConnected) return;
      const status = doc.createElement('p');
      status.className = 'n bls-translation-status';
      status.setAttribute('role','status');
      status.dir = ar ? 'rtl' : 'ltr';
      status.textContent = offline || !navigator.onLine
        ? (ar ? 'ترجمة القالب تحتاج إلى الإنترنت.' : 'Theme translation needs an internet connection.')
        : (ar ? 'ما تحمّلاتش ترجمة القالب فالمعاينة المحلية. فتح المعاينة فتبويب مستقل وجرّب الترجمة من المتصفح إلا كانت متاحة.' : 'Theme translation did not load in the local preview. Open the preview in a separate tab and try your browser’s page translation if available.');
      // Preserve late success, including a theme replacing the panel contents.
      translatePanel.classList.add('bls-translation-failed');
      notice = doc.body.appendChild(status);
    };
    const start = () => {
      clear();
      if (!translateToggle.checked || initSucceeded()) return;
      watch = new MutationObserver(() => {
        if (initSucceeded()) clear();
      });
      watch.observe(translatePanel,{childList:true,subtree:true});
      if (offline || !navigator.onLine) showFailure();
      else timer = setTimeout(showFailure, 6500);
    };
    const style = doc.createElement('style');
    style.textContent = '.bls-translation-failed > .n:not(.bls-translation-status){display:none!important}.bls-translation-status{position:fixed;inset-inline:12px;inset-block-end:16px;z-index:2147483646;max-width:32rem;margin:0 auto;padding:12px 16px;border:1px solid #c59c55;border-radius:10px;background:#242b33;color:#fff;font:14px/1.5 system-ui,sans-serif;white-space:normal}';
    doc.head.append(style);
    translateToggle.addEventListener('change', start);
    if (translateToggle.checked) start();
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
