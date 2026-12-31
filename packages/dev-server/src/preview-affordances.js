// Local, non-persistent interactions for existing theme controls. No consent
// state, hosted notification feed, permissions or external calls are used.
export function previewAffordances() {
  const doc = document;
  const style = doc.createElement('style');
  style.textContent = `
    .totop.FixedBox.bls-show-top{visibility:visible;opacity:1;transform:scale(1)}
    .bls-preview-bell{display:inline-flex;align-items:center;justify-content:center;flex:none;background:transparent;border:0;color:inherit;cursor:pointer}
    .bls-preview-bell svg{display:block;max-width:100%;max-height:100%}
    .bls-preview-bell[hidden]{display:none!important}
    .modal_outer.bls-notices-open{display:flex!important;position:fixed;inset:0;z-index:2147483641;align-items:center;justify-content:center;background:#0007}
    #modal-noti.bls-notices-open{display:block!important;transform:none;max-inline-size:90%;max-block-size:90%;overflow:auto}
    #modal-noti .bls-notices-detail{margin-block:1em}
  
  `;
  const y = () => Math.max(window.scrollY, doc.scrollingElement?.scrollTop || 0);
  const tops = [...doc.querySelectorAll('.totop.FixedBox > button[type=button]')]
    .filter(btn => btn.id.toLowerCase() === 'totop' && btn.querySelector('svg'));
  if (tops.length) {
    const update = () => {
      const down = y() >= 240;
      for (const btn of tops) btn.parentElement?.classList.toggle('bls-show-top', down);
    };
    window.addEventListener('scroll',update,{passive:true});
    window.addEventListener('pageshow',update);
    for (const btn of tops) btn.addEventListener('click',() => {
      if (y() > 0) window.scrollTo({top:0,behavior:'instant'});
    });
    update();
  }

  const panel = doc.getElementById('modal-noti');
  const bells = panel?.closest('.modal_outer[data-cookie="preferences"]')
    ? [...doc.querySelectorAll('.TopNav button[data-toggle="modal-noti"]')].filter(btn => btn.id === 'NotiBtn' && btn.classList.contains('hide'))
    : [];
  if (!tops.length && !bells.length) return;
  doc.head.append(style);
  if (!bells.length) return;
  const ar = /^ar(?:-|$)/i.test(doc.documentElement.lang || navigator.language || '');
  const title = ar ? 'الإشعارات' : 'Notifications';
  const outer = panel.closest('.modal_outer');
  const heading = panel.querySelector('.headline h2');
  const list = panel.querySelector('#notiUl');
  const close = panel.querySelector('#NotiCancel');
  if (!heading || !list || !close) return;
  const accept = panel.querySelector('#NotiAccept');
  const filters = [...panel.querySelectorAll('.noti-select')];
  let opener, localState;
  const active = () => outer.classList.contains('bls-notices-open');
  const dismiss = () => {
    if (!active()) return;
    outer.classList.remove('bls-notices-open');
    panel.classList.remove('bls-notices-open');
    panel.removeAttribute('aria-modal');
    localState?.();
    opener?.setAttribute('aria-expanded','false');
    opener?.focus();
  };
  outer.addEventListener('click', event => {
    if (event.target === outer || event.target.closest?.('#NotiCancel,#NotiAccept')) dismiss();
  });
  doc.addEventListener('keydown', event => {
    if (!active()) return;
    if (event.key === 'Escape') {event.preventDefault();dismiss();}
    if (event.key === 'Tab') {
      const available = [close,accept].filter(el=>el && !el.disabled && el.getClientRects().length);
      if (!available.length) return;
      const index = available.indexOf(doc.activeElement);
      event.preventDefault();
      available[index < 0 ? 0 : (index+available.length+(event.shiftKey?-1:1))%available.length].focus();
    }
  });
  const contrast = (ink,bg) => {
    const lightness = c => {
      const parts = /^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/i.exec(c);
      return parts ? parts.slice(1).reduce((sum,v,i)=>{
        const n = Number(v)/255;
        return sum + [.2126,.7152,.0722][i]*(n <= .04045 ? n/12.92 : ((n+.055)/1.055)**2.4);
      },0) : NaN;
    };
    const a = lightness(ink), b = lightness(bg);
    return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  };
  const open = button => {
    if (active()) return;
    const hasNativeData = [...list.children].some(el=>el.matches('li:not(.bls-notices-detail)'));
    const headingWasEmpty = !heading.textContent.trim();
    if (headingWasEmpty) heading.textContent = title;
    const changedFilters = [];
    let state;
    if (!hasNativeData) {
      const fallback = ar ? ['تحديد الكل','الكل','غير المقروءة','المقروءة','المقالات'] : ['Select all','All','Unread','Read','Posts'];
      filters.forEach((el,i)=>{
        if (el.disabled) return;
        const empty = !el.textContent.trim();
        if (empty) el.textContent = fallback[i] || '';
        el.disabled = true;
        changedFilters.push({el,empty});
      });
      state = doc.createElement('li');
      state.className = 'bls-notices-detail';
      state.setAttribute('role','status');
      state.textContent = ar ? 'إشعارات المدونة الخارجية غير متاحة في المعاينة المحلية.' : 'Hosted blog notifications are not available in the local preview.';
      list.append(state);
    }
    localState = () => {
      state?.remove();
      if (headingWasEmpty && heading.textContent === title) heading.textContent = '';
      for (const {el,empty} of changedFilters) {el.disabled=false;if(empty)el.textContent='';}
    };
    opener = button;
    panel.setAttribute('role','dialog');
    panel.setAttribute('aria-label',title);
    panel.setAttribute('aria-modal','true');
    outer.classList.add('bls-notices-open');
    panel.classList.add('bls-notices-open');
    button.setAttribute('aria-expanded','true');
    if (state) {
      // Only style our local notice text if the inherited color is illegible.
      const bg = getComputedStyle(panel).backgroundColor, ink = getComputedStyle(state).color;
      if (contrast(ink,bg)<4.5) {
        const themed = getComputedStyle(doc.querySelector('.entry-title,.post-title') || heading).color;
        state.style.color = [themed,'rgb(0, 0, 0)','rgb(255, 255, 255)'].find(candidate=>contrast(candidate,bg)>=4.5) || '';
      }
    }
    close.focus();
  };
  const placeholders = [];
  for (const source of bells) {
    const icon = source.querySelector('svg');
    if (!icon) continue;
    const button = doc.createElement('button');
    button.type = 'button';
    button.hidden = true;
    button.className = 'navbtn bls-preview-bell';
    button.title = title;
    button.setAttribute('aria-label',title);
    button.setAttribute('aria-haspopup','dialog');
    button.setAttribute('aria-expanded','false');
    // Reuse just path geometry; don't copy any attributes that can run code
    // or load external resources from the theme's SVG.
    const svg = doc.createElementNS('http://www.w3.org/2000/svg','svg');
    const view = icon.getAttribute('viewBox') || '';
    if (!/^[-\d.\s]+$/.test(view)) continue;
    svg.setAttribute('viewBox',view);
    svg.setAttribute('aria-hidden','true');
    for (const original of icon.querySelectorAll('path[d]')) {
      const d = original.getAttribute('d');
      if (!/^[\d\s,\.\-+eEMmZzLlHhVvCcSsQqTtAa]+$/.test(d)) continue;
      const path = doc.createElementNS('http://www.w3.org/2000/svg','path');
      path.setAttribute('d',d);
      path.setAttribute('fill','currentColor');
      svg.append(path);
    }
    if (!svg.firstElementChild) continue;
    button.append(svg);
    button.addEventListener('click',()=>open(button));
    source.after(button);
    placeholders.push({source,button});
  }
  const reconcile = () => {
    for (const {source,button} of placeholders) {
      const group = source.closest('.TopNav');
      const r = group?.getBoundingClientRect();
      // Preserve the theme's two responsive navbars, and leave off-screen clones hidden.
      const onScreen = r && r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth;
      button.hidden = !onScreen || source.getClientRects().length > 0;
    }
  };
  const themeChanges = new MutationObserver(reconcile);
  for (const {source} of placeholders) themeChanges.observe(source,{attributes:true,attributeFilter:['class','hidden','style']});
  window.addEventListener('resize',reconcile,{passive:true});
  reconcile();
}
