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
    const validCode=code=>typeof code==='string'&&/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,2}$/.test(code);
    const excluded = new Set((Array.isArray(config.el)?config.el:[]).filter(validCode).map(code=>code.toLowerCase()));
    const included = [...new Set((Array.isArray(config.il)?config.il:[]).filter(validCode))];
    // An unrestricted configuration does not tell us which languages the
    // hosted service will actually return. Show only explicitly configured
    // choices (disabled until the real Google control is available).
    const permits=code=>validCode(code)&&!excluded.has(code.toLowerCase())&&(!included.length||included.some(item=>item.toLowerCase()===code.toLowerCase()));
    const configuredCodes=included.filter(permits).slice(0,100);
    let timer,watch,poll,notice,choices=[],timedOut=false;
    const initSucceeded = () => Boolean(translatePanel.querySelector('button[data-code]:not([data-bls-translation-choice])'));
    const nativeCombo=()=>doc.querySelector('#__google_translator_container select.goog-te-combo,select.goog-te-combo');
    const actualOptions=()=>Array.from(nativeCombo()?.options||[]).filter(option=>permits(option.value)&&option.textContent?.trim()).slice(0,250);
    const localizedName=(code,fallback)=>Object.hasOwn(names,code)&&typeof names[code]==='string'&&names[code].trim()?names[code].slice(0,100):fallback;
    const removeNotice = () => {
      notice?.remove();notice=undefined;
      for(const choice of choices)choice.remove();
      choices=[];
      outer?.classList.remove('bls-translation-open','bls-translation-contained');
    };
    const clear = () => { clearTimeout(timer);clearInterval(poll);watch?.disconnect();removeNotice();timedOut=false; };
    function appendChoice({code,name,enabled}){
      // The recognizable theme contract uses buttons with aria-label for
      // authored labels/checkmarks (via CSS pseudo-elements). Preserve this
      // presentation rather than introduce an unrelated native select menu.
      const button=doc.createElement('button');button.type='button';
      button.dataset.blsTranslationChoice=enabled?'recovery':'configured';
      if(enabled)button.dataset.code=code;
      button.disabled=!enabled;
      button.setAttribute('aria-label',name);
      translatePanel.append(button);choices.push(button);
      // Our zero-specificity fallback CSS shows the label if a lazy theme
      // stylesheet has not loaded yet. Authored styles win whenever present;
      // no duplicate text node appears when the native CSS arrives later.
    }
    const showState = () => {
      if(!translateToggle.checked){clear();return;}
      if(initSucceeded()){clear();return;}
      const disconnected=offline||!navigator.onLine;
      const failed=!!translatePanel.querySelector('.n.e')||timedOut;
      // Keep native controls in charge whenever their asynchronous promise
      // can still complete. On timeout, recover only real Google choices.
      const available=!disconnected&&failed?actualOptions():[];
      const state=disconnected?'offline':available.length?'recovery':failed?'failed':'loading';
      if(state==='loading' && translatePanel.querySelector('.n.w') && outer&&!outer.hidden){removeNotice();return;}
      const signature=state==='recovery'?available.map(option=>option.value+':'+option.textContent.trim()).join('|'):'';
      if(notice?.isConnected && notice.dataset.state===state && notice.dataset.options===signature && choices.every(button=>button.isConnected))return;
      removeNotice();
      notice=doc.createElement('div');notice.className='bls-translation-status notranslate';notice.dataset.state=state;notice.dataset.options=signature;notice.setAttribute('role','status');notice.dir=ar?'rtl':'ltr';
      const message=doc.createElement('p');
      message.textContent=state==='offline'?(ar?'تحتاج ترجمة القالب إلى الوضع المتصل (Online).':'Theme translation requires Online mode.'):state==='failed'?(ar?'لم تستجب خدمة Google Translate بعد. تحقق من الاتصال وأعد تحميل المعاينة للمحاولة مجدداً.':'Google Translate has not responded. Check your connection and reload the preview to retry.'):state==='recovery'?(ar?'استجابت خدمة Google بعد انتهاء مهلة القالب. اختر لغة للمحاولة.':'Google responded after the theme timed out. Choose a language to try.'):(ar?'جارٍ تحميل لغات الترجمة من Google…':'Loading translation languages from Google…');
      notice.append(message);
      if((state==='offline'||state==='failed')&&configuredCodes.length){
        const heading=doc.createElement('small');heading.textContent=ar?'اللغات المهيأة في القالب (غير متاحة للاختيار بعد)':'Languages configured in the theme (not selectable yet)';notice.append(heading);
      }
      translatePanel.append(notice);
      if(state==='recovery'){
        for(const option of available)appendChoice({code:option.value,name:localizedName(option.value,option.textContent.trim()),enabled:true});
      }else if(state==='offline'||state==='failed'){
        let displayNames;try{displayNames=new Intl.DisplayNames([language],{type:'language'});}catch{}
        for(const code of configuredCodes){let name=code;try{name=displayNames?.of(code)||code;}catch{}appendChoice({code,name:localizedName(code,name),enabled:false});}
      }
      outer?.classList.add('bls-translation-open');
      // Some themes defer the real panel positioning to a hosted/lazy
      // stylesheet. If that is unavailable, keep the fallback readable
      // rather than forcing a clipped off-screen native container open.
      if(outer){
        const r=outer.getBoundingClientRect();
        if(r.top<0||r.bottom>innerHeight+1||r.left<0||r.right>innerWidth+1)outer.classList.add('bls-translation-contained');
      }
    };
    const start = () => {
      clear();
      if (!translateToggle.checked || initSucceeded()) return;
      watch = new MutationObserver(showState);
      watch.observe(translatePanel,{childList:true,subtree:true});
      showState();
      if(!offline&&navigator.onLine){timer=setTimeout(()=>{timedOut=true;showState();},45000);poll=setInterval(showState,750);}
    };
    const translationStyle = doc.createElement('style');
    translationStyle.textContent = '.wTrans.bls-translation-open{display:block!important;visibility:visible!important;opacity:1!important;transform:scale(1)!important}.wTrans.bls-translation-contained{position:fixed!important;inset-block-start:60px!important;inset-block-end:auto!important;inset-inline-start:12px!important;inset-inline-end:12px!important;width:min(320px,calc(100vw - 24px))!important;max-block-size:calc(100vh - 72px)!important;margin-inline:auto!important;overflow:auto!important;z-index:2147483640!important;background:var(--contentB,Canvas);border:1px solid var(--contentL,#ccc);border-radius:8px;box-shadow:0 10px 24px #0002}.bls-translation-status{padding:8px;font:inherit;color:inherit;white-space:normal}.bls-translation-status p{margin:0 0 8px;line-height:1.5}.bls-translation-status small{display:block;opacity:.75;line-height:1.4}:where(.transC>button[data-bls-translation-choice]){display:flex;align-items:center;width:100%;padding:9px 12px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer}:where(.transC>button[data-bls-translation-choice])::after{content:attr(aria-label)}.transC>button[data-bls-translation-choice="configured"]{opacity:.55;cursor:not-allowed}.transC:has(>.bls-translation-status)>.n.e{display:none!important}';
    doc.head.append(translationStyle);
    translateToggle.addEventListener('change', start);
    window.addEventListener('online',()=>{if(translateToggle.checked)start();});
    window.addEventListener('offline',()=>{if(translateToggle.checked)start();});
    if (translateToggle.checked) start();

    // Google's native widget can populate its own choices in the sandbox but
    // may subsequently require a frame blocked by Studio's isolation policy.
    // Report that specific failure instead of pretending the selected language
    // was applied. Never grant same-origin or frame privileges to imported XML.
    let translationAttempt=0, blockedNotice, blockedTimer, beforeText='',requested=false;
    const removeBlocked=()=>{clearTimeout(blockedTimer);blockedNotice?.remove();blockedNotice=undefined;};
    const translated=()=>doc.documentElement.classList.contains('translated-ltr')||doc.documentElement.classList.contains('translated-rtl');
    // A selected button or Google class alone is not proof of translation:
    // Google may mark the page before its frame fails. Compare actual visible
    // text from content nodes, excluding translator controls and scripts.
    function visibleText(){
      const walker=doc.createTreeWalker(doc.body,NodeFilter.SHOW_TEXT);let node,parts=[],length=0;
      while((node=walker.nextNode())&&length<6000){
        const parent=node.parentElement,text=node.nodeValue?.trim();
        if(!text||!parent||parent.closest('script,style,noscript,.wTrans,.isTrans,.notranslate,[hidden],button,select,input,textarea'))continue;
        if(parent.getClientRects().length&&getComputedStyle(parent).visibility!=='hidden'){parts.push(text);length+=text.length;}
      }
      return parts.join(' ').replace(/\s+/g,' ').slice(0,6000);
    }
    function reportTranslation(text){
      if(!translateToggle.checked)return;
      if(!blockedNotice?.isConnected){blockedNotice=doc.createElement('p');blockedNotice.className='bls-translation-status notranslate';blockedNotice.setAttribute('role','status');blockedNotice.dir=ar?'rtl':'ltr';translatePanel.append(blockedNotice);}
      blockedNotice.textContent=text;
    }
    function beginTranslation(){
      removeBlocked();translationAttempt=Date.now();beforeText=visibleText();requested=true;
      reportTranslation(ar?'تم إرسال طلب الترجمة إلى Google…':'Translation requested from Google…');
      blockedTimer=setTimeout(()=>{
        if(!requested)return;
        if(translated()&&visibleText()!==beforeText){reportTranslation(ar?'غيّرت خدمة Google نص المعاينة.':'Google changed the preview text.');}
        else reportTranslation(ar?'لم يتغير نص المعاينة. قد تكون خدمة الترجمة غير متاحة أو محظورة.':'The preview text has not changed. Translation may be unavailable or blocked.');
        requested=false;
      },30000);
    }
    translatePanel.addEventListener('click',event=>{
      const button=event.target.closest?.('button[data-code]');
      if(!button)return;
      const code=button.getAttribute('data-code');
      if(button.dataset.blsTranslationChoice==='recovery'){
        const combo=nativeCombo();
        if(!combo||!actualOptions().some(option=>option.value===code))return;
        beginTranslation();
        combo.value=code;combo.dispatchEvent(new Event('change',{bubbles:true}));
        // Reflect the actual requested option using the theme's selected
        // class, not a claim that remote text translation has succeeded.
        for(const choice of choices)choice.classList.toggle('s',choice===button);
        return;
      }
      if(code==='page'){requested=false;translationAttempt=0;removeBlocked();return;}
      beginTranslation();
    },true);
    translateToggle.addEventListener('change',()=>{if(!translateToggle.checked){requested=false;translationAttempt=0;removeBlocked();}});
    doc.addEventListener('securitypolicyviolation',event=>{
      if(!translationAttempt||Date.now()-translationAttempt>30000||event.effectiveDirective!=='frame-src')return;
      clearTimeout(blockedTimer);
      blockedTimer=setTimeout(()=>{
        if(translated()&&visibleText()!==beforeText)return;
        requested=false;
        reportTranslation(ar?'اختيار اللغة متاح، لكن خدمة Google تتطلب إطاراً محظوراً لحماية المعاينة. جرّب ترجمة الصفحة من المتصفح أو اختبر القالب المنشور على Blogger.':'Language selection is available, but Google needs a frame blocked by preview isolation. Try your browser’s page translation or test the published Blogger theme.');
      },1500);
    });
    new MutationObserver(()=>{
      if(requested&&translated()&&visibleText()!==beforeText){requested=false;clearTimeout(blockedTimer);reportTranslation(ar?'غيّرت خدمة Google نص المعاينة.':'Google changed the preview text.');}
    }).observe(doc.documentElement,{attributes:true,attributeFilter:['class']});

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
