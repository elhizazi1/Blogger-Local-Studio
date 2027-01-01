// Modular developer tools panel for Blogger Local Studio.
// Uses DOM creation APIs only (never innerHTML) and strict parallel grids matching Studio design tokens.
const t = s => (typeof window !== 'undefined' && window.StudioI18n?.t ? window.StudioI18n.t(s) : s);
const diagnosticSource = s => typeof window!=='undefined'?(window.StudioI18n?.errorSource?.(s)||s):s;

const el = (tag, attrs = {}, children = []) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') node.textContent = v;
    else if (k === 'rawText') { node.textContent = v; node.setAttribute('data-no-i18n-text',''); }
    else if (k === 'placeholder' || k === 'title') node.setAttribute(k, v);
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) node.addEventListener(ev, fn);
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c != null) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  return node;
};

const svgEl = (tag, attrs = {}, children = []) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  for (const c of children) if (c != null) node.appendChild(c);
  return node;
};

const scoreTone = score => score >= 90 ? 'ok' : score >= 50 ? 'warn' : 'error';
const scoreColor = score => score >= 90 ? 'var(--ok,#129a6a)' : score >= 50 ? 'var(--accent-2,#f49d37)' : 'var(--danger,#c9322b)';

function scoreGauge(label, score) {
  const r = 30;
  const circ = 2 * Math.PI * r;
  const safe = Math.max(0, Math.min(100, Number(score) || 0));
  const dash = circ - (safe / 100) * circ;
  const color = scoreColor(safe);
  const svg = svgEl('svg', { viewBox: '0 0 76 76', role: 'img', 'aria-label': `${t(label)}: ${safe}` }, [
    svgEl('circle', { cx: 38, cy: 38, r, fill: 'none', stroke: 'var(--line,#d8e2e6)', 'stroke-width': 6 }),
    svgEl('circle', {
      cx: 38, cy: 38, r, fill: 'none', stroke: color, 'stroke-width': 6,
      'stroke-linecap': 'round', 'stroke-dasharray': circ.toFixed(2),
      'stroke-dashoffset': dash.toFixed(2), transform: 'rotate(-90 38 38)'
    }),
    Object.assign(svgEl('text', {
      x: 38, y: 43, 'text-anchor': 'middle', fill: color,
      'font-size': 18, 'font-weight': 700, 'font-family': 'inherit'
    }), { textContent: String(safe) })
  ]);
  return el('div', { class: 'tools-gauge' }, [
    svg,
    el('span', { class: 'tools-gauge-label', text: label })
  ]);
}

async function api(path, method = 'GET', body) {
  const res = await fetch('/__studio/api/' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store'
  });
  let data;
  try{data=await res.json();}catch(error){if(res.status!==404)throw error;data={error:'Unknown API route'};}
  if (!res.ok) {
    const message=window.StudioI18n?.apiErrorMessage?.(method,path,res.status,data?.error,data?.code)||data?.error||`HTTP ${res.status}`;
    const err = new Error(message);
    err.status = res.status;
    err.code=data?.code;
    err.issue = data?.issue;
    err.location = data?.location || data?.issue?.location;
    throw err;
  }
  return data;
}

