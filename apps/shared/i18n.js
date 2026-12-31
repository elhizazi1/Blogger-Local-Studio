/* Blogger Local Studio — client-side translation runtime (shared by the dashboard and the preview admin bar).
 *
 * How it works (see README.md → locale setup):
 *  - The UI code contains its original (Arabic) strings. locales/_source.json maps every string id to that
 *    original text, and every locales/<code>.json maps the same ids to the translation.
 *  - The server lists the files in locales/ (/__studio/api/locales), so dropping fr.json there is enough:
 *    it appears in the language menu automatically.
 *  - The language is the saved choice, else the first browser language we have a file for, else English.
 *  - Strings missing from a language fall back to English, then to the original text.
 */
(function () {
  'use strict';
  var STORE = 'studio.lang';
  var currentScript = document.currentScript;
  var ARABIC = /[؀-ۿ]/;
  var TRACKED_ATTRS = ['title', 'aria-label', 'placeholder', 'alt'];
  var state = { code: null, dir: null, languages: [], strings: {}, fallback: {}, reverse: Object.create(null), prefix: [], source: {} };
  var originals = new WeakMap();      // text node -> original text
  var attrOriginals = new WeakMap();  // element -> { attr: original }
  var applying = false;
  var observers = [];
  var observedRoots = new Set();
  var listeners = [];
  var mountedSelectors = new Set();
  var requestSerial = 0;
  var diagnosticReverse = Object.create(null);
  var diagnosticPrefixes = [];
  var diagnosticPatterns = [];
  var sourcePatterns = [];

  function readStore() { try { return localStorage.getItem(STORE); } catch (e) { return null; } }
  function writeStore(value) { try { localStorage.setItem(STORE, value); } catch (e) { /* private mode */ } }

  function pick(languages) {
    var codes = languages.map(function (l) { return l.code; });
    var saved = readStore();
    if (saved && codes.indexOf(saved) !== -1) return saved;
    var wanted = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']);
    for (var i = 0; i < wanted.length; i++) {
      var tag = String(wanted[i] || '').toLowerCase();
      var exact = codes.filter(function (c) { return c.toLowerCase() === tag; })[0];
      if (exact) return exact;
      var base = tag.split('-')[0];
      var loose = codes.filter(function (c) { return c.toLowerCase().split('-')[0] === base; })[0];
      if (loose) return loose;
    }
    return codes.indexOf('en') !== -1 ? 'en' : codes[0];
  }

  function value(id) {
    var own = state.strings[id];
    if (typeof own === 'string' && own) return own;
    var fb = state.fallback[id];
    if (typeof fb === 'string' && fb) return fb;
    return state.source[id];
  }

  // Explicitly registered diagnostics may contain numeric/path placeholders.
  // Their captured parameters are kept literally, not passed through t().
  function escapeRegex(value) { return value.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&'); }
  function compilePattern(template, id) {
    var keys = [], parts = String(template).split(/(\{\d+\})/g);
    var pattern = '^' + parts.map(function (part, index) {
      if (!(index % 2)) return escapeRegex(part);
      var key = part.slice(1, -1); keys.push(key);
      if (id === 'apiError.importIncomplete') return key === '0' ? '([A-Za-z][A-Za-z0-9_-]{0,40})' : '([\\s\\S]{1,2000}?)';
      if (id === 'apiError.routeUnavailable') return '((?:GET|POST|PUT|DELETE|HEAD|REQUEST) /__studio/api/[A-Za-z0-9_:/.-]{1,180})';
      return '([-+]?\\d+(?:[.,]\\d+)?|mobile|desktop)';
    }).join('') + '$';
    return {id:id, pattern:new RegExp(pattern), keys:keys};
  }
  function matchPatterns(input, patterns, target) {
    if (input.length > 4000) return undefined;
    for (var i=0; i<patterns.length; i++) {
      var p=patterns[i], found=p.pattern.exec(input);
      if (!found) continue;
      var values=Object.create(null);
      p.keys.forEach(function(key,index){values[key]=found[index+1];});
      return target(p.id).replace(/\{(\d+)\}/g,function(all,key){
        return values[key] === undefined ? all : values[key];
      });
    }
    return undefined;
  }

  // Translate complete UI phrases, then explicitly registered dynamic prefixes.
  // Separator fragments are common in counters/statuses but arbitrary diagnostic
  // and user-supplied strings must not be mistaken for labels.
  function lookup(core) {
    var id = state.reverse[core];
    if (id !== undefined) return value(id);
    var localized = matchPatterns(core, sourcePatterns, value);
    if (localized !== undefined) return localized;
    // Prefixes that contain known UI-only fields rather than arbitrary user
    // values can recursively translate the fields. Other prefixes preserve
    // unknown suffixes (file names, titles, messages) byte for byte.
    var compoundPrefixes = /^(inspector\.pageType|gallery\.presetActive|projectFiles\.(contentImported|restored|duplicates|missing)|blogPicker\.imported|pluginLibrary\.(count|savedCount|skipped))$/;
    for (var i = 0; i < state.prefix.length; i++) {
      var p = state.prefix[i];
      if (core.indexOf(p.text) === 0 &&
          (/[:(؟.!…]$/.test(p.text) || /^\s/.test(core.slice(p.text.length)))) {
        var rest = core.slice(p.text.length);
        return value(p.id) + (compoundPrefixes.test(p.id) ? tr(rest) : rest);
      }
    }
    // Compound statuses e.g. "Connected · OAuth" and "3 Posts · 1 Page".
    if (/ [·•|] /.test(core)) {
      return core.split(/( [·•|] )/).map(function (part, index) {
        return index % 2 ? part : lookup(part);
      }).join('');
    }
    // Permission summaries are deliberately generated as comma-separated
    // canonical labels; only translate lists whose every item is known.
    var commaParts = core.split(', ');
    if (commaParts.length > 1 && commaParts.every(function (part) {
      return state.reverse[part] !== undefined || /^[a-z]+(?:\.[a-z]+)+$/.test(part);
    })) return commaParts.map(lookup).join(', ');
    // The audit UI wraps known group names in brackets, preserving the
    // success/failure marker and punctuation across language changes.
    var bracket = /^(.*?\[)([^\[\]]+)(\])$/.exec(core);
    if (bracket && state.reverse[bracket[2]] !== undefined) {
      return bracket[1] + value(state.reverse[bracket[2]]) + bracket[3];
    }
    // Numeric units and harmless leading marks (✓, ✅, ❌, + etc.).
    var head = /^[^؀-ۿ]+/.exec(core);
    if (head && head[0].length < core.length) {
      var remainder = core.slice(head[0].length);
      var out = lookup(remainder);
      if (out !== remainder) return head[0] + out;
    }
    return core;
  }

  // Only call for system/API diagnostics; never pass user-authored text here.
  // Return the source phrase so node-based translation remains reversible.
  function errorSource(text) {
    if (text == null) return text;
    var message = String(text);
    var id = diagnosticReverse[message];
    if (id !== undefined) return state.source[id];
    var sourceMatch = matchPatterns(message, diagnosticPatterns, function(id){return state.source[id];});
    if (sourceMatch !== undefined) return sourceMatch;
    for (var i = 0; i < diagnosticPrefixes.length; i++) {
      var prefix = diagnosticPrefixes[i];
      if (message.indexOf(prefix.text) === 0) return state.source[prefix.id] + message.slice(prefix.text.length);
    }
    return message;
  }

  // A running server may still use the previous route table after its files
  // were replaced. Keep the actual missing API visible, but never include
  // query strings, request bodies, OAuth codes/tokens, or resource identities.
  function apiErrorMessage(method,path,status,error,code) {
    var message=typeof error==='string'&&error?error:'HTTP '+status;
    if(status!==404||(message!=='Unknown API route'&&code!=='BLS_UNKNOWN_API_ROUTE'))return message;
    var parts=String(path||'').split(/[?#]/,1)[0].replace(/^\/?__studio\/api\//,'').replace(/^\//,'').split('/');
    if(parts[0]==='blogger'&&parts[1]==='blogs'&&parts.length>2){
      parts[2]=':blog';
      if(parts.length>4)parts[4]=':item';
    }
    if(/^(posts|pages|comments)$/.test(parts[0])&&parts.length>1)parts[1]=':item';
    if(parts[0]==='plugins'&&parts.length>1&&!/^(snapshot|import|example\.zip)$/.test(parts[1]))parts[1]=':plugin';
    if(parts[0]==='plugin-library'&&parts.length>1&&!/^(revision|import|backup\.zip)$/.test(parts[1]))parts[1]=':archive';
    if(parts[0]==='workspaces'&&parts.length>1&&parts[1]!=='switch')parts[1]=':workspace';
    var route=parts.map(function(part){return /^[a-zA-Z0-9_:-][a-zA-Z0-9_:.\-]{0,63}$/.test(part)?part:':value';}).join('/').slice(0,180);
    var verb=String(method||'').toUpperCase();
    if(!/^(GET|POST|PUT|DELETE|HEAD)$/.test(verb))verb='REQUEST';
    return 'Studio API route is unavailable ('+verb+' /__studio/api/'+route+'). Stop the current server, start Studio from the matching release folder, then reload the page.';
  }

  function tr(text) {
    if (text == null || !state.code) return text;
    var s = String(text);
    if (!ARABIC.test(s)) return s;
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
    if (!m[2]) return s;
    var out = lookup(m[2]);
    return out === m[2] ? s : m[1] + out + m[3];
  }

  function skip(node, attributes) {
    for (var el = node.nodeType === 1 ? node : node.parentNode; el && el.nodeType === 1; el = el.parentNode) {
      var tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE') return true;
      // A textarea body / code block is user data; its placeholder, title and
      // accessibility label remain interface text.
      if (!attributes && (tag === 'TEXTAREA' || tag === 'CODE' || tag === 'PRE')) return true;
      if (el.hasAttribute && (el.hasAttribute('data-no-i18n') || (!attributes && el.hasAttribute('data-no-i18n-text')))) return true;
    }
    return false;
  }

  function applyText(node) {
    if (skip(node)) return;
    var original = originals.get(node);
    var current = node.nodeValue;
    if (original !== undefined && current === original.shown) current = original.source; // our own output: start from the source
    var translated = tr(current);
    if (translated !== current || original !== undefined) {
      originals.set(node, { source: current, shown: translated });
      if (node.nodeValue !== translated) node.nodeValue = translated;
    }
  }

  function applyAttrs(el) {
    if (skip(el, true)) return;
    for (var i = 0; i < TRACKED_ATTRS.length; i++) {
      var name = TRACKED_ATTRS[i];
      var store = attrOriginals.get(el) || {};
      if (!el.hasAttribute(name)) { delete store[name]; continue; }
      var current = el.getAttribute(name);
      if (store[name] && current === store[name].shown) current = store[name].source;
      var translated = tr(current);
      if (translated !== current || store[name]) {
        store[name] = { source: current, shown: translated };
        attrOriginals.set(el, store);
        if (el.getAttribute(name) !== translated) el.setAttribute(name, translated);
      }
    }
  }

  // DOM builders may write a UI phrase without waiting for MutationObserver.
  // Keeping the source explicitly lets live language changes reverse it later.
  function setText(el, source) {
    var n = document.createTextNode(String(source == null ? '' : source));
    el.replaceChildren(n);
    applyText(n);
    return n;
  }

  function setAttr(el, name, source) {
    var tracked = TRACKED_ATTRS.indexOf(name) >= 0;
    var str = String(source == null ? '' : source);
    if (tracked) {
      var store = attrOriginals.get(el) || {};
      delete store[name];
    }
    el.setAttribute(name, str);
    if (tracked) applyAttrs(el);
    return el;
  }

  function sourceText(el) {
    return Array.from(el.childNodes).map(function (node) {
      var record = originals.get(node);
      return record && node.nodeValue === record.shown ? record.source : node.textContent;
    }).join('');
  }

  function walk(root) {
    applying = true;
    try {
      if (root.nodeType === 3) { applyText(root); return; }
      if (root.nodeType !== 1 && root.nodeType !== 11 && root.nodeType !== 9) return;
      if (root.nodeType === 1) applyAttrs(root);
      var scope = root.nodeType === 9 ? root.documentElement : root;
      var iterator = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      var node;
      while ((node = iterator.nextNode())) { if (node.nodeType === 3) applyText(node); else applyAttrs(node); }
    } finally { applying = false; }
  }

  function observe(root) {
    var target = root || document.documentElement;
    if (observedRoots.has(target)) return;
    observedRoots.add(target);
    var observer = new MutationObserver(function (records) {
      if (applying) return;
      applying = true;
      try {
        records.forEach(function (record) {
          if (record.type === 'characterData') applyText(record.target);
          else if (record.type === 'attributes') applyAttrs(record.target);
          else record.addedNodes.forEach(function (added) { walkInner(added); });
        });
      } finally { applying = false; }
    });
    observer.observe(target, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: TRACKED_ATTRS });
    observers.push(observer);
    return observer;
  }
  function walkInner(root) { // like walk() but without toggling the flag (called with applying already set)
    if (root.nodeType === 3) { applyText(root); return; }
    if (root.nodeType !== 1) return;
    applyAttrs(root);
    var iterator = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    var node;
    while ((node = iterator.nextNode())) { if (node.nodeType === 3) applyText(node); else applyAttrs(node); }
  }

  function getJSON(url) { return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }); }

  function load(code, serial) {
    var wantEnglish = code !== 'en';
    return Promise.all([getJSON('/__studio/locales/' + encodeURIComponent(code) + '.json'), wantEnglish ? getJSON('/__studio/locales/en.json').catch(function () { return { strings: {} }; }) : Promise.resolve({ strings: {} })])
      .then(function (files) {
        // A catalog refresh can remove the chosen pack while its older
        // locale response is still in flight. Do not resurrect that deleted
        // language or persist a selection absent from both selectors.
        if (serial !== requestSerial || !state.languages.some(function (l) { return l.code === code; })) return false;
        state.code = code;
        state.strings = files[0].strings || {};
        state.fallback = files[1].strings || {};
        var meta = state.languages.filter(function (l) { return l.code === code; })[0] || {};
        state.dir = (files[0].meta && files[0].meta.dir) || meta.dir || 'ltr';
        var english = (wantEnglish ? files[1] : files[0]).strings || {};
        diagnosticReverse = Object.create(null);
        diagnosticPrefixes = [];
        diagnosticPatterns = [];
        sourcePatterns = [];
        Object.keys(state.source).forEach(function (id) {
          if (id.indexOf('apiError.') !== 0 || typeof english[id] !== 'string') return;
          if (/\{\d+\}/.test(english[id])) {
            diagnosticPatterns.push(compilePattern(english[id],id));
            sourcePatterns.push(compilePattern(state.source[id],id));
            return;
          }
          diagnosticReverse[english[id]] = id;
          if (/[:(]$/.test(english[id])) diagnosticPrefixes.push({id: id, text: english[id]});
        });
        diagnosticPrefixes.sort(function(a,b){return b.text.length-a.text.length;});
        return true;
      });
  }

  function applyDocument() {
    var root = document.documentElement;
    root.setAttribute('lang', state.code);
    root.setAttribute('dir', state.dir === 'rtl' ? 'rtl' : 'ltr');
  }

  function setLanguage(code, persist) {
    if (!state.languages.some(function (l) { return l.code === code; })) return Promise.resolve(false);
    var serial = ++requestSerial;
    return load(code, serial).then(function (applied) {
      if (!applied) return false;
      if (persist !== false) writeStore(code);
      if (!manual) { applyDocument(); walk(document); }
      else observedRoots.forEach(function (root) { walk(root); });
      mountedSelectors.forEach(function(select){select.value=code;});
      listeners.forEach(function (fn) { try { fn(code); } catch (e) { /* ignore */ } });
      return true;
    });
  }

  function fillSelector(select) {
    select.replaceChildren.apply(select,state.languages.map(function(l){
      var option=document.createElement('option');
      option.value=l.code;option.textContent=l.nativeName||l.name||l.code;
      option.setAttribute('data-no-i18n','');option.setAttribute('lang',l.code);option.setAttribute('dir',l.dir==='rtl'?'rtl':'ltr');return option;
    }));
    select.disabled=!state.languages.length;select.value=state.code;
  }

  var api = {
    t: tr,
    setText: setText,
    setAttr: setAttr,
    sourceText: sourceText,
    errorSource: errorSource,
    error: function(text){ return tr(errorSource(text)); },
    apiErrorMessage: apiErrorMessage,
    apply: walk,
    observe: observe,
    setLanguage: setLanguage,
    onChange: function (fn) { listeners.push(fn); },
    get language() { return state.code; },
    get dir() { return state.dir === 'rtl' ? 'rtl' : 'ltr'; },
    get languages() { return state.languages.slice(); },
    refreshLanguages: function () {
      return getJSON('/__studio/api/locales').then(function(info){
        state.languages=info.languages||[];
        mountedSelectors.forEach(fillSelector);
        if(!state.languages.some(function(l){return l.code===state.code;}))return setLanguage('en');
        return true;
      });
    },
    // Mount once, then refresh the available options when a language pack changes.
    mount: function (select) {
      if(!mountedSelectors.has(select)){
        mountedSelectors.add(select);
        select.addEventListener('change', function () { setLanguage(select.value).catch(function () { select.value = state.code; }); });
      }
      fillSelector(select);
    }
  };

  var script = currentScript;
  var manual = Boolean(script && script.hasAttribute('data-manual')); // embedded in a foreign page: never touch its document
  var hide = script && script.hasAttribute('data-hide-until-ready');
  var veil;
  if (hide) { veil = document.createElement('style'); veil.textContent = 'html{visibility:hidden}'; document.head.appendChild(veil); }
  function reveal() { if (veil && veil.parentNode) veil.parentNode.removeChild(veil); }
  var timer = hide ? setTimeout(reveal, 2500) : 0;

  api.ready = getJSON('/__studio/api/locales').then(function (info) {
    state.languages = info.languages || [];
    state.source = (info.source && info.source.strings) || {};
    var prefix = (info.source && info.source.prefix) || [];
    Object.keys(state.source).forEach(function (id) { if (state.reverse[state.source[id]] === undefined) state.reverse[state.source[id]] = id; });
    state.prefix = prefix.filter(function(id){ return typeof state.source[id] === 'string'; }).map(function (id) { return { id: id, text: state.source[id] }; }).sort(function (a, b) { return b.text.length - a.text.length; });
    if (!state.languages.length) return api;
    return load(pick(state.languages), ++requestSerial).then(function () {
      if (!manual) { applyDocument(); walk(document); if (document.documentElement) observe(document.documentElement); }
      return api;
    });
  }).catch(function () { return api; }).then(function (value) { clearTimeout(timer); reveal(); return value; });

  window.addEventListener('storage', function (event) {
    if (event.key === STORE && event.newValue && event.newValue !== state.code) {
      api.ready.then(function () { return setLanguage(event.newValue, false); }).catch(function () {});
    }
  });
  window.StudioI18n = api;
})();
