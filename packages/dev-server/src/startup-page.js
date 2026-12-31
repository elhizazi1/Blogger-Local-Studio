export const STARTUP_PATH = '/__welcome';
export const PREVIEW_HOME = '/?__bls_preview=1';

const messages = {
  ar: {
    subtitle:'بيئة تطوير قوالب Blogger المحلية',
    status:'المحرّك خدام محلياً',
    headline:'مساحة تطوير قوالب Blogger محلياً',
    summary:'عاين قوالب Blogger وجرّب التعديلات على جهازك، بلا نشر وبلا الحاجة لحساب Blogger.',
    studio:'فتح لوحة التحكم', preview:'معاينة المدونة', mode:'وضع الموارد', offline:'دون اتصال', online:'موارد خارجية مسموحة',
    f1Title:'معاينة فورية', f1Desc:'سطح المكتب، اللوحي والجوال',
    f2Title:'تخطيط وخصائص', f2Desc:'سحب وإفلات ودعم body#layout و b:skin',
    f3Title:'فحص وأدوات', f3Desc:'مدقّق XML وفحص PageSpeed و SEO',
    alternate:'English', other:'en',
  },
  en: {
    subtitle:'Local Blogger theme studio',
    status:'Engine running locally',
    headline:'Your local workspace for Blogger themes',
    summary:'Preview Blogger templates and try changes on your device without publishing or signing into Blogger.',
    studio:'Open Studio', preview:'Preview the blog', mode:'Resource mode', offline:'Offline', online:'External resources allowed',
    f1Title:'Live Preview', f1Desc:'Desktop, tablet & mobile',
    f2Title:'Layout & Skin', f2Desc:'Drag-and-drop, body#layout & b:skin',
    f3Title:'Audit & Tools', f3Desc:'XML validator, PageSpeed & SEO',
    alternate:'العربية', other:'ar',
  },
};

