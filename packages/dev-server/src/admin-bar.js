// Studio admin bar: a slim bar (like WordPress's) shown on previews opened directly in a browser tab.
// It is written as a real function so it stays readable and lintable; the server serialises it with
// toString() and injects it into rendered pages. It never runs inside the Studio's own preview frame
// (window.top !== window there) and it lives in a shadow root so the theme's CSS cannot affect it.
export function adminBarClient(previewReadToken = '') {
  if (window.top !== window || document.getElementById('bls-adminbar-host')) return;
  var KEY = 'bls-adminbar-hidden';
  var HEIGHT = 42;
  var hidden = false;
  try { hidden = localStorage.getItem(KEY) === '1'; } catch (e) {}
  var TYPES = { homepage: 'الرئيسية', item: 'مقال', static_page: 'صفحة ثابتة', label: 'تصنيف', archive: 'أرشيف', search: 'بحث', error: 'خطأ 404' };
  var LISTING = { homepage: 1, label: 1, archive: 1, search: 1 };
  var ICON = {
    logo: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M10 13l-2 2 2 2M14 13l2 2-2 2"/>',
    dash: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    settings: '<path d="M10 3h4l.7 2.3 1.6.9 2.3-.5 2 3.5-1.6 1.8v2l1.6 1.8-2 3.5-2.3-.5-1.6.9L14 21h-4l-.7-2.3-1.6-.9-2.3.5-2-3.5L5 13v-2L3.4 9.2l2-3.5 2.3.5 1.6-.9L10 3Z"/><circle cx="12" cy="12" r="3"/>',
    templates: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>',
    layout: '<rect x="3" y="3" width="7" height="18" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    inspect: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v4.5h-4.5"/>',
    close: '<path d="m6 15 6-6 6 6"/>'
  };
  var svg = function (name) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[name] + '</svg>'; };
  var enc = encodeURIComponent(location.pathname);

  var css = [
    ':host{all:initial}',
    '*{box-sizing:border-box}',
    '[hidden]{display:none!important}',
    '.bar{position:fixed;top:0;left:0;right:0;z-index:2147483646;height:' + HEIGHT + 'px;display:flex;align-items:center;gap:4px;padding:0 6px;direction:rtl;color:#faf6f1;background:linear-gradient(180deg,#261e1b,#1c1614);border-bottom:1px solid rgba(255,255,255,.08);box-shadow:0 4px 16px rgba(18,14,13,.38);font:600 13px/1 "Inter","Segoe UI","Noto Sans Arabic",Tahoma,system-ui,sans-serif}',
    '.brand{flex:none;display:flex;align-items:center;gap:8px;height:100%;padding:0 8px 0 12px;color:#faf6f1;text-decoration:none;font-weight:750;white-space:nowrap}',
    '.logo{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:rgba(245,154,62,.16);border:1px solid rgba(245,154,62,.35);color:#f59a3e}',
    '.logo svg{width:16px;height:16px}',
    '.nav{flex:1;min-width:0;height:100%;display:flex;align-items:center;gap:2px;overflow-x:auto;scrollbar-width:none}',
    '.nav::-webkit-scrollbar{display:none}',
    '.item{flex:none;display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 11px;border:0;border-radius:999px;background:transparent;color:#e7ddd4;font:inherit;text-decoration:none;white-space:nowrap;cursor:pointer;transition:background .15s,color .15s}',
    '.item:hover{background:rgba(255,255,255,.11);color:#fff}',
    '.item:focus-visible,.brand:focus-visible,.pill:focus-visible{outline:2px solid #f59a3e;outline-offset:-2px}',
    '.item.main{background:rgba(255,255,255,.14);color:#fff}',
    '.item.edit{background:linear-gradient(135deg,#d94e24,#e86f2d 55%,#f2993a);color:#fff;box-shadow:0 4px 12px -4px rgba(217,78,36,.55)}',
    '.item.edit:hover{filter:brightness(1.06);color:#fff}',
    'svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}',
    '.badge{flex:none;padding:5px 10px;border-radius:999px;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.08);color:#e7ddd4;font-size:12px;white-space:nowrap}',
    '.end{flex:none;display:flex;align-items:center;gap:2px}',
    '.icon{width:30px;padding:0;justify-content:center}',
    '.pill{position:fixed;bottom:14px;left:12px;z-index:2147483646;width:38px;height:38px;display:grid;place-items:center;padding:0;border:1px solid rgba(245,154,62,.35);border-radius:50%;background:linear-gradient(135deg,#2c231f,#1c1614);color:#f59a3e;box-shadow:0 6px 18px rgba(18,14,13,.42);cursor:pointer;opacity:.94}',
    '.pill:hover{opacity:1;border-color:#f59a3e}',
    // Phones: icons only (the "edit post" action keeps its label), so everything fits without sideways scrolling.
    '@media(max-width:700px){.item.tpl{display:none}.brand .t{display:none}.brand{padding:0 6px 0 8px}.badge{display:none}.item:not(.edit):not(.icon) .lbl{display:none}.item:not(.edit):not(.icon){width:30px;padding:0;justify-content:center}.item.edit{padding:0 8px}.icon{width:28px}.bar{gap:2px;padding:0 4px}}',
    ":host{--studio-bg:#fffdfc;--studio-fg:#08102b;--studio-muted:#626775;--studio-line:#e6e6e6;--studio-soft:#def3ef;--studio-ink:#176b64;--studio-accent:#299e94;--studio-on:#092321}",
    "@media(prefers-color-scheme:dark){:host{--studio-bg:#252526;--studio-fg:#fffdfc;--studio-muted:#b5b5bb;--studio-line:#444;--studio-soft:#20453f;--studio-ink:#9ee8de;--studio-accent:#55c9bd;--studio-on:#092321}}",
    ".bar{direction:inherit;color:var(--studio-fg);background:var(--studio-bg);border-bottom:1px solid var(--studio-line);box-shadow:0 1px 3px rgba(8,16,43,.08);font:500 13px/1 Roboto,Tahoma,Arial,system-ui,sans-serif}",
    ".brand{color:var(--studio-fg);font-weight:500}.logo{background:transparent;border:1px solid var(--studio-line);color:var(--studio-accent);border-radius:5px}.logo svg{width:18px;height:18px}",
    ".item{color:var(--studio-fg);border-radius:5px;font-weight:500}.item:hover,.item.main{background:var(--studio-soft);color:var(--studio-ink)}.item.edit{background:var(--studio-accent);color:var(--studio-on);box-shadow:none}.item.edit:hover{color:var(--studio-on)}.item:focus-visible,.brand:focus-visible,.pill:focus-visible{outline-color:var(--studio-accent)}",
    "svg{stroke-width:1.45;width:18px;height:18px}.badge{background:var(--studio-soft);color:var(--studio-ink);border:1px solid var(--studio-line);border-radius:5px}.pill{border-color:var(--studio-line);background:var(--studio-bg);color:var(--studio-accent);box-shadow:0 3px 9px rgba(8,16,43,.15)}.pill:hover{border-color:var(--studio-accent)}",
    "@media(max-width:350px){.nav{gap:0}.bar{padding:0 3px}.brand{padding:0 3px}.item:not(.edit):not(.icon){width:27px}.icon{width:26px}.item.edit .lbl{font-size:11px}.item.edit{padding:0 5px}}",
    '@media print{.bar,.pill{display:none}}'
  ].join('');

  var host = document.createElement('div');
  host.id = 'bls-adminbar-host';
  var root = host.attachShadow({ mode: 'open' });
  root.innerHTML =
    '<style>' + css + '</style>' +
    '<nav class="bar" id="bar" aria-label="شريط الاستوديو">' +
      '<a class="brand" href="/__studio#preview/' + enc + '" title="Blogger Local Studio"><span class="logo">' + svg('logo') + '</span><span class="t">Blogger Local Studio</span></a>' +
      '<div class="nav">' +
        '<a class="item main" title="لوحة الاستوديو" aria-label="لوحة الاستوديو" href="/__studio#preview/' + enc + '">' + svg('dash') + '<span class="lbl">لوحة الاستوديو</span></a>' +
        '<a class="item edit" id="edit" href="/__studio#posts" hidden>' + svg('edit') + '<span class="lbl">تحرير المقال</span></a>' +
        '<a class="item" title="تخطيط القالب" aria-label="تخطيط القالب" href="/__studio#layout">' + svg('layout') + '<span class="lbl">التخطيط</span></a>' +
        '<a class="item" title="مقال جديد" aria-label="مقال جديد" href="/__studio#posts/new">' + svg('plus') + '<span class="lbl">مقال جديد</span></a>' +
        '<a class="item" title="الإعدادات" aria-label="الإعدادات" href="/__studio#settings">' + svg('settings') + '<span class="lbl">الإعدادات</span></a>' +
        '<a class="item tpl" title="القوالب" aria-label="القوالب" href="/__studio#templates">' + svg('templates') + '<span class="lbl">القوالب</span></a>' +
        '<a class="item" title="فحص السياق" aria-label="فحص السياق" href="/__studio#inspector/' + enc + '">' + svg('inspect') + '<span class="lbl">فحص السياق</span></a>' +
      '</div>' +
      '<div class="end"><span class="badge" id="badge" hidden></span>' +
        '<button type="button" class="item icon" id="reload" aria-label="تحديث الصفحة" title="تحديث الصفحة">' + svg('refresh') + '</button>' +
        '<button type="button" class="item icon" id="hide" aria-label="إخفاء الشريط" title="إخفاء الشريط">' + svg('close') + '</button></div>' +
    '</nav>' +
    '<button type="button" class="pill" id="pill" aria-label="إظهار شريط الاستوديو" title="إظهار شريط الاستوديو" hidden>' + svg('logo') + '</button>';

  var push = document.createElement('style');
  push.id = 'bls-adminbar-push';
  push.textContent = 'html.bls-bar-on{margin-top:' + HEIGHT + 'px!important}@media print{html.bls-bar-on{margin-top:0!important}}';
  document.head.appendChild(push);
  document.body.appendChild(host);

  var $ = function (id) { return root.getElementById(id); };
  function setHidden(value) {
    hidden = value;
    $('bar').hidden = value;
    $('pill').hidden = !value;
    document.documentElement.classList.toggle('bls-bar-on', !value);
    try { localStorage.setItem(KEY, value ? '1' : '0'); } catch (e) {}
  }
  $('hide').addEventListener('click', function () { setHidden(true); });
  $('pill').addEventListener('click', function () { setHidden(false); });
  $('reload').addEventListener('click', function () { location.reload(); });
  setHidden(hidden);

  // Interface language: the shared runtime translates only this shadow root (never the theme's own page).
  function withI18n(callback) {
    var start = function () { window.StudioI18n.ready.then(function () { callback(window.StudioI18n); }); };
    if (window.StudioI18n) return start();
    var tag = document.createElement('script');
    tag.src = '/__studio/i18n.js';
    tag.setAttribute('data-manual', '');
    tag.onload = function () { if (window.StudioI18n) start(); else callback(null); };
    tag.onerror = function () { callback(null); };
    document.head.appendChild(tag);
  }

  // Show what the Studio knows about this page, and offer "edit" when it is a blog post.
  withI18n(function (I) {
  if (I && I.language) {
    var syncDirection = function () { host.setAttribute('dir', I.dir); };
    syncDirection();
    I.apply(root);
    I.observe(root);
    I.onChange(syncDirection);
  }
  fetch('/__studio/context?path=' + enc + '&__bls_read=' + encodeURIComponent(previewReadToken), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (ctx) {
    if (!ctx || !ctx.view) return;
    var type = ctx.view.type;
    var label = TYPES[type] || type;
    if (LISTING[type] && typeof ctx.postCount === 'number') label += ' · ' + ctx.postCount + ' ' + 'مقالات';
    var badge = $('badge');
    badge.textContent = label;
    badge.hidden = false;
    var post = ctx.view.isPost && ctx.posts && ctx.posts[0];
    if (post && post.id) {
      var edit = $('edit');
      edit.href = '/__studio#posts/' + encodeURIComponent(post.id);
      edit.hidden = false;
    }
  }).catch(function () {});
  });
}