const ICONS = {
  gauge: [['path', { d: 'M12 14l4-4' }], ['path', { d: 'M3.34 19a10 10 0 1 1 17.32 0' }]],
  shield: [['path', { d: 'M12 3l7 3v5c0 4.8-3 8.5-7 10-4-1.5-7-5.2-7-10V6l7-3z' }], ['path', { d: 'm9 12 2 2 4-4' }]],
  code: [['path', { d: 'm8 8-4 4 4 4' }], ['path', { d: 'm16 8 4 4-4 4' }], ['path', { d: 'm13.5 5-3 14' }]],
  history: [['path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }], ['path', { d: 'M3 3v5h5' }], ['path', { d: 'M12 7v5l3 2' }]],
  layout: [['rect', { x: 3, y: 3, width: 7, height: 7, rx: 1.5 }], ['rect', { x: 14, y: 3, width: 7, height: 7, rx: 1.5 }], ['rect', { x: 3, y: 14, width: 7, height: 7, rx: 1.5 }], ['rect', { x: 14, y: 14, width: 7, height: 7, rx: 1.5 }]],
  file: [['path', { d: 'M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z' }], ['path', { d: 'M14 3v5h5' }], ['path', { d: 'M9 13h6' }], ['path', { d: 'M9 17h4' }]],
  chat: [['path', { d: 'M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }]],
  cloud: [['path', { d: 'M6.5 19a4.5 4.5 0 0 1-.5-8.97A6 6 0 0 1 17.7 8.5 4 4 0 0 1 18 16.5' }], ['path', { d: 'M12 12v8' }], ['path', { d: 'm9 15 3-3 3 3' }]],
  layers: [['path', { d: 'm12 3 9 5-9 5-9-5 9-5z' }], ['path', { d: 'm3 12 9 5 9-5' }], ['path', { d: 'm3 16 9 5 9-5' }]],
  plug: [['path', { d: 'M12 22v-5' }], ['path', { d: 'M9 8V2' }], ['path', { d: 'M15 8V2' }], ['path', { d: 'M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z' }]],
  lock: [['rect', { x: 4, y: 11, width: 16, height: 10, rx: 2 }], ['path', { d: 'M8 11V7a4 4 0 0 1 8 0v4' }]],
  copy: [['rect', { x: 9, y: 9, width: 12, height: 12, rx: 2 }], ['path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }]],
  search: [['circle',{cx:10.5,cy:10.5,r:6.5}],['path',{d:'m16 16 4 4'}]],
  up: [['path',{d:'m6 15 6-6 6 6'}]],
  down: [['path',{d:'m6 9 6 6 6-6'}]],
  check: [['path', { d: 'm5 12.5 4.5 4.5L19 7' }]]
};

// Original Studio paths are shared with the dashboard sprite.
const PLUS_UI_TOOL_ICONS = new Set(['gauge','shield','code','layout','file','chat','layers','lock','copy','check']);
const icon = (name, size = 18) => svgEl('svg', {
  class: 'studio-module-icon', viewBox: '0 0 24 24',
  width: size, height: size, fill: 'none', stroke: 'currentColor',
  'stroke-width': 1.45, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  'aria-hidden': 'true', style: `--studio-icon-size: ${size}px`
}, PLUS_UI_TOOL_ICONS.has(name)
  ? [svgEl('use', { href: `#i-tool-${name}` })]
  : (ICONS[name] || ICONS.code).map(([tag, attrs]) => svgEl(tag, attrs)));

function card(title, bodyNodes, { id, group = 'all', badge, icon: iconName, accent, subtitle } = {}) {
  const titleGroup = el('div', { class: 'tools-card-titlegroup' }, [
    iconName ? el('div', { class: 'tools-card-icon', 'data-accent': accent || '' }, [icon(iconName, 18)]) : null,
    el('div', { class: 'tools-card-titles' }, [
      el('h3', { text: title }),
      subtitle ? el('p', { class: 'tools-card-sub', text: subtitle }) : null
    ])
  ]);
  return el('section', { id, class: 'tools-card', 'data-group': group }, [
    el('div', { class: 'tools-card-head' }, [
      titleGroup,
      badge || null
    ]),
    ...bodyNodes
  ]);
}

// Visual lexer only: the textarea remains the source of truth. All emitted
// token values are exact slices of the original string, never interpreted HTML.
export const STUDIO_HIGHLIGHT_TOKEN_LIMIT=350_000;
export function tokenizeStudioXml(source, { maxChars=2_000_000, maxTokens=STUDIO_HIGHLIGHT_TOKEN_LIMIT }={}) {
  if(typeof source!=='string'||source.length>maxChars)return null;
  const out=[];
  const emit=(kind,text)=>{
    if(!text)return;
    const previous=out[out.length-1];
    if(previous?.kind===kind)previous.text+=text;
    else{if(out.length>=maxTokens)throw new RangeError('Highlight limit');out.push({kind,text});}
  };
  const css=/\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*"?|'(?:\\[\s\S]|[^'\\])*'?|@[\w-]+|#[\da-fA-F]{3,8}\b|(?:\d*\.\d+|\d+)(?:[a-zA-Z%]+)?|(?:--)?[A-Za-z_-][\w-]*(?=\s*:)|[{}:;(),]/g;
  const js=/\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|"(?:\\[\s\S]|[^"\\])*"?|'(?:\\[\s\S]|[^'\\])*'?|`(?:\\[\s\S]|[^`\\])*`?|\b(?:const|let|var|function|return|if|else|for|while|switch|case|break|continue|new|class|extends|try|catch|finally|throw|async|await|import|export|default|true|false|null|undefined|typeof|instanceof|this|in|of)\b|\b(?:0[xX][\da-fA-F]+|\d+(?:\.\d+)?)\b|[{}()[\];,.=+*%-]/g;
  const entities=/&(?:#x[\da-fA-F]+|#\d+|[A-Za-z][\w.-]*);/g;
  const scanned=(value,re,kind)=>{
    re.lastIndex=0;let previous=0,match;
    while((match=re.exec(value))!==null){emit('plain',value.slice(previous,match.index));emit(kind(match[0]),match[0]);previous=re.lastIndex;}
    emit('plain',value.slice(previous));
  };
  const embedded=(value,mode)=>mode==='css'?scanned(value,css,token=>token.startsWith('/*')?'comment':/^["']/.test(token)?'string':token[0]==='@'?'keyword':/^[#\d.]/.test(token)?'number':/^[{}:;(),]$/.test(token)?'punctuation':'property'):
    mode==='js'?scanned(value,js,token=>token.startsWith('//')||token.startsWith('/*')?'comment':/^["'`]/.test(token)?'string':/^\d/.test(token)?'number':/^[A-Za-z]/.test(token)?'keyword':'punctuation'):
    emit('cdata',value);
  const finishTag=start=>{
    let q='';
    for(let j=start;j<source.length;j++){
      const c=source[j];if(q){if(q===c)q='';}else if(c==='"'||c==="'")q=c;else if(c==='>')return j+1;
    }
    return source.length;
  };
  const tagTokens=(value)=>{
    const head=/^(<\/?\??)([\w:.-]+)/.exec(value);
    if(!head){emit('declaration',value);return;}
    emit('punctuation',head[1]);emit('tag',head[2]);
    const regex=/"[^"]*"?|'[^']*'?|[\w:.-]+|\s+|[\s\S]/g;regex.lastIndex=head[0].length;
    let m;
    while((m=regex.exec(value))!==null){const word=m[0];emit(/^["']/.test(word)?'string':/^\s+$/.test(word)?'plain':/^[\w:.-]+$/.test(word)?'attribute':'punctuation',word);}
  };
  const regions={'b:skin':'css','b:template-skin':'css',style:'css',script:'js'};
  const endOf=(needle,start)=>{const end=source.indexOf(needle,start);return end<0?source.length:end+needle.length;};
  // Case-folding can change UTF-16 length; use exact source regex for closes
  // instead of indexes into a transformed string.
  let i=0,region=null;
  try{
    while(i<source.length){
      if(region){
        const closeRe=new RegExp('</'+region+'\\s*>','gi');closeRe.lastIndex=i;
        const close=closeRe.exec(source),end=close?close.index:source.length;
        const cdata=source.indexOf('<![CDATA[',i);
        if(cdata>=0&&cdata<end){
          embedded(source.slice(i,cdata),regions[region]);emit('declaration','<![CDATA[');
          const cEnd=source.indexOf(']]>',cdata+9),finish=cEnd<0?source.length:cEnd;
          embedded(source.slice(cdata+9,finish),regions[region]);if(cEnd>=0){emit('declaration',']]>');i=cEnd+3;}else i=source.length;
          continue;
        }
        embedded(source.slice(i,end),regions[region]);i=end;region=null;if(i>=source.length)break;
      }
      if(source.startsWith('<!--',i)){const end=endOf('-->',i+4);emit('comment',source.slice(i,end));i=end;continue;}
      if(source.startsWith('<![CDATA[',i)){const end=source.indexOf(']]>',i+9);emit('declaration','<![CDATA[');emit('cdata',source.slice(i+9,end<0?source.length:end));if(end>=0)emit('declaration',']]>');i=end<0?source.length:end+3;continue;}
      if(source.startsWith('<?',i)||source.startsWith('<!',i)){const end=source.startsWith('<?',i)?endOf('?>',i+2):finishTag(i+2);emit('declaration',source.slice(i,end));i=end;continue;}
      if(source[i]==='<'){
        const m=/^<\/?([A-Za-z_][\w:.-]*)/.exec(source.slice(i,i+256));
        if(m){const end=finishTag(i+1),value=source.slice(i,end);tagTokens(value);const name=m[1].toLowerCase();if(!value.startsWith('</')&&!/\/\s*>$/.test(value)&&regions[name])region=name;i=end;continue;}
        emit('plain','<');i++;continue;
      }
      let end=source.indexOf('<',i);if(end<0)end=source.length;
      scanned(source.slice(i,end),entities,()=> 'entity');i=end;
    }
    return out;
  }catch(e){if(e instanceof RangeError)return null;throw e;}
}

// Compact offsets can be transferred without copying hundreds of thousands
// of token objects/strings back into the UI thread. The source stays local.
const XML_COLOR_KINDS=['plain','tag','attribute','property','string','comment','declaration','entity','keyword','number','punctuation','cdata'];
export function indexStudioXml(source){
  const tokens=tokenizeStudioXml(source);
  if(!tokens)return null;
  const starts=new Uint32Array(tokens.length+1),kinds=new Uint8Array(tokens.length);
  for(let i=0;i<tokens.length;i++){starts[i+1]=starts[i]+tokens[i].text.length;kinds[i]=XML_COLOR_KINDS.indexOf(tokens[i].kind);}
  const lines=[0];for(let i=0;i<source.length;i++)if(source.charCodeAt(i)===10)lines.push(i+1);
  return {starts,kinds,lines:Uint32Array.from(lines)};
}
// The same first-party local module serves as a text-only worker. No eval,
// template code execution, external requests or changes to the source.
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  self.addEventListener('message',event=>{
    const {id,source}=event.data||{};
    if(!Number.isSafeInteger(id)||typeof source!=='string')return;
    try{
      const index=indexStudioXml(source);
      self.postMessage({id,index},index?[index.starts.buffer,index.kinds.buffer,index.lines.buffer]:[]);
    }catch{self.postMessage({id,index:null});}
  });
}

function jumpToLine(textarea, lineNumber, offsets) {
  const line = Math.max(1, Number(lineNumber) || 1);
  const lines = textarea.value.split('\n');
  const clamped = Math.min(line, lines.length);
  let pos = 0;
  for (let i = 0; i < clamped - 1; i++) pos += lines[i].length + 1;
  const end = pos + (lines[clamped - 1]?.length || 0);
  textarea.focus();
  textarea.setSelectionRange(pos, end);
  const step = parseFloat(getComputedStyle(textarea).lineHeight) || 18;
  textarea.scrollTop = Math.max(0, (offsets?.[clamped - 1] ?? (clamped - 1) * step) - 2 * step);
}

function extractErrorLine(err) {
  const locLine = err?.location?.line ?? err?.issue?.location?.line;
  if (Number.isInteger(locLine) && locLine > 0) return locLine;
  const m = /(?:line|السطر)\s*(\d+)/i.exec(err?.message || '');
  return m ? Number(m[1]) : null;
}

const formatMs = ms => ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms}ms`;

export function mountStudioExtras(container,{canReplaceContent=()=>true,contentReplaced=()=>{},setContentReplacing=()=>{},canSwitchProject=()=>true,projectSwitched=()=>{},translationWorkspaceChanged=()=>{},canRestoreTheme=canSwitchProject,setThemeRestoring=()=>true,themeRestored=projectSwitched,openThemeImport=()=>{}}={}) {
  container.textContent = '';

  const notice = el('div', { class: 'tools-status', role: 'status', 'data-tone': '' }, ['جاهز.']);
  const say = (msg, tone = 'ok', {toast=true}={}) => {
    const resolved = tone === true ? 'error' : tone === false ? 'ok' : tone;
    if(resolved==='error')msg=window.StudioI18n?.errorSource?.(msg)||msg;
    notice.textContent = msg;
    notice.setAttribute('data-tone', resolved);
    if(toast)return window.StudioToast?.show(t(msg),{tone:resolved});
  };
  container.appendChild(el('div', { class: 'tools-topbar' }, [notice]));

  // Live overview KPI strip (populated strictly from real local API responses)
  const makeStat = (iconName, label, initial = '—') => {
    const val = el('strong', { text: initial });
    const box = el('div', { class: 'tools-stat' }, [
      el('div', { class: 'tools-stat-ico' }, [icon(iconName, 17)]),
      el('div', { class: 'tools-stat-body' }, [
        el('small', { text: label }),
        val
      ])
    ]);
    return { box, set: (text, tone = '') => { val.textContent = text; box.setAttribute('data-tone', tone); } };
  };
  const statBlogger = makeStat('cloud', 'حالة Blogger', '—');
  const statBackups = makeStat('history', 'النسخ الاحتياطية', '0');
  const statWorkspaces = makeStat('layers', 'المشاريع', '0');
  const statPlugins = makeStat('plug', 'إضافات Studio المثبّتة', '0');
  container.appendChild(el('div', { class: 'tools-overview', role: 'region', 'aria-label': 'ملخص حالة الاستوديو' }, [
    statBlogger.box, statBackups.box, statWorkspaces.box, statPlugins.box
  ]));

  // Filter chips (high-contrast ink active pill)
  const filterGroups = [
    ['all', 'الكل'],
    ['audit', 'فحص الأداء وSEO'],
    ['code', 'محرّر XML والسجل'],
    ['content', 'التخطيط والمحتوى'],
    ['blogger', 'حساب Blogger'],
    ['projects', 'المشاريع والإضافات']
  ];
  const cards = [];
  const registerCard = node => { cards.push(node); container.appendChild(node); return node; };
  const filterButtons = [];
  const applyFilter = group => {
    for (const b of filterButtons) b.setAttribute('aria-pressed', String(b.dataset.filter === group));
    for (const c of cards) c.classList.toggle('hidden-by-filter', group !== 'all' && c.dataset.group !== group);
  };
  container.appendChild(el('div', { class: 'tools-filter', role: 'group', 'aria-label': 'تصفية أدوات التطوير' },
    filterGroups.map(([id, label], i) => {
      const btn = el('button', {
        type: 'button', class: 'chip', 'data-filter': id, 'aria-pressed': String(i === 0), text: label,
        on: { click: () => applyFilter(id) }
      });
      filterButtons.push(btn);
      return btn;
    })
  ));

  // 1. Local PageSpeed & SEO Audit
  let auditDevice = 'mobile';
  const aPath = el('input', { type: 'text', value: '/', placeholder: '/posts/...', dir: 'ltr' });
  const aBadge = el('span', { class: 'tools-badge', text: 'تقدير محلي' });
  const aGauges = el('div', { class: 'tools-gauges' });
  const aVitals = el('div', { class: 'tools-vitals' });
  const aRecs = el('div', { class: 'tools-recs' });
  const aChecks = el('ul', { class: 'tools-checks' });
  const devMobileBtn = el('button', { type: 'button', 'aria-pressed': 'true', text: 'جوال' });
  const devDesktopBtn = el('button', { type: 'button', 'aria-pressed': 'false', text: 'سطح المكتب' });
  const setAuditDevice = next => {
    auditDevice = next;
    devMobileBtn.setAttribute('aria-pressed', String(next === 'mobile'));
    devDesktopBtn.setAttribute('aria-pressed', String(next === 'desktop'));
  };
  devMobileBtn.addEventListener('click', () => setAuditDevice('mobile'));
  devDesktopBtn.addEventListener('click', () => setAuditDevice('desktop'));

  let auditBusy=false;
  const runPageAudit = async event => {
    if(auditBusy)return;auditBusy=true;const button=event?.currentTarget;if(button)button.disabled=true;
    try {
      const target = aPath.value.trim() || '/';
      const r = await api(`template/audit?path=${encodeURIComponent(target)}&device=${auditDevice}`);
      aBadge.textContent = `${'تقدير محلي'} · ${r.device === 'mobile' ? 'جوال' : 'سطح المكتب'}`;
      aBadge.setAttribute('data-tone', scoreTone(r.scores.performance));

      aGauges.textContent = '';
      aGauges.appendChild(scoreGauge('الأداء', r.scores.performance));
      aGauges.appendChild(scoreGauge('SEO', r.scores.seo));
      aGauges.appendChild(scoreGauge('إمكانية الوصول', r.scores.accessibility));
      aGauges.appendChild(scoreGauge('أفضل الممارسات', r.scores.bestPractices));

      aVitals.textContent = '';
      const metrics = [
        ['FCP (تقديري)', formatMs(r.vitals.fcpMs)],
        ['LCP (تقديري)', formatMs(r.vitals.lcpMs)],
        ['CLS (تقديري)', String(r.vitals.cls)],
        ['TBT (تقديري)', formatMs(r.vitals.tbtMs)],
        ['HTML / XML', `${(r.sizes.htmlBytes / 1024).toFixed(1)} / ${(r.sizes.xmlBytes / 1024).toFixed(1)} KB`],
        ['CSS / JS مضمّن', `${(r.sizes.inlineStyleBytes / 1024).toFixed(1)} / ${(r.sizes.inlineScriptBytes / 1024).toFixed(1)} KB`],
        ['عناصر DOM', `${r.dom.nodeCount} (عمق ${r.dom.maxDepth})`],
        ['الكلمات / الصور', `${r.seo.wordCount} / ${r.seo.images}`]
      ];
      for (const [k, v] of metrics) {
        aVitals.appendChild(el('div', { class: 'tools-metric' }, [
          el('small', { text: k }),
          el('strong', { text: v })
        ]));
      }

      aRecs.textContent = '';
      if (r.recommendations.length) {
        aRecs.appendChild(el('div', { class: 'tools-subhead', text: 'أولويات التحسين المقترحة' }));
        for (const rec of r.recommendations.slice(0, 12)) {
          aRecs.appendChild(el('div', { class: 'tools-rec', 'data-priority': rec.priority }, [
            el('span', { class: 'tools-badge', 'data-tone': rec.priority === 'high' ? 'error' : rec.priority === 'medium' ? 'warn' : '', text: ({high:'مرتفعة',medium:'متوسطة',low:'منخفضة'})[rec.priority]||rec.priority }),
            el('span', {},[el('span',{text:'['+(({performance:'الأداء',seo:'SEO',accessibility:'إمكانية الوصول',bestPractices:'أفضل الممارسات'})[rec.category]||rec.category)+']'}),' ',el('span',{text:diagnosticSource(rec.text)})])
          ]));
        }
      }

      aChecks.textContent = '';
      const groups = [['performance', 'الأداء'], ['seo', 'SEO'], ['accessibility', 'إمكانية الوصول'], ['bestPractices', 'أفضل الممارسات']];
      for (const [gKey, gLabel] of groups) {
        for (const c of r.checks[gKey] || []) {
          aChecks.appendChild(el('li', { 'data-tone': c.ok ? 'ok' : 'warn' }, [
            el('span',{},[el('span',{text:`${c.ok ? '✓' : '✗'} [${gLabel}]`}), ' ',el('span',{text:diagnosticSource(c.label)})]),
            el('strong', { rawText: c.value, dir: 'ltr' })
          ]));
        }
      }
      say(`${t('اكتمل الفحص المحلي:')} ${r.scores.performance}/100 · SEO ${r.scores.seo}/100`, scoreTone(Math.min(r.scores.performance, r.scores.seo)));
    } catch (e) { say(e.message, 'error'); }finally{auditBusy=false;if(button)button.disabled=false;}
  };

  registerCard(card('فحص PageSpeed و SEO محلياً', [
    el('p', { class: 'tools-note', text: 'فحص محلي سريع ومقدّر (لا يتصل بخوادم Google Lighthouse) لقراءة مؤشرات الأداء، SEO، OpenGraph، JSON-LD، إمكانية الوصول، وأحجام الأصول.' }),
    el('div', { class: 'tools-fields' }, [
      aPath,
      el('div', { class: 'tools-dev-seg', role: 'group' }, [devMobileBtn, devDesktopBtn])
    ]),
    el('button', { type: 'button', class: 'btn primary block', text: 'فحص الأداء و SEO', title: 'تشغيل فحص PageSpeed و SEO', on: { click: runPageAudit } }),
    aGauges,
    aVitals,
    aRecs,
    aChecks
  ], { id: 'bls-page-audit-card', group: 'audit', badge: aBadge, icon: 'gauge', accent: 'teal', subtitle: 'مؤشرات الأداء، SEO، إمكانية الوصول وأحجام الأصول محلياً' }));

  // 2. Blogger Upload Validator (content-aware proportional button row)
  const valList = el('ul', { class: 'tools-checks' });
  const valBadge = el('span', { class: 'tools-badge', text: 'XML' });
  let validateBusy=false;
  const runValidate = async event => {
    if(validateBusy)return;validateBusy=true;const button=event?.currentTarget;if(button)button.disabled=true;
    try {
      const v = await api('template/validate');
      valBadge.textContent = v.readyForBlogger ? 'جاهز للرفع' : 'يحتاج إصلاح';
      valBadge.setAttribute('data-tone', v.readyForBlogger ? 'ok' : 'error');
      valList.textContent = '';
      valList.appendChild(el('li', { 'data-tone': v.readyForBlogger ? 'ok' : 'error' }, [
        el('span', { text: v.readyForBlogger ? '✅ القالب جاهز للرفع على Blogger' : '❌ توجد ملاحظات يجب إصلاحها قبل الرفع' }),
        el('strong', { rawText: `${(v.bytes / 1024).toFixed(1)} KB`, dir: 'ltr' })
      ]));
      for (const c of v.checks || []) valList.appendChild(el('li', { 'data-tone': c.ok ? 'ok' : 'error' }, [el('span',{},[c.ok?'✓ ':'✗ ',el('span',{text:diagnosticSource(c.label)})])]));
      for (const e of v.errors || []) valList.appendChild(el('li', { 'data-tone': 'error' }, [el('span',{},[el('span',{text:'خطأ:'}),' ',el('span',{text:diagnosticSource(e.message)})])]));
      for (const w of v.warnings || []) valList.appendChild(el('li', { 'data-tone': 'warn' }, [el('span',{},[el('span',{text:'تنبيه:'}),' ',el('span',{text:diagnosticSource(w.message)})])]));
      say(`${t('تم فحص القالب')} (${(v.bytes / 1024).toFixed(1)} KB).`, v.readyForBlogger ? 'ok' : 'warn');
    } catch (e) { say(e.message, 'error'); }finally{validateBusy=false;if(button)button.disabled=false;}
  };
  let themeRestoreBusy=false;
  const restoreTheme=async event=>{
    if(themeRestoreBusy)return;
    themeRestoreBusy=true;const button=event.currentTarget;button.disabled=true;
    let locked=false,result=null;
    try{
      const {revision}=await api('template?report=0');
      if(typeof revision!=='string')throw new Error(t('تعذر تحميل إصدار القالب.'));
      // Recheck after the read, because the user may have edited while it was
      // in flight. The revision binds the confirmed operation to this disk state.
      if(!confirmXmlDiscard()||!canRestoreTheme())return;
      if(!confirm(t('استعادة آخر تخصيص مظهر')+'\n'+t('هل تريد استعادة هذه النسخة من القالب؟')))return;
      if(setThemeRestoring(true)===false)return;
      locked=true;xmlSaving=true;++xmlLoadSerial;xmlArea.readOnly=true;
      result=await api('theme/restore','POST',{revision});
    }catch(e){say(e.message,'error');}
    finally{
      if(locked){xmlSaving=false;xmlArea.readOnly=false;setThemeRestoring(false);}
      themeRestoreBusy=false;button.disabled=false;
    }
    if(result){
      themeRestored(result);
      await Promise.allSettled([loadXml({force:true}),loadHistory(),loadLayoutChoices()]);
      say('تمت استعادة آخر تخصيص مظهر.');
    }
  };
  registerCard(card('مدقّق جاهزية الرفع على Blogger', [
    el('div', { class: 'btn-flow' }, [
      el('button', { type: 'button', class: 'btn primary', text: 'فحص القالب', title: 'فحص القالب النشط', on: { click: runValidate } }),
      el('a', { href: '/__studio/api/template/export', download: 'blogger-theme.xml', class: 'btn', text: 'تصدير XML', title: 'تصدير / تنزيل XML' }),
      el('button', { type: 'button', class: 'btn', text: 'استعادة المظهر', title: 'استعادة آخر تخصيص مظهر', on: { click: restoreTheme } })
    ]),
    valList
  ], { id: 'bls-validator-card', group: 'audit', badge: valBadge, icon: 'shield', accent: 'teal', subtitle: 'تحقق من توافق XML وقواعد الرفع قبل نشر القالب' }));

  // 3. Inline XML Code Editor (paired toolbar: zero orphans)
  let editorRevision, xmlBaseline='', xmlLoadSerial=0, xmlSaving=false;
  const lineGutter = el('div', { 'aria-hidden': 'true', class: 'tools-gutter', dir: 'ltr' }, ['1']);
  const xmlArea = el('textarea', { rows: 16, dir: 'ltr', spellcheck: 'false', wrap: 'off', 'aria-label': 'محرّر XML' });
  const xmlErrorBadge = el('span', { class: 'tools-badge', 'data-tone': 'error', style: 'display:none' });
  const codeColor=el('pre',{class:'tools-code-color','aria-hidden':'true','data-no-i18n-text':'',dir:'ltr'});
  const codeWrap=el('div',{class:'tools-code-wrap'},[codeColor,xmlArea]);
  const editorFrame = el('div', { class: 'tools-editor', dir: 'ltr', 'data-wrap': 'false' }, [lineGutter, codeWrap]);
  // Keep the entire source as text, but color only the visible lines plus a
  // buffer. Commercial-sized themes can have >100k lexical tokens; creating
  // that many DOM nodes on a phone is unnecessarily expensive.
  let highlightedValue=null,highlightTimer=0,paintFrame=0,composing=false,highlightingEnabled=true;
  let colorCodes=null,colorStarts=[],colorLines=[],colorWindow='',colorText=null,highlightWorker=null,workerFailed=false,highlightSerial=0;
  const highlightStatus=el('span',{class:'tools-editor-highlight-status',role:'status',hidden:true});
  const colorKinds=XML_COLOR_KINDS.slice(1);
  const customHighlights=typeof CSS!=='undefined'&&CSS.highlights&&typeof Highlight==='function';
  try{highlightingEnabled=localStorage.getItem('studio.xml.highlight')!=='false';}catch{}
  const clearColorRanges=()=>{if(customHighlights)for(const kind of colorKinds)CSS.highlights.delete('bls-xml-'+kind);};
  const highlightState=(state)=>{
    if(editorFrame.dataset.highlightState===state)return;
    editorFrame.dataset.highlight=String(state==='ready');editorFrame.dataset.highlightState=state;
    highlightStatus.hidden=state!=='limit'&&state!=='layout';
    highlightStatus.textContent=state==='limit'?t('القالب كبير جداً للتلوين؛ يبقى التحرير متاحاً.'):state==='layout'?t('تعذر محاذاة التلوين في هذا العرض؛ يبقى التحرير متاحاً.'):'';
  };
  const upperIndex=(values,target)=>{let lo=0,hi=values.length;while(lo<hi){const mid=(lo+hi)>>>1;if(values[mid]<=target)lo=mid+1;else hi=mid;}return Math.max(0,lo-1);};
  const visibleColorRange=()=>{
    const source=highlightedValue||'',css=getComputedStyle(xmlArea),step=parseFloat(css.lineHeight)||18;
    if(wordWrap&&lineOffsets?.length!==colorLines.length)return null;
    const padTop=parseFloat(css.paddingTop)||0,padBottom=parseFloat(css.paddingBottom)||0;
    const at=y=>wordWrap?upperIndex(lineOffsets,Math.max(0,y-padTop)):Math.floor(Math.max(0,y-padTop)/step);
    const first=Math.min(colorLines.length-1,Math.max(0,at(xmlArea.scrollTop)-2));
    const last=Math.min(colorLines.length,Math.max(first+1,at(xmlArea.scrollTop+xmlArea.clientHeight)+3));
    const begin=colorLines[first]||0,end=colorLines[last]??source.length;
    const offset=wordWrap?lineOffsets[first]:first*step;
    const nextOffset=wordWrap?(lineOffsets[last]??wrappedTotal):last*step;
    const expectedHeight=nextOffset-offset+padTop+padBottom+(last<colorLines.length?step:0);
    // Keep the duplicated DOM text limited to whole visible logical lines,
    // preserving the textarea's shaping and wrapping.
    if(end-begin>160000)return null;
    let paintBegin=begin,paintEnd=end;
    if(end-begin>42000){
      const closest=Math.min(colorLines.length-1,Math.max(0,at(xmlArea.scrollTop)));
      const lineStart=colorLines[closest]||0,lineEnd=colorLines[closest+1]??source.length;
      const approx=Math.max(1,parseFloat(css.fontSize)*.60);
      const innerOffset=wordWrap?Math.floor(Math.max(0,xmlArea.scrollTop-(lineOffsets?.[closest]||0))/step)*Math.max(1,Math.floor(xmlArea.clientWidth/approx)):Math.floor(xmlArea.scrollLeft/approx);
      const center=Math.min(lineEnd,lineStart+innerOffset);paintBegin=Math.max(begin,center-16000);paintEnd=Math.min(end,center+26000);
    }
    return {begin,end,paintBegin,paintEnd,offset,expectedHeight,step};
  };
  const paintColorWindow=()=>{
    if(!highlightingEnabled||composing||highlightedValue!==xmlArea.value||!xmlArea.clientWidth||!colorCodes)return;
    const view=visibleColorRange();
    if(!view){highlightState(wordWrap&&!lineOffsets?'pending':'layout');return;}
    const {begin,end,paintBegin,paintEnd,offset,expectedHeight,step}=view;
    const key=begin+':'+end+':'+paintBegin+':'+paintEnd;
    if(key!==colorWindow){
      colorWindow=key;
      const colored=[];let i=upperIndex(colorStarts,paintBegin);
      for(;i<colorCodes.length&&colorStarts[i]<paintEnd;i++){
        const from=Math.max(paintBegin,colorStarts[i]),to=Math.min(paintEnd,colorStarts[i+1]);
        if(colorCodes[i]&&to>from)colored.push({kind:XML_COLOR_KINDS[colorCodes[i]],from:from-begin,to:to-begin});
      }
      const value=highlightedValue.slice(begin,end)+(highlightedValue[end-1]==='\n'||begin===end?'\u200b':'');
      clearColorRanges();
      if(customHighlights){
        colorText=document.createTextNode(value);codeColor.replaceChildren(colorText);
        const groups=new Map();
        for(const {kind,from,to} of colored){const range=document.createRange();range.setStart(colorText,from);range.setEnd(colorText,to);if(!groups.has(kind))groups.set(kind,new Highlight());groups.get(kind).add(range);}
        for(const [kind,ranges] of groups)CSS.highlights.set('bls-xml-'+kind,ranges);
      }else{
        const fragment=document.createDocumentFragment();let pos=0;
        for(const {kind,from,to} of colored){if(from>pos)fragment.append(document.createTextNode(value.slice(pos,from)));fragment.append(el('span',{class:'tok-'+kind,rawText:value.slice(from,to)}));pos=to;}
        fragment.append(document.createTextNode(value.slice(pos)));codeColor.replaceChildren(fragment);
      }
    }
    const wantedTop=Math.max(0,xmlArea.scrollTop-offset);
    codeColor.scrollTop=wantedTop;codeColor.scrollLeft=xmlArea.scrollLeft;
    // Never hide the actual text if geometry cannot be mirrored exactly.
    const aligned=Math.abs(codeColor.scrollHeight-Math.max(codeColor.clientHeight,expectedHeight))<=step+2&&Math.abs(codeColor.scrollTop-wantedTop)<=2&&Math.abs(codeColor.scrollLeft-xmlArea.scrollLeft)<=2;
    highlightState(aligned?'ready':'layout');
  };
  const syncHighlightScroll=()=>{if(!highlightingEnabled||composing)return;if(!paintFrame)paintFrame=requestAnimationFrame(()=>{paintFrame=0;paintColorWindow();});};
  let colorLayoutKey='';
  const syncHighlightLayout=()=>{
    if(!xmlArea.clientWidth)return;
    const css=getComputedStyle(xmlArea);
    const props=['fontFamily','fontSize','fontStyle','fontWeight','lineHeight','letterSpacing','wordSpacing','tabSize','whiteSpace','overflowWrap','wordBreak','textIndent','textAlign','fontKerning','fontVariantLigatures','paddingTop','paddingBottom','paddingLeft','paddingRight'];
    const key=props.map(property=>css[property]).join('|')+'|'+xmlArea.clientWidth+'|'+xmlArea.clientHeight;
    if(key!==colorLayoutKey){
      colorLayoutKey=key;for(const property of props)codeColor.style[property]=css[property];
      codeColor.style.width=xmlArea.clientWidth+'px';codeColor.style.height=xmlArea.clientHeight+'px';colorWindow='';
    }
    if(!highlightingEnabled||composing)highlightState('off');
    else if(!colorCodes||highlightedValue!==xmlArea.value){if(editorFrame.dataset.highlightState!=='limit')highlightState('pending');}
    else syncHighlightScroll();
  };
  const applyHighlightIndex=(id,index,source)=>{
    if(id!==highlightSerial||source!==xmlArea.value||!highlightingEnabled||composing)return;
    if(!index){highlightedValue=source;colorCodes=null;codeColor.replaceChildren();highlightState('limit');return;}
    colorCodes=index.kinds;colorStarts=index.starts;colorLines=index.lines;highlightedValue=source;colorWindow='';syncHighlightLayout();
  };
  const lexHighlight=(id,source)=>{
    if(id!==highlightSerial||!highlightingEnabled||composing)return;
    if(!workerFailed&&typeof Worker==='function'){
      try{
        if(!highlightWorker)highlightWorker=new Worker(import.meta.url,{type:'module',name:'studio-xml-color'});
        const worker=highlightWorker;
        worker.onmessage=event=>{
          const data=event.data||{};if(data.id!==id)return;applyHighlightIndex(id,data.index,source);
        };
        worker.onerror=()=>{
          worker.terminate();if(highlightWorker===worker)highlightWorker=null;workerFailed=true;
          if(id===highlightSerial)applyHighlightIndex(id,indexStudioXml(source),source);
        };
        worker.postMessage({id,source});return;
      }catch{highlightWorker?.terminate();highlightWorker=null;workerFailed=true;}
    }
    applyHighlightIndex(id,indexStudioXml(source),source);
  };
  const updateHighlight=()=>{
    clearTimeout(highlightTimer);if(paintFrame){cancelAnimationFrame(paintFrame);paintFrame=0;}
    const id=++highlightSerial;clearColorRanges();colorWindow='';
    if(!highlightingEnabled||composing){highlightState('off');return;}
    const source=xmlArea.value;
    if(!xmlArea.clientWidth){highlightState('pending');return;}
    if(highlightedValue===source&&colorCodes){syncHighlightScroll();return;}
    highlightState('pending');
    // Avoid starting a full lex on every keystroke. In modern WebViews the
    // lex/index job runs off the UI thread with only compact offsets returned.
    highlightTimer=setTimeout(()=>lexHighlight(id,source),180);
  };
  xmlArea.addEventListener('compositionstart',()=>{composing=true;updateHighlight();});
  xmlArea.addEventListener('compositionend',()=>{composing=false;updateHighlight();});
  xmlArea.addEventListener('input',updateHighlight);
  xmlArea.addEventListener('scroll',syncHighlightScroll);
  const mirror = el('div', { class: 'tools-editor-mirror', 'aria-hidden': 'true', dir: 'ltr' });
  const fontOutput = el('output', { class: 'tools-editor-size', dir: 'ltr', 'aria-live': 'polite', rawText: '12px' });
  const positionOutput = el('span', { class: 'tools-editor-position', dir: 'ltr', rawText:'Ln 1 · Col 1' });
  let fontSize = 12, wordWrap = false, lineOffsets = null, wrappedTotal=0, measureTimer = 0, pendingAnchor = null;
  let wrapCache=null,wrapJob=null,wrapFrame=0,gutterMode='',gutterCount=0;
  const wrapMirror=el('div',{class:'tools-editor-mirror','aria-hidden':'true',dir:'ltr'});
  try { fontSize = Math.max(10, Math.min(24, Number(localStorage.getItem('studio.xml.font')) || 12)); wordWrap = localStorage.getItem('studio.xml.wrap') === 'true'; } catch {}
  const syncPosition = () => {
    const before = xmlArea.value.slice(0, xmlArea.selectionStart);
    positionOutput.textContent = 'Ln ' + (before.split('\n').length) + ' · Col ' + (before.length - before.lastIndexOf('\n'));
  };
  const captureEditorAnchor = () => {
    const top=xmlArea.scrollTop,step=parseFloat(getComputedStyle(xmlArea).lineHeight)||fontSize*1.5;
    if(wordWrap&&lineOffsets?.length){let lo=0,hi=lineOffsets.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(lineOffsets[mid]<=top)lo=mid;else hi=mid-1;}return {line:lo,offset:top-lineOffsets[lo]};}
    if(wordWrap)return {line:xmlArea.value.slice(0,xmlArea.selectionStart).split(String.fromCharCode(10)).length-1,offset:0};
    const line=Math.floor(top/step);return {line,offset:top-line*step};
  };
  const restoreEditorAnchor = () => {
    if(!pendingAnchor)return;
    const step=parseFloat(getComputedStyle(xmlArea).lineHeight)||fontSize*1.5;
    const line=Math.max(0,Math.min(pendingAnchor.line,xmlArea.value.split(String.fromCharCode(10)).length-1));
    const pos=wordWrap?(lineOffsets?.[line]??wrappedPrefixOffset(line)):line*step;
    xmlArea.scrollTop=Math.max(0,pos+Math.min(pendingAnchor.offset,step));lineGutter.scrollTop=xmlArea.scrollTop;pendingAnchor=null;
  };
  const wrappedPrefixOffset = line => {
    if(!line||!xmlArea.clientWidth)return 0;
    const css=getComputedStyle(xmlArea);
    mirror.style.width=(xmlArea.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight))+'px';
    mirror.style.fontFamily=css.fontFamily;mirror.style.fontSize=css.fontSize;mirror.style.lineHeight=css.lineHeight;mirror.style.tabSize=css.tabSize;
    const marker=document.createElement('span');marker.textContent='​';
    mirror.replaceChildren(document.createTextNode(xmlArea.value.split(String.fromCharCode(10)).slice(0,line).join(String.fromCharCode(10))+String.fromCharCode(10)),marker);
    editorFrame.append(mirror);const offset=marker.getBoundingClientRect().top-mirror.getBoundingClientRect().top;
    mirror.remove();mirror.replaceChildren();return Math.max(0,offset);
  };
  const cancelWrapJob=()=>{
    if(wrapFrame)cancelAnimationFrame(wrapFrame);wrapFrame=0;wrapJob=null;
    wrapMirror.remove();wrapMirror.replaceChildren();
  };
  const scheduleWrapped=()=>{
    clearTimeout(measureTimer);cancelWrapJob();lineOffsets=null;
    measureTimer=setTimeout(measureWrapped,100);
  };
  const measureWrapped = () => {
    clearTimeout(measureTimer);measureTimer=0;
    if(!wordWrap||!xmlArea.clientWidth)return;
    const css=getComputedStyle(xmlArea),lineHeight=parseFloat(css.lineHeight)||fontSize*1.5,source=xmlArea.value;
    const contentWidth=xmlArea.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
    if(contentWidth<=0)return;
    const lines=source.split('\n'),key=[contentWidth,css.fontFamily,css.fontSize,css.lineHeight,css.tabSize].join('|');
    if(wrapJob?.source===source&&wrapJob.key===key)return;
    cancelWrapJob();
    // Protect phone memory on unusually large templates. The position and jump controls remain usable.
    if(lines.length>15000||source.length>2000000){lineGutter.hidden=true;lineOffsets=null;restoreEditorAnchor();syncHighlightScroll();return;}
    lineGutter.hidden=false;
    const prior=wrapCache?.key===key?wrapCache:null;
    const heights=new Float64Array(lines.length);
    let first=0,last=lines.length,oldLast=prior?.lines.length||0;
    if(prior){
      while(first<Math.min(lines.length,prior.lines.length)&&lines[first]===prior.lines[first]){heights[first]=prior.heights[first];first++;}
      while(last>first&&oldLast>first&&lines[last-1]===prior.lines[oldLast-1]){heights[--last]=prior.heights[--oldLast];}
    }
    const finish=()=>{
      const job=wrapJob;
      if(!job||job.source!==xmlArea.value||!wordWrap||!xmlArea.clientWidth){cancelWrapJob();return;}
      const offsets=new Float64Array(lines.length);let y=0;
      for(let i=0;i<lines.length;i++){offsets[i]=y;y+=heights[i];}
      // A common single-line edit reuses all gutter rows except the changed
      // range. A changed width/font or line count receives a fresh exact gutter.
      if(prior&&gutterMode==='wrapped'&&gutterCount===lines.length&&prior.lines.length===lines.length){
        for(let i=first;i<last;i++)lineGutter.children[i].style.height=heights[i]+'px';
      }else{
        const numbers=document.createDocumentFragment();
        for(let i=0;i<lines.length;i++){const number=document.createElement('div');number.textContent=String(i+1);number.style.height=heights[i]+'px';numbers.append(number);}
        lineGutter.replaceChildren(numbers);
      }
      gutterMode='wrapped';gutterCount=lines.length;lineOffsets=offsets;wrappedTotal=y;wrapCache={key,lines,heights};
      cancelWrapJob();restoreEditorAnchor();lineGutter.scrollTop=xmlArea.scrollTop;syncHighlightScroll();
    };
    wrapJob={source,key};
    if(first===last){finish();return;}
    wrapMirror.style.width=contentWidth+'px';wrapMirror.style.fontFamily=css.fontFamily;wrapMirror.style.fontSize=css.fontSize;wrapMirror.style.lineHeight=css.lineHeight;wrapMirror.style.tabSize=css.tabSize;
    let cursor=first;
    const measureBatch=()=>{
      wrapFrame=0;
      if(wrapJob?.source!==xmlArea.value||!wordWrap||!xmlArea.clientWidth){cancelWrapJob();return;}
      const fragment=document.createDocumentFragment();let chars=0,stop=cursor;
      // Split style/layout work over animation frames instead of one 6000+
      // row forced layout. Cache line heights by geometry between edits.
      while(stop<last&&stop-cursor<192&&(chars<26000||stop===cursor)){const row=document.createElement('div');row.textContent=lines[stop]||'\u200b';fragment.append(row);chars+=lines[stop].length;stop++;}
      wrapMirror.replaceChildren(fragment);editorFrame.append(wrapMirror);
      for(let i=cursor;i<stop;i++)heights[i]=Math.max(lineHeight,wrapMirror.children[i-cursor].getBoundingClientRect().height);
      wrapMirror.remove();wrapMirror.replaceChildren();cursor=stop;
      if(cursor<last)wrapFrame=requestAnimationFrame(measureBatch);else finish();
    };
    wrapFrame=requestAnimationFrame(measureBatch);
  };
  const syncLineNumbers = () => {
    syncPosition();lineOffsets=null;clearTimeout(measureTimer);
    if(wordWrap){scheduleWrapped();return;}
    cancelWrapJob();
    const count = Math.max(1, xmlArea.value.split('\n').length);
    lineGutter.hidden=false;
    if(gutterMode!=='plain'||gutterCount!==count){
      const out = new Array(count);
      for (let i = 0; i < count; i++) out[i] = i + 1;
      lineGutter.textContent=out.join('\n');gutterMode='plain';gutterCount=count;
    }
    restoreEditorAnchor();lineGutter.scrollTop=xmlArea.scrollTop;
  };
  const goToEditorLine = n => {
    if(wordWrap&&!lineOffsets)measureWrapped();
    jumpToLine(xmlArea,n,lineOffsets);if(wordWrap&&!lineOffsets)xmlArea.scrollTop=Math.max(0,wrappedPrefixOffset(Math.min(n-1,xmlArea.value.split(String.fromCharCode(10)).length-1))-2*(parseFloat(getComputedStyle(xmlArea).lineHeight)||fontSize*1.5));syncPosition();lineGutter.scrollTop=xmlArea.scrollTop;
  };
  const searchInput=el('input',{id:'xml-search-input',type:'search',dir:'ltr',placeholder:'ابحث عن وسم أو نص في XML','aria-label':'البحث في XML',autocomplete:'off',spellcheck:'false'});
  const searchButton=el('button',{id:'xml-search-submit',type:'button',class:'btn',title:'بحث في XML'},[icon('search',16),el('span',{text:'بحث'})]);
  const searchPrev=el('button',{id:'xml-search-prev',type:'button',class:'btn',title:'النتيجة السابقة','aria-label':'النتيجة السابقة',disabled:true},[icon('up',18)]);
  const searchNext=el('button',{id:'xml-search-next',type:'button',class:'btn',title:'النتيجة التالية','aria-label':'النتيجة التالية',disabled:true},[icon('down',18)]);
  const searchStatus=el('span',{id:'xml-search-status',class:'tools-xml-search-status',role:'status','aria-live':'polite'});
  const searchCount=el('span',{id:'xml-search-count',dir:'ltr','aria-live':'polite',rawText:'0 / 0'});
  const searchResults=el('div',{class:'tools-xml-search-results',hidden:true},[searchStatus,searchCount,searchPrev,searchNext]);
  let searchMatches=[],searchIndex=-1,searchValue=null,searchTerm=null;
  const resetXmlSearch=()=>{
    searchMatches=[];searchIndex=-1;searchValue=null;searchTerm=null;
    searchResults.hidden=true;searchPrev.disabled=searchNext.disabled=true;searchStatus.textContent='';searchCount.textContent='0 / 0';
  };
  const revealXmlMatch=(start,end)=>{
    const value=xmlArea.value, before=value.slice(0,start), line=before.split('\n').length-1;
    const prefix=before.slice(before.lastIndexOf('\n')+1);
    // Measure the exact visual row and horizontal offset using the same font,
    // wrapping and tab width as the textarea, including matches on long lines.
    if(wordWrap&&!lineOffsets)measureWrapped();
    const css=getComputedStyle(xmlArea),step=parseFloat(css.lineHeight)||fontSize*1.5;
    const padX=parseFloat(css.paddingLeft)||0,padY=parseFloat(css.paddingTop)||0;
    const width=Math.max(1,xmlArea.clientWidth-padX-(parseFloat(css.paddingRight)||0));
    const marker=document.createElement('span');marker.textContent='\u200b';
    mirror.style.width=width+'px';mirror.style.fontFamily=css.fontFamily;mirror.style.fontSize=css.fontSize;mirror.style.lineHeight=css.lineHeight;mirror.style.tabSize=css.tabSize;
    mirror.style.whiteSpace=wordWrap?'pre-wrap':'pre';
    mirror.style.overflowWrap=wordWrap?'break-word':'normal';
    mirror.replaceChildren(document.createTextNode(prefix),marker);editorFrame.append(mirror);
    const rect=mirror.getBoundingClientRect(),point=marker.getBoundingClientRect();
    const x=Math.max(0,point.left-rect.left),y=Math.max(0,point.top-rect.top);
    mirror.remove();mirror.replaceChildren();mirror.style.whiteSpace='';mirror.style.overflowWrap='';
    const base=wordWrap?(lineOffsets?.[line]??wrappedPrefixOffset(line)):line*step;
    xmlArea.focus({preventScroll:true});xmlArea.setSelectionRange(start,end);
    xmlArea.scrollTop=Math.max(0,base+y+padY-step*2);
    if(!wordWrap)xmlArea.scrollLeft=Math.max(0,x+padX-width*.2);
    syncPosition();lineGutter.scrollTop=xmlArea.scrollTop;
    xmlArea.scrollIntoView({block:'nearest',inline:'nearest'});
  };
  const navigateXmlSearch=(direction=0)=>{
    const query=searchInput.value,value=xmlArea.value;
    if(!query){resetXmlSearch();return;}
    if(searchTerm!==query||searchValue!==value){
      searchTerm=query;searchValue=value;searchMatches=[];searchIndex=-1;
      let from=0,match;
      while((match=value.indexOf(query,from))!==-1){searchMatches.push(match);from=match+query.length;}
    }
    searchResults.hidden=false;
    searchPrev.disabled=searchNext.disabled=searchMatches.length<2;
    if(!searchMatches.length){searchStatus.textContent='لا توجد نتائج مطابقة';searchCount.textContent='0 / 0';return;}
    const length=searchMatches.length;
    searchIndex=searchIndex<0?(direction<0?length-1:0):(searchIndex+(direction||0)+length)%length;
    searchStatus.textContent='نتائج البحث';searchCount.textContent=(searchIndex+1)+' / '+length;
    const start=searchMatches[searchIndex];revealXmlMatch(start,start+query.length);
  };
  searchButton.addEventListener('click',()=>navigateXmlSearch(0));
  searchPrev.addEventListener('click',()=>navigateXmlSearch(-1));
  searchNext.addEventListener('click',()=>navigateXmlSearch(1));
  searchInput.addEventListener('input',resetXmlSearch);
  searchInput.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();navigateXmlSearch(event.shiftKey?-1:searchIndex<0?0:1);}});
  xmlArea.addEventListener('input',resetXmlSearch);
  xmlArea.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='f'){event.preventDefault();searchInput.focus();searchInput.select();}else if(event.key==='F3'&&searchInput.value){event.preventDefault();navigateXmlSearch(event.shiftKey?-1:1);}});
  const fontDown=el('button',{type:'button',class:'btn','aria-label':'تصغير خط الكود',title:'تصغير خط الكود',rawText:'A−'});
  const fontUp=el('button',{type:'button',class:'btn','aria-label':'تكبير خط الكود',title:'تكبير خط الكود',rawText:'A+'});
  const wrapIcon=svgEl('svg',{viewBox:'0 0 24 24',class:'ic','aria-hidden':'true'},[svgEl('path',{d:'M4 6h16M4 12h10a3 3 0 0 1 0 6h-3m3-3-3 3 3 3M4 18h3'})]);
  const highlightControl=el('button',{type:'button',class:'btn editor-highlight','aria-pressed':String(highlightingEnabled),'aria-label':'تلوين الكود',title:'تلوين الكود'},[icon('code',16),el('span',{text:'تلوين'})]);
  highlightControl.addEventListener('click',()=>{highlightingEnabled=!highlightingEnabled;highlightControl.setAttribute('aria-pressed',String(highlightingEnabled));try{localStorage.setItem('studio.xml.highlight',String(highlightingEnabled));}catch{}updateHighlight();});
  const wrapControl=el('button',{type:'button',class:'btn editor-wrap','aria-pressed':'false','aria-label':'التفاف الأسطر',title:'التفاف الأسطر'},[wrapIcon,el('span',{text:'التفاف الأسطر'})]);
  const applyEditorView=(anchor=null)=>{
    pendingAnchor=anchor;
    editorFrame.style.setProperty('--editor-font-size',fontSize+'px');editorFrame.dataset.wrap=String(wordWrap);
    xmlArea.wrap=wordWrap?'soft':'off';fontOutput.textContent=fontSize+'px';wrapControl.setAttribute('aria-pressed',String(wordWrap));
    fontDown.disabled=fontSize<=10;fontUp.disabled=fontSize>=24;
    try{localStorage.setItem('studio.xml.font',String(fontSize));localStorage.setItem('studio.xml.wrap',String(wordWrap));}catch{}
    syncLineNumbers();syncHighlightLayout();
  };
  fontDown.addEventListener('click',()=>{const anchor=captureEditorAnchor();fontSize=Math.max(10,fontSize-1);applyEditorView(anchor);});
  fontUp.addEventListener('click',()=>{const anchor=captureEditorAnchor();fontSize=Math.min(24,fontSize+1);applyEditorView(anchor);});
  wrapControl.addEventListener('click',()=>{const anchor=captureEditorAnchor();wordWrap=!wordWrap;applyEditorView(anchor);});
  xmlArea.addEventListener('input', syncLineNumbers);
  xmlArea.addEventListener('scroll', () => { lineGutter.scrollTop = xmlArea.scrollTop; });
  for(const event of ['click','keyup','select'])xmlArea.addEventListener(event,syncPosition);
  // Coalesce measurement/writes after ResizeObserver delivery. A hidden
  // textarea has no useful geometry and must never trigger a forced layout.
  let editorResizeFrame=0,lastWrapWidth=0;
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>{
    if(editorResizeFrame)return;
    editorResizeFrame=requestAnimationFrame(()=>{
      editorResizeFrame=0;
      if(!xmlArea.clientWidth||!xmlArea.clientHeight){clearTimeout(measureTimer);cancelWrapJob();lastWrapWidth=0;return;}
      syncHighlightLayout();
      if(highlightedValue!==xmlArea.value)updateHighlight();
      const width=xmlArea.clientWidth;
      if(wordWrap&&(width!==lastWrapWidth||!lineOffsets&&!wrapJob))scheduleWrapped();
      lastWrapWidth=width;
    });
  }).observe(xmlArea);
  applyEditorView();
  const xmlDirty=()=>xmlArea.value!==xmlBaseline;
  const confirmXmlDiscard=()=>!xmlSaving&&(!xmlDirty()||confirm(t('لديك تعديلات غير محفوظة. هل تريد تجاهلها؟')));
  const loadXml = async ({explicit=false,force=false}={}) => {
    if(xmlSaving||(!force&&xmlDirty()&&!explicit))return;
    if(explicit&&!confirmXmlDiscard())return;
    const serial=++xmlLoadSerial, snapshot=xmlArea.value;
    try {
      const query='template?report=0'+(!explicit&&!force&&editorRevision?'&revision='+encodeURIComponent(editorRevision):'');
      const tmpl = await api(query);
      // An input or save while the read was in flight wins over the stale response.
      if(serial!==xmlLoadSerial||xmlSaving||xmlArea.value!==snapshot)return;
      if(typeof tmpl.revision!=='string')throw new Error(t('تعذر تحميل إصدار القالب.'));
      if(tmpl.unchanged===true&&tmpl.revision===editorRevision)return;
      if(typeof tmpl.xml!=='string')throw new Error(t('تعذر تحميل إصدار القالب.'));
      if(tmpl.xml===xmlArea.value){xmlBaseline=tmpl.xml;editorRevision=tmpl.revision;if(explicit||force){resetXmlSearch();xmlErrorBadge.style.display='none';}return;}
      xmlArea.value=xmlBaseline=tmpl.xml;editorRevision=tmpl.revision;
      syncLineNumbers();resetXmlSearch();updateHighlight();xmlErrorBadge.style.display='none';
      say('تم تحميل القالب المحلي النشط.','ok',{toast:false});
    } catch (e) {if(serial===xmlLoadSerial)say(e.message, 'error');}
  };
  const jumpInput = el('input', { type: 'number', min: 1, placeholder: 'رقم السطر', 'aria-label':'رقم السطر', dir: 'ltr' });
  registerCard(card('محرّر كود XML المباشر', [
    el('div', { class: 'btn-flow' }, [
      el('button', { type: 'button', class: 'btn', text: 'تحميل XML', on: { click: () => loadXml({explicit:true}) } }),
      el('button', { type: 'button', class: 'btn primary', text: 'حفظ XML', on: { click: async event => {
        if(xmlSaving)return;if(typeof editorRevision!=='string'){say('تعذر تحميل إصدار القالب.','error');return;}
        xmlSaving=true;xmlLoadSerial++;const button=event.currentTarget;button.disabled=true;xmlArea.readOnly=true;const xml=xmlArea.value;
        try {
          const r = await api('template/raw', 'PUT', { xml, revision: editorRevision });
          editorRevision = r.revision;xmlBaseline=xml;
          xmlErrorBadge.style.display = 'none';
          say('تم حفظ القالب وتحديث المعاينة.');
          runValidate();
          loadLayoutChoices();
        } catch (e) {
          const errLine = extractErrorLine(e);
          if (errLine) {
            goToEditorLine(errLine);
            xmlErrorBadge.textContent = `الانتقال إلى السطر ${errLine}`;
            xmlErrorBadge.style.display = '';
          }
          say(e.message, 'error');
        }finally{xmlSaving=false;button.disabled=false;xmlArea.readOnly=false;}
      } } })
    ]),
    el('div', { class: 'tools-row tools-xml-jump' }, [
      jumpInput,
      el('button', { type: 'button', class: 'btn', text: 'انتقل للسطر', on: { click: () => {
        const n = Number(jumpInput.value);
        if (n > 0) goToEditorLine(n);
      } } })
    ]),
    el('div',{class:'tools-xml-search'},[el('div',{class:'tools-xml-search-row'},[searchInput,searchButton]),searchResults]),
    el('div',{class:'tools-editor-toolbar'},[el('div',{class:'tools-editor-zoom'},[fontDown,fontOutput,fontUp]),wrapControl,highlightControl,positionOutput,highlightStatus]),
    editorFrame
  ], { id: 'bls-xml-editor-card', group: 'code', badge: xmlErrorBadge, icon: 'code', subtitle: 'تحرير مباشر مع ترقيم الأسطر والانتقال التلقائي للخطأ' }));

  // 4. History & Diff
  const histList = el('div', { class: 'tools-list' });
  const diffPre = el('pre', { class: 'tools-pre', dir: 'ltr', style: 'display:none' });
  const loadHistory = async () => {
    try {
      const { snapshots } = await api('history');
      statBackups.set(String(snapshots.length));
      histList.textContent = '';
      if (!snapshots.length) { histList.appendChild(el('p', { class: 'tools-note', text: 'لا توجد نسخ احتياطية بعد.' })); return; }
      for (const s of snapshots.slice(0, 10)) {
        histList.appendChild(el('div', { class: 'tools-item' }, [
          el('span', { class: 'tools-item-label', rawText: `${s.iso.slice(0, 19).replace('T', ' ')} · ${s.reason} (${s.hash})` }),
          el('div', { class: 'tools-item-actions' }, [
            el('button', { type: 'button', class: 'btn', text: 'مقارنة Diff', on: { click: async () => {
              try {
                const d = await api('template/diff?id=' + encodeURIComponent(s.id));
                diffPre.style.display = '';
                diffPre.textContent = d.identical ? t('لا توجد فروقات.') : `+${d.added} / -${d.removed}\n` + d.hunks.map(h => `${h.type === 'add' ? '+' : '-'} L${h.line}: ${h.text}`).join('\n');
              } catch (e) { say(e.message, 'error'); }
            } } }),
            el('button', { type: 'button', class: 'btn primary', text: 'استعادة', on: { click: async () => {
              if(!confirmXmlDiscard()||!confirm(t('هل تريد استعادة هذه النسخة من القالب؟')))return;try { await api('history/restore', 'POST', { id: s.id }); say(`${t('تمت استعادة النسخة')} ${s.id}`); loadXml({force:true}); loadLayoutChoices(); }
              catch (e) { say(e.message, 'error'); }
            } } })
          ])
        ]));
      }
    } catch (e) { say(e.message, 'error'); }
  };
  registerCard(card('سجل النسخ الاحتياطية والمقارنة (Diff)', [
    el('button', { type: 'button', class: 'btn block', text: 'تحديث السجل', on: { click: loadHistory } }),
    histList,
    diffPre
  ], { id: 'bls-history-card', group: 'code', icon: 'history', subtitle: 'استعراض النسخ السابقة ومقارنة التغييرات واستعادتها بنقرة' }));

  // 5. Layout Widget Add / Duplicate / Delete (paired fields + parallel 2-col buttons)
  const secSelect = el('select', { 'aria-label': 'section' });
  const typeSelect = el('select', {}, ['HTML', 'Text', 'LinkList', 'TextList', 'Image', 'Label', 'BlogArchive', 'PopularPosts', 'FeaturedPost', 'PageList', 'Profile', 'BlogSearch', 'Attribution'].map(wt => el('option', { value: wt, rawText: wt })));
  const titleInput = el('input', { type: 'text', placeholder: 'عنوان الإضافة' });
  const targetWidgetSelect = el('select', { 'aria-label': 'widget' });
  let choicesRevision,choicesReadSerial=0;
  const loadLayoutChoices = async () => {
    const serial=++choicesReadSerial;
    try {
      const lay = await api('layout'+(choicesRevision?'?choicesRevision='+encodeURIComponent(choicesRevision):''));
      if(serial!==choicesReadSerial)return;
      if(lay.unchanged===true&&lay.revision===choicesRevision)return;
      choicesRevision=lay.revision;const section=secSelect.value,widget=targetWidgetSelect.value;
      secSelect.textContent = '';
      targetWidgetSelect.textContent = '';
      for (const s of lay.sections || []) {
        secSelect.appendChild(el('option', { value: s.id, rawText: s.id }));
        for (const w of s.widgets || []) {
          targetWidgetSelect.appendChild(el('option', { value: w.id, rawText: `${w.id} (${w.type}${w.title ? ' — ' + w.title : ''})` }));
        }
      }
      if (!secSelect.options.length) secSelect.appendChild(el('option', { value: '', text: 'لا توجد أقسام' }));
      if (!targetWidgetSelect.options.length) targetWidgetSelect.appendChild(el('option', { value: '', text: 'لا توجد إضافات' }));
      if([...secSelect.options].some(o=>o.value===section))secSelect.value=section;
      if([...targetWidgetSelect.options].some(o=>o.value===widget))targetWidgetSelect.value=widget;
    } catch (e) {if(serial===choicesReadSerial)say(e.message, 'error');}
  };
  registerCard(card('إضافة / نسخ / حذف الإضافات في التخطيط', [
    el('div', { class: 'tools-fields' }, [secSelect, typeSelect, el('div', { class: 'tools-span-all' }, [titleInput])]),
    el('div', { class: 'btn-flow' }, [
      el('button', { type: 'button', class: 'btn primary', text: 'إضافة', on: { click: async () => {
        try {
          const r = await api('layout/widget/add', 'POST', { sectionId: secSelect.value, type: typeSelect.value, title: titleInput.value.trim(),revision:choicesRevision });
          titleInput.value = '';
          say(`${t('تمت إضافة الإضافة:')} ${r.id}`);
          loadLayoutChoices(); loadXml();
        } catch (e) { say(e.message, 'error'); }
      } } }),
      el('button', { type: 'button', class: 'btn', text: 'تحديث القوائم', on: { click: loadLayoutChoices } })
    ]),
    targetWidgetSelect,
    el('div', { class: 'btn-flow' }, [
      el('button', { type: 'button', class: 'btn', text: 'نسخ', on: { click: async () => {
        try {
          const r = await api('layout/widget/duplicate', 'POST', { id: targetWidgetSelect.value,revision:choicesRevision });
          say(`${t('تم النسخ إلى:')} ${r.id}`);
          loadLayoutChoices(); loadXml();
        } catch (e) { say(e.message, 'error'); }
      } } }),
      el('button', { type: 'button', class: 'btn danger', text: 'حذف', on: { click: async () => {
        if(!confirm(t('هل تريد حذف هذه الإضافة من القالب؟')+'\n'+targetWidgetSelect.value))return;try {
          const r = await api('layout/widget/delete', 'POST', { id: targetWidgetSelect.value,revision:choicesRevision });
          say(`${t('تم حذف:')} ${r.deletedId}`);
          loadLayoutChoices(); loadXml();
        } catch (e) { say(e.message, 'error'); }
      } } })
    ])
  ], { id: 'bls-widget-crud-card', group: 'content', icon: 'layout', subtitle: 'إدراج إضافات Blogger جديدة أو نسخ وحذف الحالية' }));

  // 6. Static Pages Manager (paired fields + parallel buttons)
  const pageList = el('div', { class: 'tools-list' });
  const pTitle = el('input', { type: 'text', placeholder: 'عنوان الصفحة' });
  const pUrl = el('input', { type: 'text', placeholder: '/p/contact.html', dir: 'ltr' });
  const pBody = el('textarea', { rows: 3, placeholder: 'محتوى الصفحة (HTML بسيط)' });
  let editingPageId = null,pageBusy=false,pageLoadSerial=0,pageBaseline='';
  const pageSnapshot=()=>JSON.stringify([pTitle.value,pUrl.value,pBody.value]);
  const pageDirty=()=>pageSnapshot()!==pageBaseline;
  pageBaseline=pageSnapshot();
  const permitPageDiscard=()=>!pageDirty()||confirm(t('لديك تعديلات غير محفوظة. هل تريد تجاهلها؟'));
  const pageLock=busy=>{pageBusy=busy;for(const node of [pTitle,pUrl,pBody,pSaveBtn,pCancelBtn,...pageList.querySelectorAll('button')])node.disabled=busy;};
  const pSaveBtn = el('button', { type: 'button', class: 'btn primary', text: 'إضافة صفحة' });
  const pCancelBtn = el('button', { type: 'button', class: 'btn', text: 'إلغاء', title: 'إلغاء التعديل', style: 'display:none', on: { click: () => {
    if(pageBusy||!permitPageDiscard())return;editingPageId = null; pTitle.value = pUrl.value = pBody.value = '';pageBaseline=pageSnapshot();
    pSaveBtn.textContent = 'إضافة صفحة'; pCancelBtn.style.display = 'none';
  } } });
  pSaveBtn.addEventListener('click', async () => {
    if(pageBusy)return;pageLock(true);
    try {
      if (editingPageId) {
        await api('pages/' + encodeURIComponent(editingPageId), 'PUT', { title: pTitle.value, url: pUrl.value, body: pBody.value });
        say('تم تحديث الصفحة.');
      } else {
        await api('pages', 'POST', { title: pTitle.value, url: pUrl.value, body: pBody.value });
        say('تمت إضافة الصفحة.');
      }
      editingPageId = null; pTitle.value = pUrl.value = pBody.value = '';pageBaseline=pageSnapshot();
      pSaveBtn.textContent = 'إضافة صفحة'; pCancelBtn.style.display = 'none';
      await loadPages();
    } catch (e) { say(e.message, 'error'); }finally{pageLock(false);}
  });
  const loadPages = async () => {
    const serial=++pageLoadSerial;try {
      const { pages } = await api('pages');if(serial!==pageLoadSerial)return;
      pageList.textContent = '';
      for (const p of pages) {
        pageList.appendChild(el('div', { class: 'tools-item' }, [
          el('span', { class: 'tools-item-label', rawText: `${p.title} (${p.url})` }),
          el('div', { class: 'tools-item-actions' }, [
            el('button', { type: 'button', class: 'btn', text: 'تعديل', on: { click: () => {
              if(pageBusy||!permitPageDiscard())return;editingPageId = p.id; pTitle.value = p.title || ''; pUrl.value = p.url || ''; pBody.value = p.body || '';pageBaseline=pageSnapshot();
              pSaveBtn.textContent = 'حفظ'; pCancelBtn.style.display = '';
            } } }),
            el('button', { type: 'button', class: 'btn danger', text: 'حذف', on: { click: async () => {if(pageBusy||!confirm(t('هل تريد حذف هذه الصفحة المحلية؟')+'\n'+p.title))return;pageLock(true);try{await api('pages/'+encodeURIComponent(p.id),'DELETE');if(editingPageId===p.id){editingPageId=null;pTitle.value=pUrl.value=pBody.value='';pageBaseline=pageSnapshot();pSaveBtn.textContent='إضافة صفحة';pCancelBtn.style.display='none';}await loadPages();say('تم حذف الصفحة.');}catch(e){say(e.message,'error');}finally{pageLock(false);} } } })
          ])
        ]));
      }
      if(pageBusy)pageLock(true);
    } catch (e) { say(e.message, 'error'); }
  };
  registerCard(card('إدارة الصفحات الثابتة (/p/...)', [
    el('div', { class: 'tools-fields' }, [pTitle, pUrl]),
    pBody,
    el('div', { class: 'btn-flow' }, [pSaveBtn, pCancelBtn, el('button', { type: 'button', class: 'btn', text: 'تحديث', on: { click: loadPages } })]),
    pageList
  ], { id: 'bls-pages-card', group: 'content', icon: 'file', subtitle: 'إنشاء وتحرير وحذف الصفحات الثابتة المحلية' }));

  // 7. Comments Manager (2x2 paired fields + proportional button row)
  const comList = el('div', { class: 'tools-list' });
  const cPost = el('input', { type: 'text', placeholder: 'معرّف المقال postId', dir: 'ltr' });
  const cAuthor = el('input', { type: 'text', placeholder: 'اسم المعلّق' });
  const cReply = el('input', { type: 'text', placeholder: 'رد على commentId (اختياري)', dir: 'ltr' });
  const cBody = el('input', { type: 'text', placeholder: 'نص التعليق' });
  let editingCommentId=null,commentBusy=false,commentLoadSerial=0,commentBaseline='';
  const commentSnapshot=()=>JSON.stringify([cPost.value,cReply.value,cAuthor.value,cBody.value]);
  const commentDirty=()=>commentSnapshot()!==commentBaseline;
  commentBaseline=commentSnapshot();
  const permitCommentDiscard=()=>!commentDirty()||confirm(t('لديك تعديلات غير محفوظة. هل تريد تجاهلها؟'));
  const commentLock=busy=>{commentBusy=busy;cPost.disabled=busy||!!editingCommentId;cReply.disabled=busy||!!editingCommentId;for(const node of [cAuthor,cBody,cSaveBtn,cCancelBtn,...comList.querySelectorAll('button')])node.disabled=busy;};
  const cSaveBtn = el('button', { type: 'button', class: 'btn primary', text: 'إضافة تعليق' });
  const cCancelBtn = el('button', { type: 'button', class: 'btn', text: 'إلغاء', title: 'إلغاء التعديل', style: 'display:none', on: { click: () => {
    if(commentBusy||!permitCommentDiscard())return;editingCommentId = null; cPost.disabled = false; cReply.disabled = false;
    cAuthor.value = cBody.value = cReply.value = '';commentBaseline=commentSnapshot();
    cSaveBtn.textContent = 'إضافة تعليق'; cCancelBtn.style.display = 'none';
  } } });
  cSaveBtn.addEventListener('click', async () => {
    if(commentBusy)return;commentLock(true);
    try {
      if (editingCommentId) {
        await api('comments/' + encodeURIComponent(editingCommentId), 'PUT', { author: cAuthor.value || 'قارئ', body: cBody.value });
        say('تم تحديث التعليق.');
      } else {
        await api('comments', 'POST', { postId: cPost.value, author: cAuthor.value || 'قارئ', body: cBody.value, inReplyTo: cReply.value || undefined });
        say('تمت إضافة التعليق.');
      }
      editingCommentId = null; cPost.disabled = false; cReply.disabled = false;
      cBody.value = cReply.value = '';commentBaseline=commentSnapshot();
      cSaveBtn.textContent = 'إضافة تعليق'; cCancelBtn.style.display = 'none';
      await loadComments();
    } catch (e) { say(e.message, 'error'); }finally{commentLock(false);}
  });
  const loadComments = async () => {
    const serial=++commentLoadSerial;try {
      const { comments } = await api('comments');if(serial!==commentLoadSerial)return;
      comList.textContent = '';
      for (const c of comments.slice(-30)) {
        const authorName = typeof c.author === 'string' ? c.author : c.author?.name || '';
        const cleanBody = String(c.body || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        comList.appendChild(el('div', { class: 'tools-item' }, [
          el('span', { class: 'tools-item-label', rawText: `${c.inReplyTo ? '↳ ' : ''}[${c.postId}] ${authorName}: ${cleanBody}` }),
          el('div', { class: 'tools-item-actions' }, [
            el('button', { type: 'button', class: 'btn', text: 'تعديل', on: { click: () => {
              if(commentBusy||!permitCommentDiscard())return;editingCommentId = c.id; cPost.value = c.postId || ''; cPost.disabled = true;
              cReply.value = c.inReplyTo || ''; cReply.disabled = true;
              cAuthor.value = authorName; cBody.value = c.body || '';commentBaseline=commentSnapshot();
              cSaveBtn.textContent = 'حفظ'; cCancelBtn.style.display = '';
            } } }),
            el('button', { type: 'button', class: 'btn danger', text: 'حذف', on: { click: async () => {if(commentBusy||!confirm(t('هل تريد حذف هذا التعليق المحلي؟')))return;commentLock(true);try{await api('comments/'+encodeURIComponent(c.id),'DELETE');if(editingCommentId===c.id){editingCommentId=null;cAuthor.value=cBody.value=cReply.value='';commentBaseline=commentSnapshot();cSaveBtn.textContent='إضافة تعليق';cCancelBtn.style.display='none';}await loadComments();say('تم حذف التعليق.');}catch(e){say(e.message,'error');}finally{commentLock(false);} } } })
          ])
        ]));
      }
      if(commentBusy)commentLock(true);
    } catch (e) { say(e.message, 'error'); }
  };
  registerCard(card('إدارة التعليقات والردود المتشعّبة', [
    el('div', { class: 'tools-fields' }, [cPost, cAuthor, cReply, cBody]),
    el('div', { class: 'btn-flow' }, [cSaveBtn, cCancelBtn, el('button', { type: 'button', class: 'btn', text: 'تحديث', on: { click: loadComments } })]),
    comList
  ], { id: 'bls-comments-card', group: 'content', icon: 'chat', subtitle: 'إدارة التعليقات التجريبية والردود المتداخلة لكل مقال' }));

  const canReplaceLocalForms=()=>!pageBusy&&!commentBusy&&(!(pageDirty()||commentDirty())||confirm(t('لديك تعديلات غير محفوظة. هل تريد تجاهلها؟')))&&canReplaceContent();
  const lockContentReplacement=busy=>{pageLock(busy);commentLock(busy);setContentReplacing(busy);};
  const clearLocalForms=()=>{
    editingPageId=null;pTitle.value=pUrl.value=pBody.value='';pageBaseline=pageSnapshot();pSaveBtn.textContent='إضافة صفحة';pCancelBtn.style.display='none';
    editingCommentId=null;cPost.value=cAuthor.value=cBody.value=cReply.value='';commentBaseline=commentSnapshot();cSaveBtn.textContent='إضافة تعليق';cCancelBtn.style.display='none';commentLock(commentBusy);
    contentReplaced();
  };
  // 8. Blogger Import (primary, zero keys) + Folded OAuth 2.0 PKCE
  const bBadge = el('span', { class: 'tools-badge', text: 'غير متصل بحساب Blogger' });
  const bClientId = el('input', { type: 'text', placeholder: 'معرّف OAuth مخصص (اختياري)', dir: 'ltr' });
  const bClientSecret = el('input', { type: 'password', placeholder: 'Client Secret (اختياري)', dir: 'ltr' });
  const bApiKey = el('input', { type: 'password', placeholder: 'API Key للقراءة (اختياري)', dir: 'ltr' });
  const bBlogsWrap=el('div',{class:'blogger-picker',id:'blogger-blog-picker',hidden:true});
  const bSelectedWrap=el('div',{class:'blogger-selected',id:'blogger-selected-blog',hidden:true});
  const bDetailWrap=el('div',{class:'tools-list blogger-remote-items'});
  const bRemoteFeedback=el('p',{class:'tools-note plugin-live-feedback',role:'status','aria-live':'polite',hidden:true});
  let selectedBlog=null,blogListGeneration=0,blogMetaList=[],blogStats=new Map(),blogStatNodes=new Map(),blogStatsQueue=[],blogStatsQueued=new Map(),blogStatsEpoch=new Map(),blogStatsWorkers=0,blogObserver=null;
  let remoteKind=null,remoteItems=[],remoteNextToken=null,remoteRequestSerial=0,remoteMutationBusy=false,blogReadToast=null;
  const remoteNotice=(message,tone='ok',progress=null)=>{showPluginFeedback(bRemoteFeedback,t(message),tone);const toast=say(message,tone,{toast:!progress?.active});progress?.update(t(message),{tone,duration:tone==='error'?8000:5000});return toast||progress;};
  const currentBlogName=()=>selectedBlog?.name||selectedBlog?.id||'';
  const protectedBlogMutation=async(blogId,button,operation,success,reload)=>{
    if(remoteMutationBusy||selectedBlog?.id!==String(blogId))return;
    const savingForm=button.dataset.remoteSave==='true'?button.closest('.blogger-edit-box')?.querySelector('.blogger-editor'):null;
    if(reload&&[...bDetailWrap.querySelectorAll('.blogger-editor[data-dirty=true]')].some(form=>form!==savingForm)&&!confirm(t('لديك تعديلات غير محفوظة. هل تريد تجاهلها؟')))return;
    blogReadToast?.close();blogReadToast=null;remoteMutationBusy=true;button.disabled=true;syncBlogControls();
    const progress=window.StudioToast?.show(t('جارٍ تنفيذ العملية على Blogger…'),{tone:'busy',duration:0});
    try{const result=await operation();labelRequests.delete(String(blogId));remoteNotice(success(result),'ok',progress);refreshSelectedBlogStats();if(reload)await reload();}
    catch(e){remoteNotice(e.message,'error',progress);}
    finally{remoteMutationBusy=false;button.disabled=false;syncBlogControls();}
  };
  const bSignInHint=el('p',{class:'tools-note',text:'اضغط دخول Google للمتابعة بحسابك، دون إعداد مفاتيح.'});
  let openBlogsAfterLogin=location.hash==='#tools/blogger';
  const redirectHint = `${location.origin}/__studio/api/blogger/callback`;
  const loadBloggerStatus = async () => {
    try {
      const s = await api('blogger/status');
      const parts = [];
      if (s.offline) {
        parts.push('وضع أوفلاين');
        bBadge.setAttribute('data-tone', 'warn');
        statBlogger.set('وضع أوفلاين', 'warn');
      } else if (s.connected) {
        parts.push('✅ متصل بحساب Blogger');
        bBadge.setAttribute('data-tone', 'ok');
        statBlogger.set('متصل', 'ok');
      } else {
        parts.push('غير متصل بحساب Blogger');
        bBadge.setAttribute('data-tone', '');
        statBlogger.set('غير متصل', '');
      }
      if (s.configured) parts.push('OAuth');
      bBadge.textContent = parts.join(' · ');
      const signIn=container.querySelector('#blogger-sign-in'),blogs=container.querySelector('#blogger-my-blogs'),logout=container.querySelector('#blogger-sign-out');
      signIn.hidden=Boolean(s.connected&&!s.offline);signIn.disabled=Boolean(s.offline);
      blogs.hidden=!s.connected||s.offline;logout.hidden=!s.connected;
      bSignInHint.textContent=s.offline?'شغّل Studio في الوضع المتصل لاستخدام Google.':s.connected?'اختر مدونة للعمل عليها بعد جلب مدوناتك.':'اضغط دخول Google للمتابعة بحسابك، دون إعداد مفاتيح.';
      if((!s.connected||s.offline)&&!bSelectedWrap.querySelector('.blogger-editor[data-dirty=true]'))clearBlogPicker();
      if(openBlogsAfterLogin&&s.connected&&!s.offline){openBlogsAfterLogin=false;await loadBloggerBlogs();}
      return s;
    } catch (e) {
      bBadge.textContent = diagnosticSource(e.message);
      bBadge.setAttribute('data-tone', 'error');
      statBlogger.set('خطأ', 'warn');
    }
  };
  const bImportFeedback=el('p',{class:'tools-note plugin-live-feedback',role:'status','aria-live':'polite','aria-atomic':'true',hidden:true,id:'blogger-import-feedback'});
  const bImportWarnings=el('ul',{class:'tools-checks',id:'blogger-import-warnings',role:'status','aria-live':'polite',hidden:true});
  let bloggerImportBusy=false;
  const runBloggerImport=async(button,endpoint,body,source)=>{
    if(bloggerImportBusy||remoteMutationBusy)return;
    if(!canReplaceLocalForms()||!confirm(t('سيُستبدل المحتوى المحلي فقط مع حفظ نسخة احتياطية. لن تتغير المدونة على Blogger.')+'\n'+source))return;
    blogReadToast?.close();blogReadToast=null;bloggerImportBusy=true;lockContentReplacement(true);button.disabled=true;const buttonLabel=endpoint==='import'?'استيراد الآن':'استيراد محتوى المدونة';button.textContent='جارٍ الاستيراد…';syncBlogControls();
    bImportWarnings.hidden=true;bImportWarnings.replaceChildren();showPluginFeedback(bImportFeedback,'جارٍ استيراد محتوى المدونة…','busy');
    const progress=window.StudioToast?.show(t('جارٍ استيراد محتوى المدونة…'),{tone:'busy',duration:0});
    try{
      const r=await api(endpoint,'POST',body);
      const msg=t('تم استيراد المحتوى محلياً:')+' '+r.posts+' '+t('المقالات')+' · '+r.pages+' '+t('الصفحات')+' · '+r.comments+' '+t('التعليقات')+' · '+t('القالب المحلي لم يتغير. استورد XML الأصلي فقط إذا كنت تريد استبداله.');
      const warnings=Array.isArray(r.warnings)?r.warnings:[],tone=warnings.length?'warn':'ok';
      const message=msg+(warnings.length?' · '+t('تحذيرات الاستيراد:')+' '+warnings.length:'');
      showPluginFeedback(bImportFeedback,message,tone);say(message,tone,{toast:!progress?.active});progress?.update(message,{tone,duration:6000});
      if(warnings.length){
        bImportWarnings.replaceChildren(...warnings.map(w=>el('li',{'data-tone':'warn'},[el('span',{text:diagnosticSource(typeof w==='string'?w:JSON.stringify(w))})])));
        bImportWarnings.hidden=false;
      }
      clearLocalForms();loadPages();loadComments();readProjectFiles({force:true});return r;
    }catch(e){const error=diagnosticSource(e.message);showPluginFeedback(bImportFeedback,error,'error');say(error,'error',{toast:!progress?.active});progress?.update(error,{tone:'error',duration:8000});return null;}
    finally{bloggerImportBusy=false;lockContentReplacement(false);button.disabled=false;button.textContent=buttonLabel;syncBlogControls();}
  };
  // The hosted editor only sends fields supported by Blogger's public API.
  // Search descriptions are prepared for manual copying, not falsely reported as synced.
  const labelRequests=new Map();
  const suggestedLabels=blogId=>{
    if(!labelRequests.has(blogId))labelRequests.set(blogId,api('blogger/blogs/'+encodeURIComponent(blogId)+'/labels').catch(e=>{labelRequests.delete(blogId);throw e;}));
    return labelRequests.get(blogId);
  };
  const loadingBlock=(label,count=3)=>{
    const box=el('div',{class:'blogger-loading',role:'status','aria-live':'polite'},[
      el('div',{class:'blogger-loading-title'},[el('span',{class:'blogger-spinner','aria-hidden':'true'}),el('strong',{text:label})]),
      el('div',{class:'blogger-skeletons','aria-hidden':'true'},Array.from({length:count},()=>el('div',{class:'blogger-skeleton'},[el('i'),el('i')]))),
    ]);return box;
  };
  const formField=(label,field,help)=>el('label',{class:'blogger-editor-field'},[
    el('span',{class:'blogger-editor-label',text:label}),field,help?el('small',{class:'tools-note',text:help}):null
  ]);
  const formatDateLocal=value=>{
    if(!value)return '';const d=new Date(value);
    if(!Number.isFinite(d.getTime()))return '';
    return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  };
  const copyText=async value=>{
    if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(value);return;}
    const tmp=el('textarea',{style:'position:fixed;opacity:0;inset-inline-start:-9999px'});tmp.value=value;document.body.append(tmp);tmp.select();
    try{if(!document.execCommand('copy'))throw new Error(t('تعذر نسخ النص.'));}finally{tmp.remove();}
  };
  // Original SVG paths: a single icon language for the editor toolbar and row actions.
  const editorIcons={
    bold:[['path',{d:'M6 4h6a4 4 0 0 1 0 8H6zM6 12h7a4 4 0 0 1 0 8H6z'}]],
    italic:[['path',{d:'M10 4h9M5 20h9M15 4 9 20'}]],
    heading:[['path',{d:'M3 5v14M11 5v14M3 12h8M15 10a3 3 0 0 1 6 1c0 2-2 3-4 5l-2 2h6'}]],
    paragraph:[['path',{d:'M17 4H10a5 5 0 0 0 0 10h2M12 4v16M17 4v16'}]],
    list:[['path',{d:'M9 6h12M9 12h12M9 18h12'}],['circle',{cx:4,cy:6,r:1}],['circle',{cx:4,cy:12,r:1}],['circle',{cx:4,cy:18,r:1}]],
    quote:[['path',{d:'M10 5c-4 2-6 5-6 9v3h6v-6H6M20 5c-4 2-6 5-6 9v3h6v-6h-4'}]],
    link:[['path',{d:'m10 14 4-4M9 16l-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0M15 8l2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0',transform:'translate(1 0) scale(.91 1)'}]],
    image:[['rect',{x:3,y:3,width:18,height:18,rx:2}],['circle',{cx:8,cy:8,r:1.5}],['path',{d:'m3 17 5-5 4 4 3-3 6 6'}]],
    edit:[['path',{d:'m4 20 4-1 12-12-3-3L5 16l-1 4zM14 7l3 3M12 20h8'}]],
    publish:[['path',{d:'M3 11 21 3l-8 18-3-8-7-2zM10 13 21 3'}]],
    draft:[['path',{d:'M13 3H5v18h14v-9M13 3l6 6h-6zM16 16h-6m0 0 2-2m-2 2 2 2'}]],
    trash:[['path',{d:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7'}]],
    calendar:[['rect',{x:3,y:5,width:18,height:16,rx:2}],['path',{d:'M8 3v4M16 3v4M3 10h18M8 14h3M14 14h2'}]],
    plus:[['path',{d:'M12 5v14M5 12h14'}]]
  };
  const editorIcon=(name,size=18)=>svgEl('svg',{viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor','stroke-width':1.65,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',class:'blogger-ui-icon'},(editorIcons[name]||editorIcons.edit).map(([tag,a])=>svgEl(tag,a)));
  const rowAction=(glyph,label,action,{danger=false}={})=>el('button',{type:'button',class:'btn blogger-row-action'+(danger?' danger':''),title:label,'aria-label':label,'data-remote-action':glyph,on:{click:action}},[editorIcon(glyph,16),el('span',{text:label})]);
  // Use two populated, explicitly labeled date/time inputs; never display Android's RTL
  // datetime-local placeholder, which some WebViews reverse character-by-character.
  const dateChooser=({initial='',schedule=false}={})=>{
    let active=Boolean(initial)||schedule;
    const start=initial||(schedule?formatDateLocal(new Date(Date.now()+3600000)):formatDateLocal(new Date()));
    const [day,clock]=start.split('T');
    const date=el('input',{type:'date',lang:'en-GB',dir:'ltr',value:day,'aria-label':'التاريخ',class:'blogger-date-input'});
    const time=el('input',{type:'time',lang:'en-GB',dir:'ltr',value:clock,'aria-label':'الوقت',class:'blogger-time-input'});
    const summary=el('span',{class:'blogger-date-preview',dir:'ltr',text:''});
    const fields=el('div',{class:'blogger-date-fields',hidden:!active},[formField('التاريخ',date),formField('الوقت',time)]);
    const toggle=el('button',{type:'button',class:'btn blogger-date-toggle',on:{click:()=>{
      active=!active;fields.hidden=!active;
      if(active&&(!date.value||!time.value)){const [d,c]=formatDateLocal(new Date()).split('T');date.value=d;time.value=c;}
      render();node.dispatchEvent(new Event('change',{bubbles:true}));
    }}});
    const node=el('div',{class:'blogger-date-control'},[
      el('div',{class:'blogger-date-header'},[editorIcon('calendar',18),summary,schedule?null:toggle]),fields
    ]);
    const value=()=>active&&date.value&&time.value?date.value+'T'+time.value:'';
    const render=()=>{
      summary.textContent=active?(value()?value().replace('T',' · '):'حدد التاريخ والوقت'):'تلقائي';
      summary.dir=active&&value()?'ltr':document.documentElement.dir||'rtl';
      toggle.textContent=active?'تلقائي':'تحديد التاريخ';toggle.setAttribute('aria-expanded',String(active));
    };
    for(const f of [date,time]){f.addEventListener('input',render);f.addEventListener('change',render);}
    render();
    return {node,get value(){return value();},get invalid(){return active&&!value();},reset(){active=false;fields.hidden=true;const [d,c]=formatDateLocal(new Date()).split('T');date.value=d;time.value=c;render();}};
  };
  const buildBloggerEditor=(blogId,kind,item=null)=>{
    const post=kind==='posts';
    const form=el('div',{class:'blogger-editor','data-dirty':'false'});
    const markDirty=()=>{form.dataset.dirty='true';};form.addEventListener('input',markDirty);form.addEventListener('change',markDirty);
    const title=el('input',{type:'text',maxlength:'200',placeholder:post?'عنوان المقال الجديد':'عنوان الصفحة الجديدة',value:item?.title||'',class:'blogger-editor-title','aria-label':post?'عنوان المقال':'عنوان الصفحة'});
    const body=el('textarea',{rows:9,dir:'auto',placeholder:'اكتب المحتوى بصيغة HTML…',class:'blogger-editor-body','aria-label':'محتوى HTML'});body.value=item?.content||'';
    const wrap=(start,end='',fallback='')=>{
      const i=body.selectionStart||0,j=body.selectionEnd||0,value=body.value.slice(i,j)||fallback;
      body.setRangeText(start+value+end,i,j,'end');body.focus();body.setSelectionRange(i+start.length,i+start.length+value.length);body.dispatchEvent(new Event('input',{bubbles:true}));
    };
    const tools=[
      ['bold','خط عريض',()=>wrap('<strong>','</strong>')],
      ['italic','خط مائل',()=>wrap('<em>','</em>')],
      ['heading','عنوان فرعي',()=>wrap('<h2>','</h2>')],
      ['paragraph','فقرة',()=>wrap('<p>','</p>')],
      ['list','قائمة نقطية',()=>wrap('<ul>\n  <li>','</li>\n</ul>')],
      ['quote','اقتباس',()=>wrap('<blockquote>','</blockquote>')],
      ['link','رابط',()=>{const u=prompt(t('أدخل رابطاً يبدأ بـ https:// أو http://'));if(u&&/^https?:\/\//i.test(u)){try{const url=new URL(u).href.replace(/&/g,'&amp;').replace(/"/g,'&quot;');wrap('<a href="'+url+'">','</a>',url);}catch{remoteNotice('الرابط غير صالح.','error');}}}],
      ['image','صورة برابط',()=>{const u=prompt(t('أدخل رابطاً يبدأ بـ https:// أو http://'));if(u&&/^https?:\/\//i.test(u)){try{const url=new URL(u).href.replace(/&/g,'&amp;').replace(/"/g,'&quot;');wrap('<img src="'+url+'" alt="','" />');}catch{remoteNotice('الرابط غير صالح.','error');}}}]
    ];
    const bodyCount=el('span',{class:'blogger-editor-counter',text:''});
    const updateBody=()=>{bodyCount.textContent=String(body.value.length)+' حرف';};
    body.addEventListener('input',updateBody);updateBody();
    form.append(formField(post?'عنوان المقال':'عنوان الصفحة',title),
      el('div',{class:'blogger-editor-field'},[
        el('div',{class:'blogger-editor-heading'},[el('span',{class:'blogger-editor-label',text:'محتوى HTML'}),bodyCount]),
        el('div',{class:'blogger-editor-code'},[
          el('div',{class:'blogger-editor-toolbar',dir:'ltr',role:'group','aria-label':'أدوات تنسيق HTML'},tools.map(([symbol,label,action])=>el('button',{type:'button',class:'blogger-editor-tool',title:label,'aria-label':label,'data-format':symbol,on:{click:action}},[editorIcon(symbol,19)]))),
          body
        ])
      ]));
    let labels=[],labelInput=null,redrawLabels=()=>{},addLabels=()=>{},fetchLabels=()=>{};
    let published=null,reader=null,locationEnabled=null,locationName=null,lat=null,lng=null,locationTouched=false;
    const description=el('textarea',{rows:3,maxlength:'150',dir:'auto',placeholder:'اكتب وصف البحث للنسخ يدوياً…','aria-label':'وصف البحث'});
    const descriptionCount=el('span',{class:'blogger-editor-counter',dir:'ltr',rawText:'0 / 150'});
    description.addEventListener('input',()=>{descriptionCount.textContent=description.value.length+' / 150';});
    if(post){
      labels=[...new Set((item?.labels||[]).map(String))];
      labelInput=el('input',{type:'text',placeholder:'أدخل تصنيفاً جديداً…',maxlength:'200','aria-label':'تصنيفات المقال'});
      const chips=el('div',{class:'blogger-editor-chips'});
      const suggestions=el('div',{class:'blogger-label-suggestions'});
      const labelStatus=el('small',{class:'tools-note',text:'تُجلب اقتراحات التصنيفات عند فتح المحرر.'});
      let allSuggestions=[],requested=false;
      const redrawSuggestions=()=>{
        const term=labelInput.value.trim().toLocaleLowerCase();
        const options=allSuggestions.filter(x=>!labels.includes(x)&&(!term||x.toLocaleLowerCase().includes(term))).slice(0,16);
        suggestions.replaceChildren(...options.map(x=>el('button',{class:'blogger-label-chip',type:'button',rawText:x,on:{click:()=>{if(labels.length>=20){remoteNotice('يمكن إضافة 20 تصنيفاً كحد أقصى.','warn');return;}labels.push(x);labelInput.value='';markDirty();redrawLabels();}}})));
      };
      redrawLabels=()=>{
        chips.replaceChildren(...labels.map(x=>el('button',{type:'button',class:'blogger-label-chip selected','aria-label':'إزالة التصنيف'+' '+x,rawText:x+' ×',on:{click:()=>{labels=labels.filter(y=>y!==x);markDirty();redrawLabels();}}})));
        redrawSuggestions();
      };
      addLabels=()=>{
        const adding=labelInput.value.split(/[,،]/).map(x=>x.trim()).filter(Boolean);
        const next=[...new Set([...labels,...adding])];
        if(next.length>20){remoteNotice('يمكن إضافة 20 تصنيفاً كحد أقصى.','warn');return false;}
        if(next.some(x=>x.length>200)){remoteNotice('التصنيف طويل جداً.','error');return false;}
        if(next.length!==labels.length)markDirty();labels=next;labelInput.value='';redrawLabels();return true;
      };
      labelInput.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===','){e.preventDefault();addLabels();}});
      labelInput.addEventListener('input',redrawSuggestions);
      fetchLabels=()=>{
        if(requested)return;requested=true;labelStatus.textContent='جارٍ جلب التصنيفات…';
        suggestedLabels(blogId).then(result=>{
          if(!form.isConnected||selectedBlog?.id!==String(blogId))return;
          allSuggestions=Array.isArray(result.labels)?result.labels.map(String):[];
          labelStatus.textContent=result.complete?'اختر من التصنيفات الحالية أو أضف تصنيفاً جديداً.':'اقتراحات جزئية؛ يمكنك إضافة أي تصنيف يدوياً.';
          redrawSuggestions();
        }).catch(()=>{if(form.isConnected){requested=false;labelStatus.textContent='تعذر جلب الاقتراحات؛ يمكنك كتابة التصنيفات يدوياً.';}});
      };
      redrawLabels();
      form.append(el('div',{class:'blogger-editor-field'},[
        el('div',{class:'blogger-editor-heading'},[el('span',{class:'blogger-editor-label',text:'التصنيفات'}),el('span',{class:'blogger-editor-counter',text:'اختياري'})]),
        el('div',{class:'blogger-label-row'},[labelInput,el('button',{type:'button',class:'btn',text:'إضافة',on:{click:addLabels}})]),chips,suggestions,labelStatus
      ]));
      published=dateChooser({initial:formatDateLocal(item?.published)});
      reader=el('select',{'aria-label':'تعليقات القراء'},[
        el('option',{value:'',text:'الإعداد الافتراضي / دون تغيير'}),
        el('option',{value:'ALLOW',text:'السماح بالتعليقات'}),
        el('option',{value:'DONT_ALLOW_SHOW_EXISTING',text:'منع التعليقات الجديدة وإظهار الحالية'}),
        el('option',{value:'DONT_ALLOW_HIDE_EXISTING',text:'منع التعليقات وإخفاء الحالية'})
      ]);reader.value=item?.readerComments||'';
      locationEnabled=el('input',{type:'checkbox'});locationEnabled.checked=Boolean(item?.location?.name||item?.location?.lat!=null);
      locationName=el('input',{type:'text',maxlength:'200',value:item?.location?.name||'',placeholder:'اسم الموقع'});
      lat=el('input',{type:'number',min:'-90',max:'90',step:'any',dir:'ltr',value:item?.location?.lat??'',placeholder:'Latitude'});
      lng=el('input',{type:'number',min:'-180',max:'180',step:'any',dir:'ltr',value:item?.location?.lng??'',placeholder:'Longitude'});
      const locationFields=el('div',{class:'blogger-editor-geo',hidden:!locationEnabled.checked},[
        formField('اسم الموقع',locationName),el('div',{class:'blogger-editor-columns'},[formField('خط العرض',lat),formField('خط الطول',lng)])
      ]);
      locationEnabled.addEventListener('change',()=>{locationTouched=true;locationFields.hidden=!locationEnabled.checked;});
      for(const field of [locationName,lat,lng])field.addEventListener('input',()=>{locationTouched=true;});
      form.append(el('details',{class:'blogger-editor-options'},[
        el('summary',{text:'إعدادات المقال'}),el('div',{class:'blogger-editor-settings'},[
          el('div',{class:'blogger-editor-field'},[el('span',{class:'blogger-editor-label',text:'تاريخ النشر'}),published.node,el('small',{class:'tools-note',text:'اتركه فارغاً للتاريخ التلقائي. للجدولة احفظ مسودة أولاً.'})]),
          formField('تعليقات القراء',reader),
          el('label',{class:'blogger-editor-switch'},[locationEnabled,el('span',{text:'إضافة موقع جغرافي'})]),locationFields
        ])
      ]));
    }
    form.append(el('details',{class:'blogger-editor-options'},[
      el('summary',{text:'وصف البحث والرابط الدائم'}),el('div',{class:'blogger-editor-settings'},[
        el('div',{class:'blogger-editor-heading'},[el('span',{class:'blogger-editor-label',text:'وصف البحث'}),descriptionCount]),description,
        el('button',{type:'button',class:'btn',text:'نسخ الوصف',on:{click:async()=>{if(!description.value.trim()){remoteNotice('أدخل وصف البحث أولاً.','warn');return;}try{await copyText(description.value);remoteNotice('تم نسخ وصف البحث.');}catch(e){remoteNotice(e.message,'error');}}}}),
        el('p',{class:'blogger-editor-caution',text:'وصف البحث والرابط المخصص غير متاحين عبر Blogger API. انسخ الوصف واضبطهما من لوحة Blogger؛ لن يُرسلا تلقائياً.'})
      ])
    ]));
    const payload=()=>{
      if(!title.value.trim()){remoteNotice(post?'أدخل عنوان المقال أولاً.':'أدخل عنوان الصفحة أولاً.','error');title.focus();return null;}
      if(title.value.length>200){remoteNotice('العنوان طويل جداً.','error');title.focus();return null;}
      const data={title:title.value.trim(),body:body.value};
      if(post){
        if(!addLabels())return null;data.labels=[...labels];
        if(published.invalid){remoteNotice('حدد التاريخ والوقت','error');return null;}
        if(published.value&&(!item||published.value!==formatDateLocal(item.published))){
          const date=new Date(published.value);
          if(!Number.isFinite(date.getTime())||date.getTime()>Date.now()){remoteNotice('للجدولة احفظ مسودة أولاً ثم اختر تاريخ النشر المستقبلي.','warn');return null;}
          data.published=date.toISOString();
        }
        if(reader.value&&reader.value!==item?.readerComments)data.readerComments=reader.value;
        if(locationTouched){
          if(!locationEnabled.checked)data.location=null;
          else{
            if(!locationName.value.trim()||lat.value===''||lng.value===''||!lat.checkValidity()||!lng.checkValidity()){
              remoteNotice('أدخل اسماً وإحداثيات صحيحة للموقع.','error');return null;
            }
            data.location={name:locationName.value.trim(),lat:Number(lat.value),lng:Number(lng.value)};
          }
        }
      }
      return data;
    };
    const reset=()=>{title.value=body.value='';updateBody();if(post){labels=[];labelInput.value='';redrawLabels();published.reset();reader.value='';locationEnabled.checked=false;locationEnabled.dispatchEvent(new Event('change'));locationTouched=false;locationName.value=lat.value=lng.value='';}form.dataset.dirty='false';};
    return {form,payload,reset,fetchLabels,title,body};
  };
  const openItemEditor=(box,blogId,kind,item,reload)=>{
    if(box.style.display!=='none'){box.style.display='none';return;}
    if(!box.childNodes.length){
      const editor=buildBloggerEditor(blogId,kind,item);
      const save=el('button',{type:'button',class:'btn primary','data-remote-save':'true',text:'حفظ التعديل',on:{click:async event=>{
        const data=editor.payload();if(!data)return;
        if(!confirm(t('هل تريد حفظ التغييرات مباشرة على Blogger؟')+'\n'+currentBlogName()+' — '+(item.title||item.id)))return;
        await protectedBlogMutation(blogId,event.currentTarget,()=>api(`blogger/blogs/${encodeURIComponent(blogId)}/${kind}/${encodeURIComponent(item.id)}`,'PUT',data),()=>{editor.form.dataset.dirty='false';return kind==='posts'?'تم تحديث المقال على Blogger.':'تم تحديث الصفحة على Blogger.';},reload);
      }}});
      box.classList.remove('tools-fields');box.classList.add('blogger-edit-box');box.append(editor.form,save);
      if(kind==='posts'&&String(item.status).toUpperCase()==='DRAFT'){
        const future=dateChooser({schedule:true});
        box.append(el('details',{class:'blogger-editor-options'},[el('summary',{text:'جدولة النشر'}),el('div',{class:'blogger-editor-settings'},[
          el('div',{class:'blogger-editor-field'},[el('span',{class:'blogger-editor-label',text:'موعد النشر المستقبلي'}),future.node]),
          el('button',{type:'button',class:'btn',text:'جدولة المسودة',on:{click:async event=>{
            if(editor.form.dataset.dirty==='true'){remoteNotice('احفظ تعديلات المسودة أولاً قبل الجدولة.','warn');return;}
            const date=new Date(future.value);if(!Number.isFinite(date.getTime())||date.getTime()<=Date.now()){remoteNotice('اختر موعداً مستقبلياً صالحاً.','error');return;}
            if(!confirm(t('هل تريد جدولة هذه المسودة المحفوظة على Blogger؟')+'\n'+currentBlogName()+' — '+(item.title||item.id)+'\n'+date.toLocaleString()))return;
            await protectedBlogMutation(blogId,event.currentTarget,()=>api(`blogger/blogs/${encodeURIComponent(blogId)}/posts/${encodeURIComponent(item.id)}/publish`,'POST',{publishDate:date.toISOString()}),()=> 'تمت جدولة المقال على Blogger.',reload);
          }}})
        ])]));
      }
      editor.fetchLabels();
    }
    for(const other of bDetailWrap.querySelectorAll('.blogger-edit-box'))if(other!==box)other.style.display='none';
    box.style.display='grid';box.scrollIntoView({block:'nearest',behavior:'smooth'});
  };
  const remoteIdentity=(item,kind)=>{
    const state=String(item.status||'').toUpperCase();
    const statuses={LIVE:'منشور',DRAFT:'مسودة',SCHEDULED:'مجدول'};
    const parts=[el('strong',{class:'blogger-remote-title',rawText:item.title||item.id})];
    const meta=el('div',{class:'blogger-remote-meta'});
    if(statuses[state])meta.append(el('span',{class:'tools-badge','data-tone':state==='LIVE'?'ok':state==='SCHEDULED'?'warn':'',text:statuses[state]}));
    const date=new Date(item.published||item.updated||'');
    if(Number.isFinite(date.getTime()))meta.append(el('small',{dir:'ltr',rawText:formatDateLocal(date).slice(0,10).replace(/-/g,'/')}));
    if(kind==='posts'&&Array.isArray(item.labels)&&item.labels.length){const names=item.labels.map(String);meta.append(el('div',{class:'blogger-remote-labels','data-no-i18n':'',title:names.join('، ')},names.slice(0,2).map(x=>el('span',{rawText:x})).concat(names.length>2?[el('span',{rawText:'+'+(names.length-2)})]:[])));}
    if(meta.childNodes.length)parts.push(meta);
    return el('div',{class:'blogger-remote-identity tools-item-label'},parts);
  };
  const renderRemoteItems = (blogId, kind, items, reload, append=false) => {
    if(selectedBlog?.id!==String(blogId)||remoteKind!==kind)return;
    if(!append)bDetailWrap.textContent = '';
    if (!items.length&&!append) {
      bDetailWrap.appendChild(el('p', { class: 'tools-note', text: kind === 'posts' ? 'لا توجد مقالات.' : kind === 'pages' ? 'لا توجد صفحات.' : 'لا توجد تعليقات.' }));
      return;
    }
    for (const item of items) {
      const row = el('div', { class: 'tools-subbox blogger-remote-row','data-kind':kind });
      const head = el('div', { class: 'tools-item', style: 'border:0;padding:0' });
      const actions = el('div', { class: 'tools-item-actions' });
      const editBox = el('div', { class: 'tools-fields', style: 'display:none' });
      if (kind === 'posts') {
        const isDraft = String(item.status || '').toUpperCase() === 'DRAFT';
        head.appendChild(remoteIdentity(item,kind));
        actions.appendChild(rowAction('edit','تعديل',()=>openItemEditor(editBox,blogId,kind,item,reload)));
        actions.appendChild(rowAction(isDraft?'publish':'draft',isDraft?'نشر المقال':'تحويل لمسودة',async event=>{
          if(!confirm(t(isDraft?'هل تريد نشر هذا المقال فعلياً على Blogger؟':'هل تريد تحويل المقال المنشور إلى مسودة على Blogger؟')+'\n'+currentBlogName()+' — '+(item.title||item.id)))return;
          await protectedBlogMutation(blogId,event.currentTarget,()=>api(`blogger/blogs/${encodeURIComponent(blogId)}/posts/${encodeURIComponent(item.id)}/${isDraft?'publish':'revert'}`,'POST',{}),()=>isDraft?'تم نشر المقال على Blogger.':'تم تحويل المقال إلى مسودة.',reload);
        }));
        actions.appendChild(rowAction('trash','حذف',async event=>{
          if(!confirm(t('هل تريد حذف هذا المحتوى نهائياً من Blogger؟')+'\n'+currentBlogName()+' — '+(item.title||item.id)))return;
          await protectedBlogMutation(blogId,event.currentTarget,()=>api(`blogger/blogs/${encodeURIComponent(blogId)}/posts/${encodeURIComponent(item.id)}`,'DELETE'),()=> 'تم حذف المقال من Blogger.',reload);
        },{danger:true}));
      } else if (kind === 'pages') {
        head.appendChild(remoteIdentity(item,kind));
        const isDraft=String(item.status||'').toUpperCase()==='DRAFT';
        actions.appendChild(rowAction('edit','تعديل',()=>openItemEditor(editBox,blogId,kind,item,reload)));
        if (isDraft||String(item.status).toUpperCase()==='LIVE')actions.appendChild(rowAction(isDraft?'publish':'draft',isDraft?'نشر الصفحة':'تحويل لمسودة',async e=>{
          if(!confirm(t(isDraft?'هل تريد نشر هذه الصفحة فعلياً على Blogger؟':'هل تريد تحويل الصفحة المنشورة إلى مسودة على Blogger؟')+'\n'+currentBlogName()+' — '+(item.title||item.id)))return;
          await protectedBlogMutation(blogId,e.currentTarget,()=>api(`blogger/blogs/${encodeURIComponent(blogId)}/pages/${encodeURIComponent(item.id)}/${isDraft?'publish':'revert'}`,'POST',{}),()=>isDraft?'تم نشر الصفحة على Blogger.':'تم تحويل الصفحة إلى مسودة.',reload);
        }));
        actions.appendChild(rowAction('trash','حذف',async event=>{
          if(!confirm(t('هل تريد حذف هذا المحتوى نهائياً من Blogger؟')+'\n'+currentBlogName()+' — '+(item.title||item.id)))return;
          await protectedBlogMutation(blogId,event.currentTarget,()=>api(`blogger/blogs/${encodeURIComponent(blogId)}/pages/${encodeURIComponent(item.id)}`,'DELETE'),()=> 'تم حذف الصفحة من Blogger.',reload);
        },{danger:true}));
      } else {
        const postId = item.post?.id || '';
        head.appendChild(el('span', { class: 'tools-item-label', rawText: `${item.author?.displayName || ''}: ${item.content || ''}` }));
        if (postId) {
          actions.appendChild(rowAction('trash','حذف',async event=>{
            if(!confirm(t('هل تريد حذف هذا المحتوى نهائياً من Blogger؟')+'\n'+currentBlogName()))return;
            await protectedBlogMutation(blogId,event.currentTarget,()=>api(`blogger/blogs/${encodeURIComponent(blogId)}/comments/${encodeURIComponent(item.id)}?postId=${encodeURIComponent(postId)}`,'DELETE'),()=> 'تم حذف التعليق من Blogger.',reload);
          },{danger:true}));
        }
      }
      head.appendChild(actions);
      row.appendChild(head);
      if (kind!=='comments') row.appendChild(editBox);
      bDetailWrap.appendChild(row);
    }
  };
  // Small account picker; network/API bodies are fetched only for the chosen blog.
  const safeBlogCount=v=>((typeof v==='number'||typeof v==='string'&&/^\d+$/.test(v))&&Number.isSafeInteger(Number(v))&&Number(v)>=0)?Number(v):null;
  const blogDomain=b=>{try{return new URL(b.url).hostname;}catch{return ''; }};
  const initialBlogStats=b=>({posts:safeBlogCount(b.posts?.totalItems),pages:safeBlogCount(b.pages?.totalItems),comments:null,commentsExact:false,loaded:false});
  const drawBlogStats=b=>{
    const grid=el('div',{class:'blogger-blog-stats'});
    const units=[['posts','المقالات'],['pages','الصفحات'],['comments','التعليقات']];
    const values=units.map(([key,label])=>{
      const value=el('strong',{rawText:'—','data-stat':key});
      grid.append(el('div',{class:'blogger-blog-stat'},[value,el('span',{text:label})]));return {key,value};
    });
    const update=()=>{
      const data=blogStats.get(b.id)||initialBlogStats(b);
      for(const {key,value} of values){
        const n=data[key];value.textContent=n===null||n===undefined?'—':String(n)+(key==='comments'&&!data.commentsExact?'+':'');
        value.title=t(n===null||n===undefined?'العدد غير متاح بعد':key==='comments'&&!data.commentsExact?'عدد جزئي؛ توجد تعليقات إضافية.':'العدد المبلّغ عنه من Blogger');
      }
      grid.setAttribute('aria-busy',String(!data.loaded));
      grid.classList.toggle('blogger-stats-pending',!data.loaded);
    };
    update.grid=grid;if(!blogStatNodes.has(b.id))blogStatNodes.set(b.id,new Set());blogStatNodes.get(b.id).add(update);update();return grid;
  };
  const setBlogStats=(id,stats)=>{
    blogStats.set(id,stats);
    const nodes=blogStatNodes.get(id);for(const update of nodes||[]){if(update.grid?.isConnected)update();else nodes.delete(update);}
  };
  const pumpBlogStats=()=>{
    while(blogStatsWorkers<2&&blogStatsQueue.length){
      const job=blogStatsQueue.shift();
      if(job.generation!==blogListGeneration||job.epoch!==(blogStatsEpoch.get(job.id)||0)){continue;}
      blogStatsWorkers++;
      api('blogger/blogs/'+encodeURIComponent(job.id)+'/stats').then(result=>{
        if(job.generation===blogListGeneration&&job.epoch===(blogStatsEpoch.get(job.id)||0))setBlogStats(job.id,{...result,loaded:true});
      }).catch(()=>{
        if(job.generation===blogListGeneration&&job.epoch===(blogStatsEpoch.get(job.id)||0))setBlogStats(job.id,{...blogStats.get(job.id),loaded:true});
      }).finally(()=>{
        if(blogStatsQueued.get(job.id)===job.key)blogStatsQueued.delete(job.id);
        blogStatsWorkers--;pumpBlogStats();
      });
    }
  };
  const queueBlogStats=(blog,priority=false)=>{
    if(!blog||blogStats.get(blog.id)?.loaded)return;
    const epoch=blogStatsEpoch.get(blog.id)||0,key=blogListGeneration+':'+epoch;
    if(blogStatsQueued.get(blog.id)===key)return;
    const job={id:blog.id,generation:blogListGeneration,epoch,key};blogStatsQueued.set(blog.id,key);
    priority?blogStatsQueue.unshift(job):blogStatsQueue.push(job);pumpBlogStats();
  };
  const refreshSelectedBlogStats=()=>{
    if(!selectedBlog)return;
    const data=blogStats.get(selectedBlog.id)||initialBlogStats(selectedBlog);
    blogStatsEpoch.set(selectedBlog.id,(blogStatsEpoch.get(selectedBlog.id)||0)+1);
    setBlogStats(selectedBlog.id,{...data,loaded:false});
    queueBlogStats(selectedBlog,true);
  };
  const syncBlogControls=()=>{
    const busy=bloggerImportBusy||remoteMutationBusy;
    for(const selector of ['#blogger-my-blogs','#blogger-sign-out','#blogger-back-to-list','#blogger-quick-import']){
      const b=container.querySelector(selector);if(b)b.disabled=busy;
    }
    for(const b of bSelectedWrap.querySelectorAll('button,input,textarea,select'))b.disabled=busy;
  };
  const clearRemote=()=>{
    remoteRequestSerial++;remoteKind=null;remoteItems=[];remoteNextToken=null;bDetailWrap.replaceChildren();bDetailWrap.setAttribute('aria-busy','false');bRemoteFeedback.hidden=true;
  };
  const canDiscard=(root=bSelectedWrap)=>!root.querySelector('.blogger-editor[data-dirty=true]')||confirm(t('لديك تعديلات غير محفوظة. هل تريد تجاهلها؟'));
  const returnToBlogList=()=>{
    if(bloggerImportBusy||remoteMutationBusy||!canDiscard())return;
    const former=selectedBlog?.id;selectedBlog=null;clearRemote();bSelectedWrap.hidden=true;bSelectedWrap.replaceChildren();bBlogsWrap.hidden=false;
    if(former){const card=bBlogsWrap.querySelector('[data-blog-id="'+former+'"]');card?.focus({preventScroll:true});card?.scrollIntoView({block:'nearest'});}
  };
  const clearBlogPicker=()=>{
    blogListGeneration++;labelRequests.clear();blogStatsQueue=[];blogStatsQueued.clear();blogStatsEpoch.clear();blogStats.clear();blogStatNodes.clear();blogMetaList=[];
    blogObserver?.disconnect();blogObserver=null;selectedBlog=null;clearRemote();
    bBlogsWrap.hidden=true;bBlogsWrap.setAttribute('aria-busy','false');bBlogsWrap.replaceChildren();bSelectedWrap.hidden=true;bSelectedWrap.replaceChildren();const fetchButton=container.querySelector('#blogger-my-blogs');if(fetchButton)fetchButton.disabled=false;
  };
  const showRemotePage=async(blog,kind,append=false)=>{
    if(selectedBlog?.id!==blog.id)return;
    if(!append&&!remoteMutationBusy&&!canDiscard(bDetailWrap))return;
    blogReadToast?.close();blogReadToast=null;
    if(!append){remoteKind=kind;remoteItems=[];remoteNextToken=null;}
    if(remoteKind!==kind)return;
    const token=append?remoteNextToken:null;if(append&&!token)return;
    const serial=++remoteRequestSerial;
    for(const btn of bSelectedWrap.querySelectorAll('[data-blog-tab]'))btn.setAttribute('aria-pressed',String(btn.dataset.blogTab===kind));
    bDetailWrap.setAttribute('aria-busy','true');
    if(!append)bDetailWrap.replaceChildren(loadingBlock('جارٍ جلب البيانات…'));
    else {for(const b of bDetailWrap.querySelectorAll('.blogger-more,.blogger-load-error,.blogger-loading'))b.remove();bDetailWrap.append(loadingBlock('جارٍ جلب المزيد…',1));}
    try{
      const path='blogger/blogs/'+encodeURIComponent(blog.id)+'/'+kind+(token?'?pageToken='+encodeURIComponent(token):'');
      const data=await api(path);
      if(serial!==remoteRequestSerial||selectedBlog?.id!==blog.id||remoteKind!==kind)return;
      const known=new Set(remoteItems.map(x=>String(x.id))),newItems=[];
      for(const item of data.items||[])if(!known.has(String(item.id))){remoteItems.push(item);newItems.push(item);known.add(String(item.id));}
      remoteNextToken=data.nextPageToken&&data.nextPageToken!==token?data.nextPageToken:null;
      if(!remoteMutationBusy)bRemoteFeedback.hidden=true;
      if(append)bDetailWrap.querySelector('.blogger-loading')?.remove();
      renderRemoteItems(blog.id,kind,append?newItems:remoteItems,()=>showRemotePage(blog,kind),append);
      if(remoteNextToken)bDetailWrap.append(el('button',{type:'button',class:'btn blogger-more',text:'عرض المزيد',on:{click:()=>showRemotePage(blog,kind,true)}}));
      if(!remoteMutationBusy)blogReadToast=say(t('تم جلب البيانات:')+' '+remoteItems.length);
    }catch(e){
      if(serial===remoteRequestSerial&&selectedBlog?.id===blog.id){if(append)bDetailWrap.querySelector('.blogger-loading')?.remove();else bDetailWrap.replaceChildren();bDetailWrap.append(el('p',{class:'tools-note blogger-load-error',text:diagnosticSource(e.message)}),el('button',{type:'button',class:'btn blogger-more',text:'إعادة المحاولة',on:{click:()=>showRemotePage(blog,kind,append)}}));blogReadToast=remoteNotice(e.message,'error');}
    }finally{if(serial===remoteRequestSerial)bDetailWrap.setAttribute('aria-busy','false');
    }
  };
  const openSelectedBlog=b=>{
    if(bloggerImportBusy||remoteMutationBusy)return;
    clearRemote();selectedBlog=b;bBlogsWrap.hidden=true;bSelectedWrap.hidden=false;bSelectedWrap.replaceChildren();
    const postEditor=buildBloggerEditor(b.id,'posts'),pageEditor=buildBloggerEditor(b.id,'pages');
    const imported=el('p',{class:'tools-note blogger-imported-label','aria-live':'polite',hidden:true});
    const back=el('button',{type:'button',class:'btn plugin-action',id:'blogger-back-to-list',text:'جميع المدونات',on:{click:returnToBlogList}});
    const create=(kind,draft,event)=>{
      const editor=kind==='posts'?postEditor:pageEditor, data=editor.payload();if(!data)return;
      const question=kind==='posts'?(draft?'هل تريد إنشاء مسودة المقال على Blogger؟':'هل تريد نشر هذا المقال فعلياً على Blogger؟'):(draft?'هل تريد إنشاء مسودة الصفحة على Blogger؟':'هل تريد نشر هذه الصفحة فعلياً على Blogger؟');
      if(!confirm(t(question)+'\n'+b.name+' — '+data.title))return;
      return protectedBlogMutation(b.id,event.currentTarget,()=>api('blogger/blogs/'+encodeURIComponent(b.id)+'/'+kind,'POST',{...data,isDraft:draft}),result=>{
        editor.reset();return t(kind==='posts'?(draft?'تم إنشاء مسودة على Blogger:':'تم نشر المقال على Blogger:'):(draft?'تم إنشاء مسودة الصفحة على Blogger:':'تم إنشاء الصفحة على Blogger:'))+' '+(result.post?.id||result.page?.id||'');
      },()=>remoteKind===kind?showRemotePage(b,kind):undefined);
    };
    const compose=(kind,editor)=>{
      const details=el('details',{class:'tools-details blogger-compose'},[
        el('summary',{},[el('span',{class:'blogger-compose-heading'},[editorIcon('plus',17),el('span',{text:kind==='posts'?'مقال جديد':'صفحة جديدة'})])]),editor.form,
        el('div',{class:'blogger-compose-actions'},[
          el('button',{type:'button',class:'btn','data-blog-control':'true',text:'حفظ مسودة',on:{click:e=>create(kind,true,e)}}),
          el('button',{type:'button',class:'btn primary','data-blog-control':'true',text:'نشر الآن',on:{click:e=>create(kind,false,e)}})
        ])
      ]);details.addEventListener('toggle',()=>{if(details.open){for(const other of bSelectedWrap.querySelectorAll('.blogger-compose[open]'))if(other!==details)other.open=false;editor.fetchLabels();details.scrollIntoView({block:'nearest',behavior:'smooth'});}});return details;
    };
    const importButton=el('button',{type:'button',class:'btn primary blogger-import-selected','data-blog-control':'true',text:'استيراد محتوى المدونة',on:{click:async event=>{
      const result=await runBloggerImport(event.currentTarget,'blogger/blogs/'+encodeURIComponent(b.id)+'/import',{},b.name||b.id);
      if(result&&selectedBlog?.id===b.id){imported.hidden=false;imported.textContent=t('تم استيراد محتوى المدونة إلى المشروع المحلي.')+' '+result.posts+' '+t('المقالات')+' · '+result.pages+' '+t('الصفحات')+' · '+result.comments+' '+t('التعليقات');}
    }}});
    bSelectedWrap.append(el('div',{class:'blogger-selected-head'},[
      el('div',{class:'blogger-blog-identity'},[
        el('div',{class:'tools-plugin-ico'},[icon('cloud',20)]),
        el('div',{class:'blogger-blog-name'},[el('strong',{rawText:b.name||b.id}),...(blogDomain(b)?[el('span',{rawText:blogDomain(b)})]:[])])
      ]),back
    ]),drawBlogStats(b),
      el('p',{class:'tools-note',text:'استيراد المحتوى لا يستورد القالب ولا يغيّر XML المحلي.'}),
      importButton,imported,
      el('details',{class:'tools-details blogger-theme-guide',id:'blogger-theme-guide'},[
        el('summary',{},[el('span',{class:'tools-details-title'},[icon('file',16),el('span',{text:'استيراد القالب الأصلي (XML)'})])]),
        el('div',{class:'blogger-theme-guide-body'},[
          el('div',{class:'blogger-theme-source'},[el('span',{text:'المدونة المختارة:'}),el('strong',{rawText:b.name||b.id})]),
          el('p',{class:'tools-note',text:'نزّل نسخة XML الأصلية من Blogger بحساب مسؤول المدونة في المتصفح. لا يتم تنزيل القالب عبر Blogger API.'}),
          el('div',{class:'blogger-theme-guide-steps'},[
            el('span',{text:'السمة'}),el('span',{text:'نسخ احتياطي'}),el('span',{text:'تنزيل XML'})
          ]),
          el('div',{class:'blogger-theme-guide-actions'},[
            el('a',{class:'btn blogger-theme-external',id:'blogger-open-theme',href:'https://www.blogger.com/blog/themes/'+encodeURIComponent(b.id),target:'_blank',rel:'noopener noreferrer',referrerpolicy:'no-referrer'},[icon('cloud',16),el('span',{text:'فتح السمة في Blogger'})]),
            el('button',{type:'button',class:'btn primary',id:'blogger-choose-theme','data-blog-control':'true',on:{click:()=>{if(!bloggerImportBusy&&!remoteMutationBusy)openThemeImport(b.name||b.id);}}},[icon('file',16),el('span',{text:'اختيار ملف XML'})])
          ]),
          el('p',{class:'tools-note',text:'يكفي استيراد القالب مرة واحدة لكل مشروع. يبقى محفوظاً محلياً حتى تبدّله؛ تكرار استيراد المحتوى لا يغيّره.'}),
          el('div',{class:'blogger-theme-fallback'},[
            el('p',{class:'tools-note',text:'افتح السمة الخاصة بهذه المدونة ثم اختر النسخ الاحتياطي والتنزيل. تأكد من تسجيل الدخول بحساب المسؤول.'}),
            el('a',{class:'blogger-theme-help',href:'https://support.google.com/blogger/answer/41387',target:'_blank',rel:'noopener noreferrer',referrerpolicy:'no-referrer',text:'شرح تنزيل النسخة الاحتياطية من Blogger'})
          ])
        ])
      ]),

      el('div',{class:'blogger-remote-tabs',role:'group','aria-label':'إدارة المدونة المختارة'},[
        ...[['posts','المقالات'],['pages','الصفحات'],['comments','التعليقات']].map(([kind,label])=>el('button',{type:'button',class:'btn','data-blog-tab':kind,'data-blog-control':'true','aria-pressed':'false',text:label,on:{click:()=>showRemotePage(b,kind)}}))
      ]),
      bRemoteFeedback,
      el('div',{class:'blogger-compose-grid'},[compose('posts',postEditor),compose('pages',pageEditor)]),bDetailWrap
    );
    queueBlogStats(b,true);syncBlogControls();
    bSelectedWrap.scrollIntoView({block:'nearest',behavior:'smooth'});
  };
  const loadBloggerBlogs=async()=>{
    if(bloggerImportBusy||remoteMutationBusy||!canDiscard())return;
    blogReadToast?.close();blogReadToast=null;clearBlogPicker();const generation=blogListGeneration;
    bBlogsWrap.hidden=false;bBlogsWrap.setAttribute('aria-busy','true');bBlogsWrap.append(loadingBlock('جارٍ جلب المدونات…'));
    const fetchButton=container.querySelector('#blogger-my-blogs');if(fetchButton)fetchButton.disabled=true;
    try{
      const {blogs}=await api('blogger/blogs');
      if(generation!==blogListGeneration)return;
      blogMetaList=(Array.isArray(blogs)?blogs:[]).filter(b=>/^\d{1,32}$/.test(String(b?.id))).map(b=>({...b,id:String(b.id)}));
      bBlogsWrap.replaceChildren();
      if(!blogMetaList.length){bBlogsWrap.append(el('p',{class:'tools-note',text:'لم يتم العثور على مدونات في هذا الحساب.'}));blogReadToast=say('لم يتم العثور على مدونات في هذا الحساب.','info');return;}
      const search=el('input',{type:'search',class:'blogger-blog-search',placeholder:'بحث عن مدونة…','aria-label':'بحث عن مدونة…'});
      const grid=el('div',{class:'blogger-blog-grid'}),matches=el('p',{class:'tools-note',hidden:true,text:'لم يتم العثور على مدونات مطابقة.'});
      bBlogsWrap.append(el('div',{class:'blogger-picker-head'},[el('strong',{text:'مدوناتي'}),el('span',{class:'tools-badge',rawText:String(blogMetaList.length)})]),search,grid,matches);
      if('IntersectionObserver' in window){
        blogObserver=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;const b=blogMetaList.find(item=>item.id===entry.target.dataset.blogId);if(b)queueBlogStats(b);blogObserver?.unobserve(entry.target);}}, {rootMargin:'200px'});
      }
      for(const b of blogMetaList){
        blogStats.set(b.id,initialBlogStats(b));
        const card=el('button',{type:'button',class:'blogger-blog-card','data-blog-id':b.id,'aria-label':b.name||b.id,on:{click:()=>openSelectedBlog(b)}},[
          el('div',{class:'blogger-blog-identity'},[
            el('div',{class:'tools-plugin-ico'},[icon('cloud',20)]),
            el('div',{class:'blogger-blog-name'},[el('strong',{rawText:b.name||b.id}),...(blogDomain(b)?[el('span',{rawText:blogDomain(b)})]:[])])
          ]),drawBlogStats(b)
        ]);
        grid.append(card);
        if(blogObserver)blogObserver.observe(card);else queueBlogStats(b);
      }
      search.addEventListener('input',()=>{
        const q=search.value.trim().toLocaleLowerCase();let count=0;
        for(const card of grid.querySelectorAll('[data-blog-id]')){
          const b=blogMetaList.find(item=>item.id===card.dataset.blogId);
          const visible=!q||((b.name||'')+' '+blogDomain(b)).toLocaleLowerCase().includes(q);
          card.hidden=!visible;if(visible){count++;if(!blogObserver)queueBlogStats(b);}
        }
        matches.hidden=count!==0;
      });
      blogReadToast=say(t('تم جلب المدونات:')+' '+blogMetaList.length);
    }catch(e){if(generation===blogListGeneration){bBlogsWrap.replaceChildren(el('p',{class:'tools-note',text:diagnosticSource(e.message)}),el('button',{type:'button',class:'btn',text:'إعادة المحاولة',on:{click:loadBloggerBlogs}}));say(e.message,'error');}}
    finally{if(generation===blogListGeneration){bBlogsWrap.setAttribute('aria-busy','false');if(fetchButton)fetchButton.disabled=false;}}
  };
  const importUrl = el('input', { type: 'url', placeholder: 'https://yourblog.blogspot.com', dir: 'ltr' });
  let copyTimer = 0;
  const setCopyContent = copied => {
    copyUriBtn.textContent = '';
    copyUriBtn.appendChild(icon(copied ? 'check' : 'copy', 15));
    copyUriBtn.appendChild(el('span', { text: copied ? 'تم النسخ' : 'نسخ' }));
    copyUriBtn.setAttribute('data-copied', copied ? 'true' : 'false');
    copyUriBtn.setAttribute('aria-label', t(copied ? 'تم النسخ' : 'نسخ'));
  };
  const copyUriBtn = el('button', {
    type: 'button', class: 'tools-copy-btn', title: 'نسخ',
    on: {
      click: async () => {
        try {
          if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(redirectHint);
          else {
            const tmp = el('textarea', { style: 'position:fixed;opacity:0;inset-inline-start:-9999px' });
            tmp.value = redirectHint;
            document.body.appendChild(tmp);
            tmp.select();
            document.execCommand('copy');
            tmp.remove();
          }
          setCopyContent(true);
          clearTimeout(copyTimer);
          copyTimer = setTimeout(() => setCopyContent(false), 1800);
        } catch (e) { say(e.message, 'error'); }
      }
    }
  });
  setCopyContent(false);

  registerCard(card('استيراد المدونة وحساب Blogger', [
    el('div', { class: 'tools-featured' }, [
      el('div', { class: 'tools-featured-head' }, [
        el('strong', { text: 'الطريقة السريعة (مُوصى بها): استيراد بالرابط فقط' }),
        el('span', { class: 'tools-badge', 'data-tone': 'warm', text: 'موصى بها' })
      ]),
      el('p', { class: 'tools-note', text: 'لا تحتاج تسجيل دخول ولا مفاتيح Google. أدخل رابط مدونتك العامة لاستيراد المقالات والصفحات والتعليقات والصور محلياً. لا يغيّر ذلك القالب المحلي.' }),
      el('div', { class: 'tools-row' }, [
        importUrl,
        el('button', { type: 'button', class: 'btn primary', id:'blogger-quick-import', text: 'استيراد الآن', title: 'استيراد المدونة الآن', on: { click: async event => {
          if(!importUrl.value.trim()){showPluginFeedback(bImportFeedback,t('أدخل رابط المدونة أولاً.'),'error');say('أدخل رابط المدونة أولاً.','error');return;}
          await runBloggerImport(event.currentTarget,'import',{url:importUrl.value.trim()},importUrl.value.trim());
        } } })
      ])
    ]),
    el('div', { class: 'tools-auth-bar' }, [
      el('button', { type: 'button', class: 'btn ink', id:'blogger-sign-in', text: 'دخول Google', title: 'تسجيل الدخول بحساب Google', on: { click: async () => {
        try { const { url } = await api('blogger/auth-url'); location.assign(url); }
        catch (e) { say(e.message, 'error'); }
      } } }),
      el('button', { type: 'button', class: 'btn', id:'blogger-my-blogs', hidden:true, text: 'جلب مدوناتي', on: { click: loadBloggerBlogs } }),
      el('button', { type: 'button', class: 'btn ghost-danger', id:'blogger-sign-out', hidden:true, text: 'تسجيل الخروج', on: { click: async () => {
        try { if(bloggerImportBusy||remoteMutationBusy||!canDiscard())return;await api('blogger/logout', 'POST', {});clearBlogPicker();bImportFeedback.hidden=true;bImportWarnings.hidden=true;loadBloggerStatus();say('تم تسجيل الخروج من Blogger.'); }
        catch (e) { say(e.message, 'error'); }
      } } })
    ]),
    bSignInHint,bImportFeedback,bImportWarnings,
    bBlogsWrap,
    bSelectedWrap,
    el('details', { class: 'tools-details' }, [
      el('summary', {}, [
        el('span', { class: 'tools-details-title' }, [
          icon('lock', 16),
          el('span', { text: 'إعداد متقدم: النشر وإدارة المسودات عبر Google OAuth (اختياري)' })
        ])
      ]),
      el('p', { class: 'tools-note', text: 'تسجيل الدخول جاهز افتراضياً ولا يحتاج أي مفاتيح. استخدم هذا القسم فقط لتخصيص بيانات OAuth الخاصة بك.' }),
      el('div', { class: 'tools-uri-box' }, [
        el('div', { class: 'tools-uri-head' }, [
          el('span', { text: 'رابط إعادة التوجيه' }),
          el('code', { rawText: 'Redirect URI', dir: 'ltr' })
        ]),
        el('div', { class: 'tools-uri-row' }, [
          el('code', { rawText: redirectHint, dir: 'ltr', title: redirectHint }),
          copyUriBtn
        ])
      ]),
      el('div', { class: 'tools-fields' }, [
        el('div', { class: 'tools-span-all' }, [bClientId]),
        bClientSecret,
        bApiKey,
        el('div', { class: 'tools-span-all tools-save-row' }, [
          el('button', { type: 'button', class: 'btn primary', text: 'حفظ الإعدادات', on: { click: async () => {
            try {
              const payload = {};
              if (bClientId.value.trim()) payload.clientId = bClientId.value.trim();
              if (bClientSecret.value.trim()) payload.clientSecret = bClientSecret.value.trim();
              if (bApiKey.value.trim()) payload.apiKey = bApiKey.value.trim();
              await api('blogger/config', 'POST', payload);
              bClientSecret.value = bApiKey.value = '';
              loadBloggerStatus();
              say('تم حفظ إعدادات Blogger OAuth محلياً.');
            } catch (e) { say(e.message, 'error'); }
          } } })
        ])
      ])
    ])
  ], { id: 'bls-blogger-account-card', group: 'blogger', badge: bBadge, icon: 'cloud', accent: 'warm', subtitle: 'استيراد سريع بدون مفاتيح أو ربط حساب Google للنشر المباشر' }));

  // 9. Workspaces (paired fields + proportional buttons)
  const wsList = el('div', { class: 'tools-list' });
  const wsId = el('input', { type: 'text', placeholder: 'معرّف المشروع (مثال: tech-rtl)', dir: 'ltr' });
  const wsName = el('input', { type: 'text', placeholder: 'اسم المشروع' });
  const loadWorkspaces = async () => {
    try {
      const { workspaces } = await api('workspaces');
      statWorkspaces.set(String(workspaces.length));
      wsList.textContent = '';
      for (const w of workspaces) {
        wsList.appendChild(el('div', { class: 'tools-item' }, [
          el('span', { class: 'tools-item-label', rawText: `${w.name} (${w.id})`, style: w.active ? 'font-weight:700' : '' }),
          el('div', { class: 'tools-item-actions' }, [
            w.active ? el('span', { class: 'tools-badge', 'data-tone': 'ok', text: 'نشط' }) : null,
            el('button', { type: 'button', class: 'btn', text: 'تبديل', on: { click: async () => {
              if(w.active||!confirmXmlDiscard()||!canReplaceLocalForms()||!canSwitchProject())return;lockContentReplacement(true);try { await api('workspaces/switch', 'POST', { id: w.id });clearLocalForms();translationWorkspaceChanged();projectSwitched();say(`${t('تم التبديل إلى:')} ${w.name}`); loadWorkspaces(); loadXml({force:true}); loadLayoutChoices(); loadPages(); loadComments(); }
              catch (e) { say(e.message, 'error'); }finally{lockContentReplacement(false);}
            } } }),
            el('button', { type: 'button', class: 'btn ghost-danger', text: 'حذف', title: 'حذف المشروع المحلي', on: { click: async event => {
              const button = event.currentTarget;
              const message = t('هل تريد حذف هذا المشروع المحلي نهائياً؟ لن تتغير مدونتك على Blogger.');
              const activeNotice = t('إذا كان المشروع نشطاً فستبقى نسخة العمل الحالية مفتوحة دون مزامنة مع المشروع المحذوف.');
              if (!confirm(message + '\n' + w.name + ' (' + w.id + ')\n' + activeNotice)) return;
              button.disabled = true;
              try {
                const result = await api('workspaces/' + encodeURIComponent(w.id), 'DELETE');
                if(result.activeDetached)translationWorkspaceChanged();
                await loadWorkspaces();
                say(result.activeDetached ? 'تم حذف المشروع المحلي. بقيت نسخة العمل الحالية مفتوحة.' : 'تم حذف المشروع.');
              } catch (e) { say(e.message, 'error'); }
              finally { button.disabled = false; }
            } } })
          ])
        ]));
      }
    } catch (e) { say(e.message, 'error'); }
  };
  registerCard(card('المشاريع المتعددة (Workspaces)', [
    el('div', { class: 'tools-fields' }, [wsId, wsName]),
    el('div', { class: 'btn-flow' }, [
      el('button', { type: 'button', class: 'btn primary', text: 'حفظ كمشروع', title: 'حفظ الحالة كمشروع', on: { click: async () => {
        try { await api('workspaces', 'POST', { id: wsId.value, name: wsName.value }); loadWorkspaces(); say('تم حفظ المشروع.'); }
        catch (e) { say(e.message, 'error'); }
      } } }),
      el('button', { type: 'button', class: 'btn', text: 'تحديث', on: { click: loadWorkspaces } })
    ]),
    wsList
  ], { id: 'bls-workspaces-card', group: 'projects', icon: 'layers', subtitle: 'حفظ تغييرات القالب والبيانات تلقائياً داخل كل مشروع منفصل' }));

  // 10. Local plugin manager. External UI always runs inside an opaque sandbox.
  const pluginList = el('div', { class: 'tools-plugins-grid' });
  const pluginSlot = el('div',{class:'plugin-slot',id:'plugin-runner-slot'});
  let pluginMode='local',lastPlugins=[];
  const pluginZip = el('input',{type:'file',accept:'.zip,application/zip,application/x-zip-compressed,application/x-zip,application/octet-stream',hidden:true,id:'plugin-zip-file'});
  const pluginFolder = el('input',{type:'file',webkitdirectory:true,multiple:true,hidden:true,id:'plugin-folder-files'});
  let currentPlugin=null, pluginBusy=false, pluginReadSerial=0, libraryRevision=null, pluginProbeBusy=false;
  const pluginFeedback=el('p',{class:'tools-note plugin-live-feedback',role:'status','aria-live':'polite','aria-atomic':'true',id:'plugin-import-feedback',hidden:true});
  const showPluginFeedback=(node,message,tone='ok')=>{
    node.hidden=false;node.dataset.tone=tone;node.textContent=message;
  };
  const setPluginBusy=busy=>{
    pluginBusy=busy;
    ++pluginReadSerial; // Invalidate reads started before a mutation.
    for(const section of [pluginList,libraryList]){
      section.setAttribute('aria-busy',String(busy));
      for(const button of section.querySelectorAll('button'))button.disabled=busy||button.dataset.unavailable==='true';
    }
    for(const button of [zipButton,folderButton,libraryZipButton,libraryFolderButton,installExampleButton,...pluginModeButtons])button.disabled=busy;
  };
  const refreshPluginState=async({duringMutation=false}={})=>{
    if(pluginBusy&&!duringMutation)return false;
    const serial=++pluginReadSerial;
    const state=await api('plugins/snapshot');
    if(serial!==pluginReadSerial||pluginBusy&&!duringMutation)return false;
    renderPlugins(state.plugins);
    if(state.libraryError){showPluginFeedback(libraryResult,t('تعذر تحديث الإضافات:')+' '+state.libraryError,'error');}else{renderLibrary(state);libraryRevision=state.revision;}
    if(pluginBusy){
      for(const section of [pluginList,libraryList])for(const button of section.querySelectorAll('button'))button.disabled=true;
    }
    return true;
  };
  const refreshPluginPanels=async()=>{
    if(pluginBusy)return;
    try{await refreshPluginState();}
    catch(e){showPluginFeedback(pluginFeedback,t('تعذر تحديث الإضافات:')+' '+e.message,'error');showPluginFeedback(libraryResult,t('تعذر تحديث الإضافات:')+' '+e.message,'error');}
  };
  // All install/archive operations share one lock and one post-mutation snapshot.
  const runPluginOperation=async(feedback,action,successMessage)=>{
    if(pluginBusy)return;
    const otherFeedback=feedback===pluginFeedback?libraryResult:pluginFeedback;
    otherFeedback.hidden=true;otherFeedback.textContent='';
    setPluginBusy(true);showPluginFeedback(feedback,t('جارٍ معالجة الإضافات…'),'busy');
    const progress=window.StudioToast?.show(t('جارٍ معالجة الإضافات…'),{tone:'busy',duration:0});
    let outcome,error;
    try{outcome=await action();}catch(e){error=e;}
    try{
      // Read back even after a partial failure: a ZIP may already be safely archived.
      for(let attempt=0;;attempt++){
        try{if(await refreshPluginState({duringMutation:true}))break;throw new Error('Snapshot superseded');}
        catch(e){if(attempt>=1)throw e;await new Promise(r=>setTimeout(r,150));}
      }
      if(error)throw error;
      const msg=successMessage(outcome);showPluginFeedback(feedback,msg,outcome?.failed?.length?'error':'ok');
      const tone=outcome?.failed?.length?'error':'ok';say(msg,tone,{toast:!progress?.active});progress?.update(msg,{tone,duration:tone==='error'?8000:5000});return outcome;
    }catch(e){
      const msg=error?error.message:t('تعذر تحديث الإضافات:')+' '+e.message;
      showPluginFeedback(feedback,msg,'error');say(msg,'error',{toast:!progress?.active});progress?.update(msg,{tone:'error',duration:8000});
    }finally{setPluginBusy(false);}
  };
  const choosePluginFile=input=>{if(pluginBusy)return;input.value='';input.click();};
  const closePlugin = ({repaint=false,focus=false}={}) => {const id=currentPlugin?.id;currentPlugin?.cleanup?.();pluginSlot.replaceChildren();currentPlugin=null;if(repaint)paintPluginCards();if(focus&&id)requestAnimationFrame(()=>{const card=pluginList.querySelector('[data-plugin-id="'+id+'"]');card?.scrollIntoView({block:'nearest',behavior:'smooth'});card?.querySelector('[data-plugin-launch]')?.focus({preventScroll:true});});};
  const permissionLabels = {'theme.read':'قراءة XML للقالب النشط','blog.summary':'قراءة ملخص المدونة المحلية'};
  const permissionText = p => p.permissions?.length ? p.permissions.map(key=>permissionLabels[key]||key).join(', ') : 'بدون صلاحيات بيانات';
  // Semantic SVG icons are selected from Studio's own paths; plugin metadata cannot
  // load arbitrary URLs, images, or markup into the trusted dashboard.
  const pluginGlyphs={
    plug:[['path',{d:'M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z'}]],
    chart:[['path',{d:'M3 3v18h18M7 16v-5M12 16V6M17 16V9'}]],
    feed:[['path',{d:'M4 4a16 16 0 0 1 16 16M4 11a9 9 0 0 1 9 9'}],['circle',{cx:5,cy:19,r:1.5}]],
    resource:[['rect',{x:3,y:4,width:18,height:16,rx:2}],['path',{d:'M3 9h18M7 13h4M7 16h4M15 13h2M15 16h2'}]],
    shield:[['path',{d:'M12 3l7 3v6c0 4.7-3 8-7 10-4-2-7-5.3-7-10V6l7-3zM9 12l2 2 4-4'}]],
    code:[['path',{d:'m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16'}]],
    cloud:[['path',{d:'M6 19a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 17 7a6 6 0 0 1 1 12M9 14l3-3 3 3M12 11v9'}]],
    file:[['path',{d:'M5 3h9l5 5v13H5zM14 3v6h5M8 13h8M8 16h6'}]],
    layout:[['rect',{x:3,y:3,width:18,height:18,rx:2}],['path',{d:'M3 9h18M10 9v12'}]],
    search:[['circle',{cx:10,cy:10,r:6}],['path',{d:'m15 15 6 6'}]],
    palette:[['path',{d:'M12 3a9 9 0 1 0 0 18c3 0 2-4 5-4 5 0 5-7 1-11-2-2-4-3-6-3z'}],['circle',{cx:7,cy:10,r:1}],['circle',{cx:11,cy:7,r:1}],['circle',{cx:16,cy:8,r:1}]],
    text:[['path',{d:'M4 5h16M12 5v14M8 19h8'}]],
    image:[['rect',{x:3,y:3,width:18,height:18,rx:2}],['circle',{cx:8,cy:8,r:1.5}],['path',{d:'m3 17 5-5 4 4 3-3 6 6'}]],
    gauge:[['path',{d:'M3 18a9 9 0 1 1 18 0M12 14l5-5'}]],
    tools:[['path',{d:'M16 4a5 5 0 0 0-6 7L3 18l3 3 7-7a5 5 0 0 0 7-6l-3 3-4-4z'}]]
  };
  const builtinPresentation={
    'feed-inspector':{icon:'feed',name:'فاحص الخلاصات المحلية',desc:'عرض الخلاصات المحلية وفحص المقالات وبيانات JSON وAtom دون اتصال.',tab:'feeds'},
    'resource-inspector':{icon:'resource',name:'فاحص موارد القالب',desc:'فحص الصور والملفات والموارد المتوفرة والناقصة والمحجوبة.',tab:'resources'},
    'blogger-validator':{icon:'shield',name:'مدقّق جاهزية الرفع على Blogger',desc:'التحقق من XML وقواعد رفع القالب قبل النشر.',group:'audit',target:'#bls-validator-card'},
    'theme-builder':{icon:'code',name:'مجمّع القوالب المجزأة',desc:'دمج أجزاء XML وCSS وJavaScript في قالب Blogger واحد عبر الطرفية.',cli:true},
    'blogger-api':{icon:'cloud',name:'حساب Blogger وAPI',desc:'ربط حساب Google واستيراد المحتوى وإدارة المدونات.',group:'blogger',target:'#bls-blogger-account-card'}
  };
  const isSample=p=>p?.id==='studio-theme-stats';
  const pluginTitle=p=>builtinPresentation[p.id]?builtinPresentation[p.id].name:isSample(p)?'إحصائيات القالب':p.name;
  const pluginDescription=p=>builtinPresentation[p.id]?builtinPresentation[p.id].desc:isSample(p)?'مثال SDK يعرض حجم XML وعدد الأقسام وعناصر واجهة القالب محلياً.':p.description||'لا يوجد وصف للإضافة.';
  const pluginGlyph=(p,size=20)=>{
    const fallback=builtinPresentation[p.id]?.icon||(isSample(p)?'chart':'plug');
    const chosen=isSample(p)&&(!p.icon||p.icon==='plug')?'chart':p.icon;
    const paths=Object.hasOwn(pluginGlyphs,chosen)?pluginGlyphs[chosen]:pluginGlyphs[fallback]||pluginGlyphs.plug;
    return svgEl('svg',{viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor','stroke-width':1.6,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',class:'studio-plugin-svg'},paths.map(([tag,attrs])=>svgEl(tag,attrs)));
  };
  const pluginImage=(p,size=20)=>el('div',{class:'tools-plugin-ico'},[pluginGlyph(p,size)]);
  const pluginActionIcons={
    play:[['path',{d:'m8 5 12 7-12 7z'}]],
    check:[['path',{d:'m5 12 4 4L19 6'}]],
    stop:[['rect',{x:6,y:6,width:12,height:12,rx:2}]],
    trash:[['path',{d:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7'}]],
    arrow:[['path',{d:'M4 12h15m-6-6 6 6-6 6'}]],
    terminal:[['rect',{x:3,y:4,width:18,height:16,rx:2}],['path',{d:'m7 8 4 4-4 4M13 16h4'}]],
    plus:[['path',{d:'M12 5v14M5 12h14'}]],
    close:[['path',{d:'M6 6l12 12M18 6 6 18'}]]
  };
  const actionGlyph=(key,size=15)=>svgEl('svg',{viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',class:'plugin-action-svg'},(pluginActionIcons[key]||pluginActionIcons.arrow).map(([tag,attrs])=>svgEl(tag,attrs)));
  const actionButton=(label,glyph,extra,fn)=>el('button',{type:'button',class:'btn plugin-action'+(extra?' '+extra:''),title:label,'aria-label':label,on:{click:fn}},[actionGlyph(glyph),el('span',{text:label})]);
  const toBase64 = async file => {
    const buffer=typeof file.arrayBuffer==='function'?await file.arrayBuffer():await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error||new Error('File read failed'));reader.readAsArrayBuffer(file);});
    const bytes=new Uint8Array(buffer);let value='';
    for(let i=0;i<bytes.length;i+=8192)value+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(value);
  };
  const importPlugin = async (kind,files) => {
    if(pluginBusy||!files.length)return;
    setPluginMode('local');
    const outcome=await runPluginOperation(pluginFeedback,async()=>{
      let body;
      showPluginFeedback(pluginFeedback,t('جارٍ استيراد:')+' '+files[0].name,'busy');
      if(kind==='zip'){
        if(files[0].size>2*1024*1024)throw new Error(t('حزمة ZIP تتجاوز 2 ميغابايت.'));
        body={kind,data:await toBase64(files[0])};
      }else{
        if(files.length>32||files.reduce((n,f)=>n+f.size,0)>3*1024*1024)throw new Error(t('مجلد الإضافة يتجاوز الحد المسموح.'));
        body={kind,files:await Promise.all(files.map(async f=>({path:f.webkitRelativePath?f.webkitRelativePath.split('/').slice(1).join('/'):f.name,data:await toBase64(f)})))};
      }
      return api('plugins/import','POST',body);
    },({plugin})=>t('تم استيراد الإضافة. راجع صلاحياتها قبل التفعيل.')+' '+plugin.name);
    pluginZip.value=pluginFolder.value='';if(outcome?.plugin)jumpToPlugin(outcome.plugin.id);
  };
  const zipButton=el('button',{type:'button',class:'btn primary',text:'استيراد ZIP',on:{click:()=>choosePluginFile(pluginZip)}});
  const folderButton=el('button',{type:'button',class:'btn',text:'استيراد مجلد',on:{click:()=>choosePluginFile(pluginFolder)}});
  pluginZip.addEventListener('change',()=>importPlugin('zip',[...pluginZip.files]));
  pluginFolder.addEventListener('change',()=>importPlugin('folder',[...pluginFolder.files]));
  const jumpToPlugin=id=>{
    setPluginMode('local');requestAnimationFrame(()=>{
      const card=pluginList.querySelector('[data-plugin-id="'+id+'"]');
      if(card){card.scrollIntoView({block:'center',behavior:'smooth'});card.querySelector('button')?.focus({preventScroll:true});}
    });
  };
  const openPlugin = p => {
    if(pluginBusy||!p.enabled)return;
    closePlugin();
    currentPlugin={id:p.id,digest:p.digest};
    const frame=el('iframe',{id:'plugin-sandbox-frame',class:'tools-plugin-frame',title:pluginTitle(p),sandbox:'allow-scripts',referrerpolicy:'no-referrer'});
    const lang=window.StudioI18n?.language||document.documentElement.lang||'en';
    const dark=document.documentElement.dataset.theme==='dark'||(!document.documentElement.dataset.theme&&matchMedia('(prefers-color-scheme: dark)').matches);
    const loading=el('div',{class:'plugin-run-loading',role:'status'},[el('span',{class:'blogger-spinner','aria-hidden':'true'}),el('span',{text:'جارٍ تشغيل الإضافة…'})]);
    frame.addEventListener('load',()=>{loading.hidden=true;});
    frame.src='/__studio/api/plugins/'+encodeURIComponent(p.id)+'/frame?lang='+encodeURIComponent(lang)+'&theme='+(dark?'dark':'light');
    const resize=event=>{
      if(event.source!==frame.contentWindow||event.origin!=='null'||event.data?.type!=='bls-plugin-height'||!Number.isFinite(event.data.height))return;
      frame.style.height=Math.min(680,Math.max(160,Math.ceil(event.data.height)+4))+'px';
    };
    window.addEventListener('message',resize);
    currentPlugin.cleanup=()=>window.removeEventListener('message',resize);
    const closeButton=el('button',{type:'button',class:'btn plugin-action plugin-close',title:'إغلاق الإضافة','aria-label':'إغلاق الإضافة',on:{click:()=>closePlugin({repaint:true,focus:true})}},[actionGlyph('close'),el('span',{text:'إغلاق'})]);
    pluginSlot.append(el('div',{class:'tools-plugin-runner'},[
      el('div',{class:'tools-plugin-runner-head'},[
        el('div',{class:'tools-plugin-runner-title'},[pluginImage(p,17),el('strong',{[builtinPresentation[p.id]||isSample(p)?'text':'rawText']:pluginTitle(p)})]),
        closeButton
      ]),loading,frame
    ]));
    paintPluginCards();
    requestAnimationFrame(()=>{pluginSlot.scrollIntoView({block:'center',behavior:'smooth'});closeButton.focus({preventScroll:true});});
  };
  const openBuiltin=p=>{
    const meta=builtinPresentation[p.id];if(!meta)return;
    closePlugin();
    if(meta.tab==='feeds'){document.querySelector('[data-tab="feeds"]')?.click();return;}
    if(meta.tab==='resources'){document.querySelector('#open-resources')?.click();return;}
    if(meta.target){
      applyFilter(meta.group);requestAnimationFrame(()=>container.querySelector(meta.target)?.scrollIntoView({block:'start',behavior:'smooth'}));return;
    }
    if(meta.cli){
      const command='bls build theme.src.xml theme-built.xml';
      const sourceCommand='npm run build:theme -- theme.src.xml theme-built.xml';
      const commandRow=(label,value)=>el('div',{class:'plugin-cli-command'},[el('strong',{text:label}),el('code',{dir:'ltr',rawText:value}),actionButton('نسخ الأمر','terminal','',async()=>{try{await copyText(value);say('تم نسخ الأمر.');}catch(e){say(e.message,'error');}})]);
      pluginSlot.append(el('div',{class:'tools-plugin-runner plugin-cli-guide'},[
        el('div',{class:'tools-plugin-runner-head'},[el('div',{class:'tools-plugin-runner-title'},[pluginImage(p,17),el('strong',{[builtinPresentation[p.id]||isSample(p)?'text':'rawText']:pluginTitle(p)})]),actionButton('إغلاق','close','',()=>closePlugin())]),
        el('div',{class:'plugin-cli-body'},[
          el('p',{class:'tools-note',text:'هذه وحدة طرفية وليست إضافة تحتاج تفعيل. شغّل الأمر من مجلد يحتوي على ملف المصدر والأجزاء.'}),
          commandRow('الحزمة المثبتة (bls)',command),commandRow('تشغيل المشروع من المصدر',sourceCommand),
          el('p',{class:'tools-note',text:'ينتج ملف XML جديداً؛ لا يغيّر القالب النشط. المثال موجود في examples/modular-theme.'})
        ])
      ]));requestAnimationFrame(()=>pluginSlot.scrollIntoView({block:'center',behavior:'smooth'}));
    }
  };
  const pluginModeButtons=[];
  const pluginModes=el('div',{class:'plugin-mode-tabs',role:'group','aria-label':'إضافات وأدوات Studio'},[
    ...[['local','إضافات Studio'],['builtin','اختصارات الأدوات']].map(([mode,label])=>{
      const btn=el('button',{type:'button',class:'btn','data-plugin-mode':mode,'aria-pressed':String(mode==='local'),on:{click:()=>setPluginMode(mode)}},[el('span',{text:label}),el('strong',{class:'plugin-tab-count',rawText:'0'})]);pluginModeButtons.push(btn);return btn;
    })
  ]);
  const installExampleButton=actionButton('تثبيت المثال','plus','primary',async()=>{
    if(pluginBusy||lastPlugins.some(isSample))return;
    const outcome=await runPluginOperation(pluginFeedback,async()=>{
      const response=await fetch('/__studio/api/plugins/example.zip',{cache:'no-store'});if(!response.ok)throw new Error(t('تعذر تحميل المثال المدمج.'));
      const bytes=await response.blob();if(bytes.size>2*1024*1024)throw new Error(t('حزمة ZIP تتجاوز 2 ميغابايت.'));
      return api('plugins/import','POST',{kind:'zip',data:await toBase64(bytes)});
    },()=>t('تم تثبيت المثال. فعّله ثم اضغط تشغيل.'));
    if(outcome?.plugin)jumpToPlugin(outcome.plugin.id);
  });
  const exampleCard=el('div',{class:'plugin-example-card',id:'plugin-example-card',hidden:true},[
    el('div',{class:'plugin-example-identity'},[pluginImage({id:'studio-theme-stats',icon:'chart'},22),el('div',{class:'tools-plugin-body'},[
      el('div',{class:'tools-plugin-top'},[el('strong',{text:'إحصائيات القالب'}),el('span',{class:'tools-badge','data-tone':'teal',text:'مثال SDK'})]),
      el('p',{class:'tools-plugin-desc',text:'جرّب إضافة جاهزة تعرض حجم XML وعدد الأقسام وعناصر واجهة القالب. قراءة فقط، دون اتصال.'})
    ])]),
    el('div',{class:'plugin-example-actions'},[installExampleButton,el('a',{class:'btn plugin-action',href:'/__studio/api/plugins/example.zip',download:'studio-theme-stats.zip'},[actionGlyph('arrow'),el('span',{text:'تنزيل ZIP'})])])
  ]);
  const pluginModeHint=el('p',{class:'tools-note plugin-mode-hint','aria-live':'polite'});
  const sampleUpdateHint=el('p',{class:'plugin-example-update',hidden:true,text:'توجد نسخة أحدث من المثال. احذف النسخة المثبتة ثم ثبّت المثال الجديد إذا أردت تحديثه؛ تبقى ملفات ZIP في الخزانة.'});
  const paintPluginCards=()=>{
    statPlugins.set(String(lastPlugins.filter(p=>p.type==='local').length));
    const counts={local:lastPlugins.filter(p=>p.type==='local').length,builtin:lastPlugins.filter(p=>p.type==='builtin').length};
    for(const button of pluginModeButtons){button.setAttribute('aria-pressed',String(button.dataset.pluginMode===pluginMode));button.querySelector('.plugin-tab-count').textContent=counts[button.dataset.pluginMode];}
    exampleCard.hidden=pluginMode!=='local'||lastPlugins.some(isSample);
    sampleUpdateHint.hidden=pluginMode!=='local'||!lastPlugins.some(p=>isSample(p)&&p.version==='1.0.0');
    pluginModeHint.textContent=pluginMode==='local'?'ثبّت إضافة Studio من ZIP، ثم فعّل الصلاحيات واضغط تشغيل.':'اختصارات تفتح أدوات Studio الموجودة في أقسامها؛ لا تحتاج إلى تثبيت أو تفعيل.';
    pluginList.replaceChildren();
    const visible=lastPlugins.filter(p=>p.type===pluginMode);
    if(!visible.length)pluginList.append(el('p',{class:'tools-note plugin-empty',text:pluginMode==='local'?'لا توجد إضافات محلية مثبتة بعد. جرّب المثال أو استورد حزمة ZIP.':'لا توجد اختصارات أدوات.'}));
    for(const p of visible){
      const local=p.type==='local',running=currentPlugin?.id===p.id;
      const actions=[];
      if(local){
        const toggle=actionButton(p.enabled?'تعطيل':'تفعيل',p.enabled?'stop':'check',p.enabled?'':'primary',async()=>{
          if(pluginBusy)return;
          if(!p.enabled&&!confirm(t('هل تريد تفعيل هذه الإضافة المحلية؟')+'\n'+t(pluginTitle(p))+'\n'+t(permissionText(p))+'\n'+t('ثبّت الإضافات الموثوقة فقط. قد يحتوي XML على بيانات حساسة.')))return;
          await runPluginOperation(pluginFeedback,async()=>{
            if(p.enabled&&currentPlugin?.id===p.id)closePlugin();
            return api('plugins/'+encodeURIComponent(p.id)+'/state','PUT',{enabled:!p.enabled,digest:p.digest,permissions:p.permissions});
          },()=>t(p.enabled?'تم تعطيل الإضافة.':'تم التفعيل. اضغط تشغيل لفتح الإضافة.'));
        });
        actions.push(toggle);
        if(p.enabled){
          const launch=actionButton(running?'إغلاق':'تشغيل',running?'close':'play','primary',()=>{if(pluginBusy)return;if(running)closePlugin({repaint:true,focus:true});else openPlugin(p);});
          launch.dataset.pluginLaunch='true';actions.unshift(launch);
        }
        actions.push(actionButton('حذف','trash','ghost-danger',async()=>{
          if(!confirm(t('هل تريد إزالة الإضافة المثبتة؟ تبقى ملفات ZIP المحفوظة في الخزانة.')+'\n'+pluginTitle(p)))return;
          await runPluginOperation(pluginFeedback,async()=>{if(currentPlugin?.id===p.id)closePlugin();return api('plugins/'+encodeURIComponent(p.id),'DELETE');},()=>t('تم حذف الإضافة.'));
        }));
      }else actions.push(actionButton(builtinPresentation[p.id]?.cli?'طريقة الاستخدام':'فتح الأداة',builtinPresentation[p.id]?.cli?'terminal':'arrow','primary',()=>openBuiltin(p)));
      const node=el('article',{class:'tools-plugin-card','data-plugin-id':p.id,'data-running':String(Boolean(running))},[
        pluginImage(p,22),
        el('div',{class:'tools-plugin-body'},[
          el('div',{class:'tools-plugin-top'},[
            el('strong',{[builtinPresentation[p.id]||isSample(p)?'text':'rawText']:pluginTitle(p)}),
            el('span',{class:'tools-badge','data-tone':p.type==='builtin'||p.enabled?'teal':'',text:local?(running?'قيد التشغيل':p.enabled?'مفعّلة':'معطّلة'):'مدمجة'})
          ]),
          el('p',{class:'tools-plugin-desc',[builtinPresentation[p.id]||isSample(p)||!p.description?'text':'rawText']:pluginDescription(p)}),
          ...(local?[el('p',{class:'tools-plugin-permissions'},[icon('shield',14),el('span',{text:permissionText(p)})])]:[])
        ]),
        el('div',{class:'tools-plugin-foot'},[
          el('span',{class:'tools-ver',rawText:'v'+p.version,title:'v'+p.version}),
          el('div',{class:'tools-plugin-actions'},actions)
        ])
      ]);pluginList.append(node);
    }
    if(pluginBusy)for(const button of pluginList.querySelectorAll('button'))button.disabled=true;
  };
  const setPluginMode=mode=>{
    if(pluginMode!==mode){closePlugin();pluginMode=mode;}
    paintPluginCards();
  };
  const renderPlugins=plugins=>{
    lastPlugins=Array.isArray(plugins)?plugins:[];
    if(currentPlugin&&!lastPlugins.some(p=>p.id===currentPlugin.id&&p.digest===currentPlugin.digest&&p.enabled))closePlugin();
    paintPluginCards();
  };
  const pluginGuide=el('details',{class:'tools-details plugin-guide'},[
    el('summary',{},[el('span',{class:'tools-details-title'},[icon('shield',16),el('span',{text:'كيف تعمل الإضافات؟'})])]),
    el('div',{class:'plugin-guide-body'},[
      el('div',{class:'plugin-guide-steps'},[
        el('div',{},[el('b',{rawText:'1'}),el('span',{text:'استيراد ZIP'})]),
        el('div',{},[el('b',{rawText:'2'}),el('span',{text:'تفعيل الصلاحيات'})]),
        el('div',{},[el('b',{rawText:'3'}),el('span',{text:'تشغيل'})])
      ]),
      el('strong',{text:'ما الذي يمكن تطويره؟'}),
      el('div',{class:'plugin-capabilities'},[
        el('div',{},[pluginGlyph({id:'x',icon:'code'},18),el('div',{},[el('strong',{text:'قراءة القالب'}),el('small',{text:'تحليل XML، إحصائيات الأقسام والأدوات وفحص البنية.'}),el('code',{rawText:'theme.read'})])]),
        el('div',{},[pluginGlyph({id:'x',icon:'chart'},18),el('div',{},[el('strong',{text:'ملخص المدونة'}),el('small',{text:'عدد المقالات والصفحات والتعليقات، العنوان واللغة.'}),el('code',{rawText:'blog.summary'})])]),
        el('div',{},[pluginGlyph({id:'x',icon:'tools'},18),el('div',{},[el('strong',{text:'أدوات مستقلة'}),el('small',{text:'محولات النصوص والألوان ومولدات الأكواد اليدوية.'})])])
      ]),
      el('p',{class:'plugin-guide-warning',text:'يعمل SDK داخل إطار معزول ولا يوفر واجهات للشبكة أو الملفات أو حساب Google أو التعديل والنشر. قراءة البيانات تتطلب الموافقة. ثبّت الإضافات الموثوقة فقط.'}),
      el('p',{class:'tools-note',text:'الخزانة تحفظ ملفات ZIP فقط؛ التثبيت والتفعيل والتشغيل خطوات مستقلة.'})
    ])
  ]);
  registerCard(card('إضافات Studio واختصارات الأدوات', [
    pluginGuide,
    el('div',{class:'plugin-manager-toolbar'},[zipButton,folderButton,el('a',{class:'btn',href:'/__studio/api/plugins/example.zip',download:'studio-theme-stats.zip',text:'تنزيل مثال SDK'}),el('button',{type:'button',class:'btn',text:'تحديث',on:{click:refreshPluginPanels}})]),
    pluginModes,pluginModeHint,
    pluginZip,pluginFolder,pluginFeedback,exampleCard,sampleUpdateHint,pluginList,pluginSlot
  ], { id: 'bls-plugins-card', group: 'projects', icon: 'plug', accent: 'teal', subtitle: 'إضافات Studio القابلة للتثبيت، واختصارات للأدوات المدمجة' }));
  // 11. ZIP library: archive originals, separate from installed plugin state.
  const libraryList=el('div',{class:'tools-plugins-grid',id:'plugin-library-list'});
  const libraryPathDisplay=el('code',{rawText:'plugin-library/'});
  const libraryStatus=el('p',{class:'tools-note','aria-live':'polite'});
  const libraryResult=el('p',{class:'tools-note plugin-live-feedback',role:'status','aria-live':'polite','aria-atomic':'true',id:'plugin-library-feedback',hidden:true});
  const libraryZip=el('input',{type:'file',accept:'.zip,application/zip,application/x-zip-compressed,application/x-zip,application/octet-stream',multiple:true,hidden:true,id:'plugin-library-zips'});
  const libraryFolder=el('input',{type:'file',webkitdirectory:true,multiple:true,hidden:true,id:'plugin-library-folder'});
  const importLibrary=async(files,folder=false)=>{
    if(pluginBusy||!files.length)return;
    // Android document providers can return ZIP MIME data without a .zip suffix.
    // Validate content server-side; ignore non-ZIP siblings only for folder imports.
    const zips=folder?files.filter(f=>/\.zip$/i.test(f.name)||/zip/i.test(f.type)):files;
    if(!zips.length){showPluginFeedback(libraryResult,t('لم يتم العثور على ملفات ZIP.'),'error');return;}
    if(zips.length>64){showPluginFeedback(libraryResult,t('الحد الأقصى 64 ملف ZIP.'),'error');return;}
    await runPluginOperation(libraryResult,async()=>{
      let saved=0;const failed=[];
      for(let index=0;index<zips.length;index++){
        const file=zips[index];
        showPluginFeedback(libraryResult,t('جارٍ استيراد:')+' '+(index+1)+' / '+zips.length+' · '+file.name,'busy');
        try{
          if(file.size>2*1024*1024)throw new Error(t('حزمة ZIP تتجاوز 2 ميغابايت.'));
          await api('plugin-library/import','POST',{kind:'zip',data:await toBase64(file)});saved++;
        }catch(e){failed.push(file.name+': '+e.message);}
      }
      return {saved,failed};
    },({saved,failed})=>t('ملفات تم حفظها أو موجودة بالفعل:')+' '+saved+(saved?' · '+t('اضغط تثبيت في البطاقة لتثبيت الإضافة.'):'')+(failed.length?' · '+t('ملفات تعذر حفظها:')+' '+failed.length+' — '+failed.join('؛ '):''));
    libraryZip.value=libraryFolder.value='';
  };
  const libraryZipButton=el('button',{type:'button',class:'btn primary',id:'plugin-library-add',text:'إضافة ملفات ZIP',on:{click:()=>choosePluginFile(libraryZip)}});
  const libraryFolderButton=el('button',{type:'button',class:'btn',text:'استيراد مجلد ZIP',on:{click:()=>choosePluginFile(libraryFolder)}});
  libraryZip.addEventListener('change',()=>importLibrary([...libraryZip.files]));
  libraryFolder.addEventListener('change',()=>importLibrary([...libraryFolder.files],true));
  const backupButton=el('a',{class:'btn',href:'/__studio/api/plugin-library/backup.zip',download:'studio-plugin-library.zip',text:'تصدير الخزانة',on:{click:event=>{if(event.currentTarget.getAttribute('aria-disabled')==='true')event.preventDefault();}}});
  const renderLibrary=({archives,rejected,overflow,limit,libraryPath})=>{
      libraryPathDisplay.textContent=libraryPath||'plugin-library/';
      libraryList.replaceChildren();
      libraryStatus.textContent=t('الأرشيفات المحفوظة:')+' '+archives.length+' '+t('من أصل')+' '+limit+(rejected.length||overflow?' · '+t('أرشيفات غير صالحة أو زائدة:')+' '+(rejected.length+overflow):'');
      if(!archives.length)libraryList.append(el('p',{class:'tools-note',text:'الخزانة فارغة. أضف ملفات ZIP للبدء.'}));
      backupButton.setAttribute('aria-disabled',String(!archives.length));backupButton.tabIndex=archives.length?0:-1;
      for(const p of archives){
        const base='plugin-library/'+encodeURIComponent(p.file);
        const install=el('button',{type:'button',class:'btn primary plugin-action',text:'تثبيت',disabled:!!p.installedVersion,'data-unavailable':String(!!p.installedVersion),on:{click:async event=>{
          const result=await runPluginOperation(libraryResult,()=>api(base+'/install','POST',{sha256:p.sha256}),()=>t('تم استيراد الإضافة. راجع صلاحياتها قبل التفعيل.'));if(result?.plugin)jumpToPlugin(result.plugin.id);
        }}});
        const download=el('a',{class:'btn plugin-action',href:'/__studio/api/'+base+'/download?sha256='+p.sha256,download:p.id+'-'+p.version+'.zip',rawText:'ZIP',title:'تنزيل ملف ZIP'});
        const remove=el('button',{type:'button',class:'btn ghost-danger plugin-action',text:'حذف',on:{click:async event=>{
          if(!confirm(t('هل تريد حذف ملف ZIP من الخزانة؟ لن تتأثر الإضافة المثبتة.')+'\n'+p.name))return;
          await runPluginOperation(libraryResult,()=>api(base+'/remove','POST',{sha256:p.sha256}),()=>t('تم حذف ملف ZIP من الخزانة.'));
        }}});
        libraryList.append(el('article',{class:'tools-plugin-card','data-library-file':p.file},[
          pluginImage(p,22),
          el('div',{class:'tools-plugin-body'},[
            el('div',{class:'tools-plugin-top'},[el('strong',{[builtinPresentation[p.id]||isSample(p)?'text':'rawText']:pluginTitle(p)}),el('span',{class:'tools-badge','data-tone':p.installedVersion?'teal':'',text:p.installedVersion?'مثبّتة':'محفوظة'})]),
            el('p',{class:'tools-plugin-desc',[builtinPresentation[p.id]||isSample(p)||!p.description?'text':'rawText']:pluginDescription(p)}),
            el('p',{class:'tools-plugin-permissions'},[icon('shield',14),el('span',{text:permissionText(p)})]),
            el('p',{class:'tools-plugin-desc',rawText:Math.max(1,Math.ceil(p.size/1024))+' KB' + (p.installedVersion?' · '+t('الإصدار المثبّت:')+' '+p.installedVersion:'')})
          ]),
          el('div',{class:'tools-plugin-foot'},[
            el('span',{class:'tools-ver',rawText:'v'+p.version,title:'v'+p.version}),
            el('div',{class:'tools-plugin-actions'},[install,download,remove])
          ])
        ]));
      }
  };
  registerCard(card('خزانة الإضافات (Plugin Library)',[
    el('p',{class:'tools-note',text:'احفظ ملفات ZIP في الخزانة للتثبيت لاحقاً. لا تُشغّل الإضافات تلقائياً.'}),
    el('div',{class:'plugin-library-toolbar'},[libraryZipButton,libraryFolderButton,backupButton,el('button',{type:'button',class:'btn',text:'تحديث',on:{click:refreshPluginPanels}})]),
    libraryZip,libraryFolder,libraryStatus,libraryResult,libraryList,
    el('p',{class:'tools-note'},[el('span',{text:'مجلد الخزانة:'}),' ',libraryPathDisplay,' · ',el('span',{text:'فك ضغط النسخة الاحتياطية ثم استورد مجلد ZIP.'})])
  ],{id:'bls-plugin-library-card',group:'projects',icon:'file',accent:'teal',subtitle:'أرشيف ZIP مستقل عن إضافات Studio المثبتة'}));

  // Returning from a native file manager or copying a ZIP on disk should not
  // require changing tabs or reloading. The periodic probe reads metadata only.
  const toolsVisible=()=>!document.hidden&&container.isConnected&&container.getClientRects().length>0;
  const probeLibrary=async(force=false)=>{
    if(!toolsVisible()||pluginBusy||pluginProbeBusy)return;
    pluginProbeBusy=true;
    try{
      if(force)await refreshPluginState();
      else{
        const {revision}=await api('plugin-library/revision');
        if(!pluginBusy&&revision!==libraryRevision)await refreshPluginState();
      }
    }catch{/* background probe retries while the tools remain open */}
    finally{pluginProbeBusy=false;}
  };
  window.addEventListener('focus',()=>probeLibrary(true));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)probeLibrary(true);});
  const probeTimer=setInterval(()=>{if(!container.isConnected)clearInterval(probeTimer);else probeLibrary();},2500);

  // 12. Files belonging to the CLI-selected project. No Android file picker needed.
  const projectFileList=el('div',{class:'tools-plugins-grid',id:'project-file-list'});
  const projectFileFeedback=el('p',{class:'tools-note plugin-live-feedback',role:'status','aria-live':'polite','aria-atomic':'true',hidden:true,id:'project-file-feedback'});
  const projectFileInfo=el('p',{class:'tools-note'});
  const projectFileSearch=el('input',{type:'search',placeholder:'بحث في ملفات المشروع…','aria-label':'بحث في ملفات المشروع…'});
  const projectFileMatches=el('p',{class:'tools-note','aria-live':'polite',hidden:true});
  const filterProjectFiles=()=>{const query=projectFileSearch.value.trim().toLocaleLowerCase();let shown=0;for(const row of projectFileList.querySelectorAll('[data-project-file]')){const visible=!query||row.textContent.toLocaleLowerCase().includes(query)||row.dataset.projectFile.toLocaleLowerCase().includes(query);row.hidden=!visible;if(visible)shown++;}projectFileMatches.hidden=!query||shown!==0;projectFileMatches.textContent=t('لا توجد ملفات مطابقة.');};
  projectFileSearch.addEventListener('input',filterProjectFiles);
  const projectBackupSelect=el('select',{'aria-label':'نسخ المحتوى الاحتياطية'});
  const projectBackupRow=el('div',{class:'tools-row project-backup-row',hidden:true});
  let projectBackups=[];
  let projectFileBusy=false,projectFilesAvailable=false,projectFileSerial=0,projectFileSnapshot='';
  const fileLabels={theme:'قالب XML',plugin:'إضافة ZIP','plugin-folder':'مجلد إضافة','plugin-backup':'نسخة خزانة ZIP',posts:'المقالات JSON',pages:'الصفحات JSON',blog:'نسخة المحتوى JSON'};
  const projectFileButtons=[];
  const syncProjectButtons=()=>{
    for(const button of [...projectFileButtons,...projectFileList.querySelectorAll('button')])button.disabled=projectFileBusy||button.dataset.unavailable==='true';
    projectFileList.setAttribute('aria-busy',String(projectFileBusy));
  };
  const readProjectFiles=async({force=false,operation=false}={})=>{
    if(projectFileBusy&&!operation)return;
    const serial=++projectFileSerial;
    try{
      const state=await api('project-files');
      if(serial!==projectFileSerial||projectFileBusy&&!operation)return;
      projectFilesAvailable=Boolean(state.enabled);
      projectFilesCard.hidden=!projectFilesAvailable;
      if(!projectFilesAvailable)return true;
      const signature=JSON.stringify(state);
      if(signature===projectFileSnapshot&&!force)return true;
      projectFileSnapshot=signature;
      projectBackups=state.contentBackups??[];
      const previousBackup=projectBackupSelect.value;
      projectBackupSelect.replaceChildren(...projectBackups.map(b=>el('option',{value:b.id,rawText: new Date(b.created).toLocaleString(document.documentElement.lang==='ar'?'ar-MA':'en-US')})));
      if(!force&&projectBackups.some(b=>b.id===previousBackup))projectBackupSelect.value=previousBackup;
      projectBackupRow.hidden=!projectBackups.length;
      projectFileInfo.replaceChildren(el('strong',{rawText:state.projectName}),' · ',el('span',{text:'القالب النشط:'}),' ',el('code',{rawText:state.theme}),' · ',el('span',{text:'مجلد التصدير:'}),' ',el('code',{rawText:state.exportDirectory}));
      projectFileList.replaceChildren();
      if(!state.files.length)projectFileList.append(el('p',{class:'tools-note',text:'ضع ملفات XML أو ZIP أو JSON في مجلد المشروع أو imports/.'}));
      if(state.truncated)projectFileList.append(el('p',{class:'tools-note',text:'توجد ملفات إضافية. انقل الحزم المطلوبة إلى imports/.'}));
      for(const file of state.files){
        const actions=[];
        const busyDisabled=()=>Boolean(file.tooLarge||file.active);
        const perform=(mode,actionLabel,confirmMessage)=>el('button',{
          type:'button',class:mode==='archive'?'btn plugin-action':'btn primary plugin-action',
          text:actionLabel,'data-unavailable':String(busyDisabled()),disabled:busyDisabled(),
          on:{click:async()=>{
            if(projectFileBusy)return;
            if(mode==='replace'&&!canReplaceLocalForms())return;
            if(mode==='theme'&&(!confirmXmlDiscard()||!canSwitchProject()))return;
            if(confirmMessage&&!confirm(t(confirmMessage)+'\n'+file.path))return;
            await runProjectFileOperation(
              ()=>api('project-files/import','POST',{path:file.path,stamp:file.stamp,revision:state.themeRevision,mode}),
              r=>{
                if(r.kind==='theme')return t('تم استيراد القالب إلى ملف المشروع النشط.');
                if(r.kind==='plugin')return t(r.plugin?'تم تثبيت الإضافة دون تشغيلها.':'تم حفظ ملفات ZIP في الخزانة.');
                let msg=t('تم استيراد المحتوى محلياً:')+' '+r.added+' · '+t('عناصر مكررة تم تجاوزها:')+' '+r.skipped;
                if(r.assets?.missing)msg+=' · '+t('ملفات صور غير موجودة:')+' '+r.assets.missing;
                return msg;
              },{mutation:true,replaceContent:mode==='replace'}
            );
          }}
        });
        if(file.kind==='plugin'||file.kind==='plugin-folder'){
          actions.push(perform('archive','حفظ بالخزانة'));
          actions.push(perform('install','تثبيت'));
        }else if(file.kind==='theme')actions.push(perform('theme','استيراد XML','هل تريد استبدال ملف القالب النشط؟ سيُحفظ القالب السابق احتياطياً.'));
        else if(file.kind==='blog')actions.push(perform('replace','استعادة المحتوى','هل تريد استبدال محتوى المشروع المحلي بهذه النسخة؟ سيُحفظ المحتوى السابق احتياطياً.'));
        else if(file.kind!=='plugin-backup')actions.push(perform('merge','دمج المحتوى'));
        projectFileList.append(el('article',{class:'tools-plugin-card','data-project-file':file.path},[
          el('div',{class:'tools-plugin-ico'},[icon('file',20)]),
          el('div',{class:'tools-plugin-body'},[
            el('div',{class:'tools-plugin-top'},[el('strong',{rawText:file.path.split('/').at(-1)}),el('span',{class:'tools-badge','data-tone':file.active?'teal':'',text:file.active?'نشط':fileLabels[file.kind]})]),
            el('p',{class:'tools-plugin-desc',rawText:file.path.includes('/')?file.path.slice(0,file.path.lastIndexOf('/')+1):t('المجلد الرئيسي')}),
            ...((file.kind==='plugin-backup'||file.tooLarge||file.active)?[el('p',{class:'tools-plugin-desc',text:file.kind==='plugin-backup'?'فك ضغط النسخة الاحتياطية ثم ضع ملفات ZIP في imports/.':file.tooLarge?'الملف يتجاوز حد الاستيراد.':'هذا هو القالب الذي تعدّله حالياً.'})]:[])
          ]),
          el('div',{class:'tools-plugin-foot'},[
            el('span',{class:'tools-ver',rawText:Math.max(1,Math.ceil(file.size/1024))+' KB'}),
            el('div',{class:'tools-plugin-actions'},actions)
          ])
        ]));
      }
      filterProjectFiles();syncProjectButtons();return true;
    }catch(e){
      if(serial===projectFileSerial&&(projectFilesAvailable||operation))showPluginFeedback(projectFileFeedback,e.message,'error');
      if(operation)throw e;return false;
    }
  };
  const runProjectFileOperation=async(action,message,{mutation=false,replaceContent=false}={})=>{
    if(projectFileBusy)return;
    projectFileBusy=true;++projectFileSerial;syncProjectButtons();if(replaceContent)lockContentReplacement(true);
    showPluginFeedback(projectFileFeedback,t('جارٍ معالجة ملفات المشروع…'),'busy');
    let outcome,failure;
    try{outcome=await action();}catch(e){failure=e;}
    try{
      await readProjectFiles({force:true,operation:true});
      if(failure)throw failure;
      showPluginFeedback(projectFileFeedback,message(outcome),'ok');
      if(mutation&&outcome.kind==='theme'){loadXml({force:true});loadHistory();loadLayoutChoices();projectSwitched();}
      else if(mutation&&outcome.kind==='plugin'){await refreshPluginPanels();}
      else if(mutation&&['posts','pages','blog'].includes(outcome.kind)){if(outcome.kind==='blog')clearLocalForms();loadPages();loadComments();}
    }catch(e){showPluginFeedback(projectFileFeedback,e.message,'error');}
    finally{projectFileBusy=false;if(replaceContent)lockContentReplacement(false);syncProjectButtons();}
  };
  const exportButton=(kind,label)=>{
    const button=el('button',{type:'button',class:'btn',text:label,on:{click:()=>runProjectFileOperation(
      ()=>api('project-files/export','POST',{kind}),
      r=>t('تم حفظ الملف في مجلد المشروع:')+' '+r.path+(r.missingAssets?' · '+t('ملفات صور غير موجودة:')+' '+r.missingAssets:'')
    )}});
    projectFileButtons.push(button);return button;
  };
  const projectRefreshButton=el('button',{type:'button',class:'btn',text:'تحديث',on:{click:()=>readProjectFiles({force:true})}});
  projectFileButtons.push(projectRefreshButton);
  const restoreContentButton=el('button',{type:'button',class:'btn',text:'استعادة نسخة المحتوى',on:{click:async()=>{
    const chosen=projectBackups.find(b=>b.id===projectBackupSelect.value);
    if(!chosen||projectFileBusy||!canReplaceLocalForms()||!confirm(t('هل تريد استبدال محتوى المشروع المحلي بهذه النسخة؟ سيُحفظ المحتوى السابق احتياطياً.')))return;
    await runProjectFileOperation(()=>api('project-files/restore-content','POST',{id:chosen.id,stamp:chosen.stamp}),r=>t('تم استعادة المحتوى المحلي:')+' '+r.posts+' '+t('المقالات')+' · '+r.pages+' '+t('الصفحات')+' · '+r.comments+' '+t('التعليقات'),{mutation:true,replaceContent:true});
  }}});
  projectFileButtons.push(restoreContentButton);
  projectBackupRow.append(el('label',{text:'نسخ المحتوى الاحتياطية'}),projectBackupSelect,restoreContentButton);
  const projectFilesCard=registerCard(card('ملفات المشروع المحلية',[
    projectFileInfo,
    el('p',{class:'tools-note',text:'استورد ملفات المشروع مباشرةً دون منتقي ملفات المتصفح. ضع الملفات في مجلد المشروع أو imports/. التصدير يحفظ نسخة جديدة داخل exports/ دون الكتابة فوق الملفات.'}),
    el('div',{class:'project-file-toolbar'},[
      exportButton('theme','تصدير XML'),exportButton('posts','تصدير المقالات'),exportButton('pages','تصدير الصفحات'),
      exportButton('blog','تصدير المحتوى'),exportButton('plugin-library','تصدير خزانة ZIP'),projectRefreshButton
    ]),
    projectFileFeedback,projectBackupRow,projectFileSearch,projectFileMatches,projectFileList
  ],{id:'bls-project-files-card',group:'projects',icon:'file',accent:'teal',subtitle:'استيراد وتصدير مباشر داخل المجلد المختار'}));
  projectFilesCard.hidden=true;
  container.insertBefore(projectFilesCard,container.querySelector('#bls-workspaces-card'));
  const projectFilesVisible=()=>toolsVisible()&&projectFilesAvailable&&projectFilesCard.getClientRects().length>0;
  window.addEventListener('focus',()=>{if(projectFilesVisible())readProjectFiles();});
  const projectFileTimer=setInterval(()=>{if(!container.isConnected)clearInterval(projectFileTimer);else if(projectFilesVisible())readProjectFiles();},4000);

  if(location.hash==='#tools/blogger')applyFilter('blogger');
  const refreshPending=new Map();
  const refreshOne=loader=>{
    if(refreshPending.has(loader))return refreshPending.get(loader);
    const pending=Promise.resolve().then(loader).finally(()=>refreshPending.delete(loader));
    refreshPending.set(loader,pending);return pending;
  };
  return {
    hasXmlEdits:xmlDirty,confirmXmlDiscard,templateReplaced:()=>loadXml({force:true}),
    hasUnsavedEdits:()=>xmlDirty()||pageDirty()||commentDirty()||Boolean(bSelectedWrap.querySelector('.blogger-editor[data-dirty=true]')),
    refresh() {
      return Promise.allSettled([loadXml,loadHistory,loadLayoutChoices,loadPages,loadComments,loadBloggerStatus,loadWorkspaces,refreshPluginPanels,readProjectFiles].map(refreshOne));
    }
  };
}