export function renderStartupPage({version, offline, language, nonce}) {
  const lang = language === 'en' ? 'en' : 'ar';
  const t = messages[lang];
  const release = String(version).replace(/[^0-9A-Za-z.+-]/g,'');
  const safeNonce=typeof nonce==='string'&&/^[a-z0-9-]+$/i.test(nonce)?nonce:'';
  return `<!doctype html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#fffdfc">
<title>Blogger Local Studio · ${t.status}</title>
<link rel="icon" href="/__studio/brand/favicon.ico" sizes="any"><link rel="icon" href="/__studio/brand/oauth-logo.png" type="image/png" sizes="120x120"><link rel="icon" href="/__studio/brand/logo.svg" type="image/svg+xml" sizes="any"><link rel="apple-touch-icon" href="/__studio/brand/apple-touch-icon.png" sizes="180x180">
${safeNonce?`<script nonce="${safeNonce}">
try{
  var savedTheme=localStorage.getItem('bls-theme');
  if(savedTheme==='light'||savedTheme==='dark')document.documentElement.dataset.theme=savedTheme;
  var requested=new URLSearchParams(location.search).get('lang'),savedLang=localStorage.getItem('studio.lang');
  if(requested!=='ar'&&requested!=='en'&&(savedLang==='ar'||savedLang==='en')&&savedLang!==document.documentElement.lang)location.replace('/__welcome?lang='+savedLang);
  addEventListener('DOMContentLoaded',function(){var link=document.querySelector('.language');if(link)link.addEventListener('click',function(){try{localStorage.setItem('studio.lang',link.hreflang)}catch(e){}})});
}catch(e){}
</script>`:''}
<style>
:root{--bg:#faf6f1;--surface:#ffffff;--surface-2:#f5efe7;--fg:#1c1614;--muted:#6e625c;--line:#ece3d8;--line-strong:#dcd0c2;--accent:#e05a2b;--accent-2:#f49d37;--accent-strong:#bf421a;--accent-soft:#fff1e6;--ember-grad:linear-gradient(135deg,#d94e24 0%,#e86f2d 52%,#f2993a 100%);--espresso:#1c1614;--ok:#129a6a;--ok-soft:#e6f7f0;--radius:20px;--shadow:0 1px 2px rgba(28,22,20,.04),0 6px 18px -10px rgba(28,22,20,.10);--shadow-card:0 1px 2px rgba(28,22,20,.04),0 10px 30px -14px rgba(28,22,20,.12);--shadow-ember:0 8px 22px -8px rgba(217,78,36,.52);--studio-width:90%;--studio-max:920px;color-scheme:light}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#120e0d;--surface:#1b1513;--surface-2:#241c19;--fg:#faf4ee;--muted:#a99b93;--line:#2e2420;--line-strong:#3f312c;--accent:#f06d38;--accent-2:#f7ad4c;--accent-strong:#ff9461;--accent-soft:#2e1a12;--ember-grad:linear-gradient(135deg,#d94e24 0%,#e86f2d 55%,#f5a142 100%);--espresso:#0c0908;--ok:#34d399;--ok-soft:#102b22;--shadow:0 1px 2px rgba(0,0,0,.45),0 8px 24px -14px rgba(0,0,0,.7);--shadow-card:0 1px 2px rgba(0,0,0,.5),0 14px 34px -18px rgba(0,0,0,.85);--shadow-ember:0 8px 24px -8px rgba(240,109,56,.45);color-scheme:dark}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;background:radial-gradient(ellipse 80% 340px at 85% -80px,color-mix(in srgb,var(--accent-2) 12%,transparent),transparent 65%),radial-gradient(ellipse 70% 300px at 10% -60px,color-mix(in srgb,var(--accent) 8%,transparent),transparent 65%),var(--bg);color:var(--fg);font:14.5px/1.6 "Inter","SF Pro Rounded","Segoe UI","Noto Sans Arabic",Tahoma,system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
.ic{width:18px;height:18px;flex:none;fill:none;stroke:currentColor;stroke-width:1.85;stroke-linecap:round;stroke-linejoin:round}
.top{inline-size:100%;position:sticky;inset-block-start:0;z-index:10;background:color-mix(in srgb,var(--bg) 86%,transparent);backdrop-filter:blur(18px) saturate(140%);-webkit-backdrop-filter:blur(18px) saturate(140%);border-bottom:1px solid var(--line);padding-block:calc(10px + env(safe-area-inset-top,0px)) 10px}
.top-in{inline-size:var(--studio-width);max-inline-size:var(--studio-max);margin-inline:auto;display:flex;align-items:center;justify-content:space-between;gap:12px}
.brand{display:flex;align-items:center;gap:11px;min-width:0}
.logo{flex:none;width:36px;height:36px;border-radius:12px;display:grid;place-items:center;background:var(--espresso);border:1px solid rgba(255,255,255,.08);box-shadow:0 4px 14px -4px rgba(28,22,20,.45)}
.logo .ic{width:19px;height:19px;stroke:#f59a3e}
.brand-text{min-width:0}
.brand-title{margin:0;font-size:16px;line-height:1.15;font-weight:800;letter-spacing:-.02em;color:var(--fg)}
.brand-sub{display:block;margin-top:2px;color:var(--muted);font-size:11.5px;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.top-tools{display:flex;align-items:center;gap:8px;flex:none}
.language{display:inline-flex;align-items:center;justify-content:center;gap:6px;block-size:34px;padding:0 13px;border-radius:999px;border:1px solid var(--line);background:var(--surface);color:var(--fg);font-size:12px;font-weight:650;text-decoration:none;box-shadow:0 1px 2px rgba(28,22,20,.04);transition:background .15s,border-color .15s;white-space:nowrap}
.language .ic{width:15px;height:15px}
.language:hover{background:var(--surface-2);border-color:var(--line-strong)}
main{flex:1;inline-size:var(--studio-width);max-inline-size:var(--studio-max);margin-inline:auto;display:flex;flex-direction:column;justify-content:center;padding-block:clamp(22px,5vw,44px)}
.card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:clamp(20px,4vw,32px);box-shadow:var(--shadow-card)}
.card-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding-bottom:18px;margin-bottom:20px;border-bottom:1px solid var(--line)}
.status{display:inline-flex;align-items:center;gap:7px;padding:5px 12px;border-radius:999px;background:var(--ok-soft);border:1px solid color-mix(in srgb,var(--ok) 22%,transparent);color:var(--ok);font-size:12px;font-weight:650;line-height:1.35}
.status::before{content:"";width:7px;height:7px;flex:none;border-radius:50%;background:var(--ok);box-shadow:0 0 0 3px color-mix(in srgb,var(--ok) 18%,transparent)}
.ver{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;font-weight:650;color:var(--muted);background:var(--surface-2);border:1px solid var(--line);border-radius:999px;padding:4px 11px}
.hero{max-width:42rem;margin-bottom:22px}
h1{margin:0 0 8px;font-size:clamp(22px,4.6vw,32px);font-weight:800;letter-spacing:-.025em;line-height:1.22;color:var(--fg)}
.hero p{margin:0;color:var(--muted);font-size:clamp(14px,2.2vw,15.5px);line-height:1.7}
nav{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 24px}
.action{flex:1 0 180px;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:0 20px;border-radius:999px;border:1px solid var(--line-strong);background:var(--surface);color:var(--fg);text-decoration:none;font-size:14px;font-weight:650;white-space:nowrap;box-shadow:0 1px 2px rgba(28,22,20,.04);transition:background .16s,border-color .16s,transform .12s,box-shadow .16s,filter .16s}
.action:hover{background:var(--surface-2);border-color:var(--fg)}
.action:active{transform:scale(.97)}
.primary{background:var(--ember-grad);border-color:transparent;color:#fff;box-shadow:var(--shadow-ember)}
.primary:hover{background:var(--ember-grad);border-color:transparent;filter:brightness(1.04);color:#fff;box-shadow:0 10px 24px -8px rgba(217,78,36,.62)}
a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.features{display:grid;grid-template-columns:1fr;gap:10px;margin-bottom:20px}
.feat{display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:15px;background:var(--surface-2);border:1px solid var(--line);min-width:0}
.feat-ico{flex:none;width:36px;height:36px;border-radius:11px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent);border:1px solid color-mix(in srgb,var(--accent) 18%,transparent)}
.feat-ico .ic{width:18px;height:18px}
.feat strong{display:block;font-size:13.5px;font-weight:750;line-height:1.3;color:var(--fg)}
.feat small{display:block;font-size:12px;line-height:1.4;color:var(--muted)}
footer{border-top:1px solid var(--line);padding-top:14px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;color:var(--muted);font-size:12.5px}
.mode-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:999px;background:var(--ok-soft);color:var(--ok);font-weight:650;font-size:12px}
.mode-pill.offline{background:var(--surface-2);color:var(--muted);border:1px solid var(--line)}
.brand-link{color:var(--muted);text-decoration:none;font-size:12px;font-weight:600}
@media(max-width:720px){.brand-sub{display:none}.logo{width:33px;height:33px;border-radius:10px}.brand-title{font-size:14.5px}}
@media(min-width:660px){.features{grid-template-columns:repeat(3,minmax(0,1fr))}.feat{flex-direction:column;align-items:flex-start;gap:9px;padding:15px}nav{max-width:440px}}
/* Plus UI-inspired welcome chrome; startup links and engine behavior remain unchanged. */
:root{--bg:#fdfcff;--surface:#fffdfc;--surface-2:#f6f6f6;--fg:#08102b;--muted:#626775;--line:#e6e6e6;--line-strong:#c8cbd0;--accent:#299e94;--accent-2:#299e94;--accent-strong:#176b64;--accent-soft:#def3ef;--ember-grad:var(--accent);--espresso:#299e94;--ok:#18794b;--ok-soft:#e9f5ee;--radius:6px;--shadow:none;--shadow-card:none;--studio-width:calc(100% - 32px);--studio-max:1280px;color-scheme:light}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#1e1e1e;--surface:#252526;--surface-2:#2d2d30;--fg:#fffdfc;--muted:#b5b5bb;--line:#444444;--line-strong:#696969;--accent:#55c9bd;--accent-2:#55c9bd;--accent-strong:#9ee8de;--accent-soft:#20453f;--ember-grad:var(--accent);--espresso:#55c9bd;--ok:#73d59d;--ok-soft:#183a29;color-scheme:dark}}
:root[data-theme=dark]{--bg:#1e1e1e;--surface:#252526;--surface-2:#2d2d30;--fg:#fffdfc;--muted:#b5b5bb;--line:#444444;--line-strong:#696969;--accent:#55c9bd;--accent-2:#55c9bd;--accent-strong:#9ee8de;--accent-soft:#20453f;--ember-grad:var(--accent);--espresso:#55c9bd;--ok:#73d59d;--ok-soft:#183a29;color-scheme:dark}
body{background:var(--bg);font:14px/1.6 "Google Sans Text",Roboto,"Noto Sans Arabic",Tahoma,Arial,system-ui,sans-serif;color:var(--fg)}
.top{background:var(--surface);backdrop-filter:none;-webkit-backdrop-filter:none;border-bottom:1px solid var(--line);padding:env(safe-area-inset-top,0px) 0 0;min-height:60px}.top-in{height:60px;max-width:none;width:calc(100% - 40px)}.brand{gap:9px}.logo{width:34px;height:34px;border:1px solid var(--line);border-radius:6px;background:transparent;box-shadow:none;color:var(--accent)}.logo .ic{stroke:currentColor;width:22px;height:22px;stroke-width:1.45}.brand-title{font-size:16px;font-weight:500;letter-spacing:0}.brand-sub{font-size:11.5px}.language{border-radius:6px;box-shadow:none;background:transparent;border:0;font-size:13px;font-weight:500}.language .ic{width:21px;height:21px;stroke-width:1.45}
main{width:calc(100% - 32px);max-width:1040px;justify-content:flex-start;padding-block:clamp(20px,5vw,64px)}.card{box-shadow:none;border-radius:6px;border:1px solid var(--line);padding:clamp(16px,3vw,28px)}.card-head{margin-bottom:20px;padding-bottom:14px}.status,.ver,.mode-pill{border-radius:6px;font-weight:500}.hero{max-width:60ch;margin-bottom:20px}h1{font-size:clamp(22px,4vw,29px);font-weight:650;letter-spacing:0;line-height:1.3}.hero p{font-size:14px;line-height:1.7}.action{min-height:44px;border-radius:6px;box-shadow:none;font-weight:500;font-size:14px;white-space:normal;padding:9px 14px}.primary,.primary:hover{background:var(--accent);border-color:var(--accent);box-shadow:none;filter:none;color:#092321}.feat{border-radius:6px;background:var(--surface-2);padding:13px 14px;box-shadow:none;gap:10px}.feat-ico{background:var(--accent-soft);border-radius:6px;border:0;width:34px;height:34px}.feat-ico .ic{stroke-width:1.45;width:22px;height:22px}.feat strong{font-weight:600}.feat small{font-size:12.5px}.brand-link{font-weight:400}.ic{stroke-width:1.45}
@media(prefers-color-scheme:dark){.primary,.primary:hover{color:#092321}}
@media(max-width:720px){.top-in{height:55px;width:calc(100% - 24px)}.top{min-height:55px}.logo{width:30px;height:30px}.logo .ic{width:20px;height:20px}.brand-title{font-size:14.5px}.brand-sub{display:none}main{width:calc(100% - 24px)}}
@media(max-width:360px){.top-in{width:calc(100% - 16px);gap:6px}.brand{gap:6px}.brand-title{font-size:13px}.language{padding:0 5px}.card{padding:13px}main{width:calc(100% - 20px)}}

</style>
</head>
<body>
<header class="top">
<div class="top-in">
<div class="brand">
<span class="logo" aria-hidden="true"><svg class="ic" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M10 13l-2 2 2 2M14 13l2 2-2 2"/></svg></span>
<div class="brand-text"><div class="brand-title" dir="ltr">Blogger Local Studio</div><span class="brand-sub">${t.subtitle}</span></div>
</div>
<div class="top-tools">
<a class="language" hreflang="${t.other}" lang="${t.other}" href="${STARTUP_PATH}?lang=${t.other}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"/></svg>${t.alternate}</a>
</div>
</div>
</header>
<main>
<section class="card" aria-labelledby="title">
<div class="card-head">
<span class="status">${t.status}</span>
<code class="ver" dir="ltr">v${release}</code>
</div>
<div class="hero">
<h1 id="title">${t.headline}</h1>
<p>${t.summary}</p>
</div>
<nav>
<a id="open-studio" class="action primary" href="/__studio"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M9 9v11"/></svg>${t.studio}</a>
<a id="open-preview" class="action" href="${PREVIEW_HOME}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>${t.preview}</a>
</nav>
<div class="features">
<div class="feat"><span class="feat-ico" aria-hidden="true"><svg class="ic" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg></span><div><strong>${t.f1Title}</strong><small>${t.f1Desc}</small></div></div>
<div class="feat"><span class="feat-ico" aria-hidden="true"><svg class="ic" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg></span><div><strong>${t.f2Title}</strong><small>${t.f2Desc}</small></div></div>
<div class="feat"><span class="feat-ico" aria-hidden="true"><svg class="ic" viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.8-3 8.5-7 10-4-1.5-7-5.2-7-10V6l7-3z"/><path d="m9 12 2 2 4-4"/></svg></span><div><strong>${t.f3Title}</strong><small>${t.f3Desc}</small></div></div>
</div>
<footer>
<span class="mode-pill${offline ? ' offline' : ''}">${t.mode}: ${offline ? t.offline : t.online}</span>
<span class="brand-link" dir="ltr">127.0.0.1 · Local Engine</span>
</footer>
</section>
</main>
</body>
</html>`;
}
