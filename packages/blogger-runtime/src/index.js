import { createHash } from 'node:crypto';
import {bundledVendorAsset} from './vendor-assets.js';
import {addHeadMetadata} from './head-metadata.js';
import { parseXml } from '../../xml-parser/src/index.js';
import { evaluate as evaluateStrict, isTruthy } from '../../expression-engine/src/index.js';
import { expandLegacyLayout } from './legacy-macros.js';
import { platformMarkups, buildMessages, widgetDefaults, buildAllBylineItems } from './platform.js';
// Lenient mode (used by the live preview): a failing expression or element is recorded as a
// diagnostic and skipped instead of aborting the whole page, like Blogger itself tolerates
// unknown data. Strict mode (default) throws on the first problem, which unit tests rely on.
let sink = null;
function locate(source, node) {
  if (!node || node.start === undefined) return undefined;
  const before = source.slice(0, node.start);
  return { element: node.name, line: before.split('\n').length, column: before.length - before.lastIndexOf('\n'), offset: node.start };
}
function evaluate(expression, scope, options) {
  try { return evaluateStrict(expression, scope, options); }
  catch (error) {
    if (!sink) throw error;
    sink.report(error, { expression: String(expression) });
    return undefined;
  }
}
const escapeHtml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Best-effort sanitizer for HTML coming from mock post bodies: strips active content.
// It is a safety net for a local preview, not a general-purpose HTML sanitizer.
export function sanitizeHtml(html) {
  const safeEmbed = (full, attrs) => {
    const src = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    const raw = src ? (src[1] ?? src[2] ?? src[3] ?? '') : '';
    const yt = /(?:youtube(?:-nocookie)?\.com\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})/i.exec(raw);
    if (yt) {
      const id = yt[1];
      return `<figure class="bls-embed-placeholder" data-embed="youtube" style="display:flex;align-items:center;justify-content:center;gap:8px;padding:18px;margin:12px 0;border:1px dashed #888;border-radius:8px;background:#f4f4f6;color:#222;font:14px sans-serif"><span>&#9654;</span><a href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener noreferrer">YouTube video (${id})</a></figure>`;
    }
    const vimeo = /player\.vimeo\.com\/video\/(\d+)/i.exec(raw);
    if (vimeo) {
      const id = vimeo[1];
      return `<figure class="bls-embed-placeholder" data-embed="vimeo" style="display:flex;align-items:center;justify-content:center;gap:8px;padding:18px;margin:12px 0;border:1px dashed #888;border-radius:8px;background:#f4f4f6;color:#222;font:14px sans-serif"><span>&#9654;</span><a href="https://vimeo.com/${id}" target="_blank" rel="noopener noreferrer">Vimeo video (${id})</a></figure>`;
    }
    return '';
  };
  return String(html)
    .replace(/<\s*iframe\b([^>]*)>[\s\S]*?(?:<\/\s*iframe\s*>|$)/gi, safeEmbed)
    // Void elements do not consume subsequent article text. Keep stripping
    // their entire opening tag, including > inside quoted attributes.
    .replace(/<\s*(?:embed|link|meta|base)\b(?:"[^"]*"|'[^']*'|[^"'>])*?>/gi, '')
    .replace(/<\s*(script|object|style|form)\b[\s\S]*?(?:<\/\s*\1\s*>|$)/gi, '')
    .replace(/<\s*(?:script|iframe|object|embed|style|link|meta|base|form)\b[^>]*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(\s(?:href|src|xlink:href|action|formaction)\s*=\s*)(["']?)\s*(?:javascript|vbscript|data:text\/html)[^"'>\s]*\2/gi, '$1"#"');
}
const legacyMobileWidgets = new Set(['header','blog','profile','pagelist','adsense','attribution']);
function widgetVisible(node, scope) {
  const {visible, pageType, mobile, type} = node.attributes;
  if (visible === 'false') return false;
  // Blogger's editor lists all widgets independent of their public page/device conditions.
  if (scope.view?.isLayoutMode) return true;
  if (scope.view) {
    if (pageType === 'main' && !scope.view.isHomepage) return false;
    if (pageType === 'item' && !scope.view.isPost) return false;
    if (pageType === 'archive' && !scope.view.isArchive) return false;
  }
  const isMobile = scope.blog?.isMobileRequest;
  if (isMobile === true && mobile === 'no' || isMobile === false && mobile === 'only') return false;
  // Responsive layouts generally express visibility in their CSS or conditions.
  // Use the legacy default only for an explicit default or a known legacy layout.
  if (isMobile === true && (mobile === 'default' || !mobile && scope.legacyMobileLayout) && !legacyMobileWidgets.has(String(type).toLowerCase())) return false;
  return true;
}
function isAdWidget(node) { return node.name === 'b:widget' && /^(AdSense|Adsense)$/i.test(node.attributes.type || ''); }
function adPlaceholder(node, context) {
  if (!context.showAdPlaceholders) return '';
  const id = escapeHtml(node.attributes.id || 'AdSense');
  return `<div class="bls-ad-placeholder" role="note" aria-label="Advertising disabled" style="box-sizing:border-box;min-height:90px;display:flex;align-items:center;justify-content:center;border:1px dashed #888;background:#f1f1f1;color:#555;font:14px sans-serif">Ad placeholder · ${id} (disabled)</div>`;
}
// Blogger provides a small set of reusable UI icon includables outside the XML.
// These are inert local SVGs: no scripts, tracking, or remote image requests.
const builtinIconPaths = Object.freeze({
  // Filled Material-style glyphs (Apache-2.0 geometry). Blogger themes colour these through CSS
  // `fill` (e.g. `.svg-icon-24 { fill: #fff }`), so they must not be stroke-only drawings.
  menuIcon: '<path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z"/>',
  backArrowIcon: '<path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>',
  forwardArrowIcon: '<path d="M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z"/>',
  searchIcon: '<path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/>',
  commentIcon: '<path d="M21.99 4c0-1.1-.89-2-1.99-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14l4 4-.01-18z"/>',
  commentDeleteIcon: '<path d="M12 2C6.47 2 2 6.47 2 12s4.47 10 10 10 10-4.47 10-10S17.53 2 12 2zm5 13.59L15.59 17 12 13.41 8.41 17 7 15.59 10.59 12 7 8.41 8.41 7 12 10.59 15.59 7 17 8.41 13.41 12 17 15.59z"/>',
  defaultAvatarIcon: '<path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>',
  flatBloggerIcon: '<path fill-rule="evenodd" d="M6.5 3h11A3.5 3.5 0 0 1 21 6.5v11a3.5 3.5 0 0 1-3.5 3.5h-11A3.5 3.5 0 0 1 3 17.5v-11A3.5 3.5 0 0 1 6.5 3zM8 8v2h6V8H8zm0 4v2h8v-2H8z"/>',
  shareIcon: '<path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z"/>',
  emailIcon: '<path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z"/>',
  linkIcon: '<path d="M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z"/>',
  closeIcon: '<path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>',
  expandMoreIcon: '<path d="M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z"/>',
  expandLessIcon: '<path d="M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z"/>',
  chevronDownIcon: '<path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z"/>',
  chevronUpIcon: '<path d="M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z"/>',
  arrowDropDownIcon: '<path d="M7 10l5 5 5-5z"/>',
  arrowDropUpIcon: '<path d="M7 14l5-5 5 5z"/>',
  moreVertIcon: '<path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/>',
  plusIcon: '<path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/>',
  rssIcon: '<circle cx="6.18" cy="17.82" r="2.18"/><path d="M4 4.44v2.83c7.03 0 12.73 5.7 12.73 12.73h2.83c0-8.59-6.97-15.56-15.56-15.56zm0 5.66v2.83c3.9 0 7.07 3.17 7.07 7.07h2.83c0-5.47-4.43-9.9-9.9-9.9z"/>',
  openInNewIcon: '<path d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/>',
  bloggerIcon: '<path d="M19.5 3h-15A1.5 1.5 0 0 0 3 4.5v15A1.5 1.5 0 0 0 4.5 21h15a1.5 1.5 0 0 0 1.5-1.5v-15A1.5 1.5 0 0 0 19.5 3zM8.5 7h4a2.5 2.5 0 0 1 2.5 2.5v.5a.5.5 0 0 0 .5.5H16a2 2 0 0 1 2 2v2a3 3 0 0 1-3 3H8.5a2.5 2.5 0 0 1-2.5-2.5v-5.5A2.5 2.5 0 0 1 8.5 7zm0 3a.5.5 0 0 0-.5.5v1a.5.5 0 0 0 .5.5h3a.5.5 0 0 0 .5-.5v-1a.5.5 0 0 0-.5-.5h-3zm0 4a.5.5 0 0 0-.5.5v1a.5.5 0 0 0 .5.5h7a.5.5 0 0 0 .5-.5v-1a.5.5 0 0 0-.5-.5h-7z"/>',
  facebookIcon: '<path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.84 3.44 8.87 8 9.8V15H8v-3h2V9.5C10 7.57 11.57 6 13.5 6H16v3h-2c-.55 0-1 .45-1 1v2h3v3h-3v6.95c5.05-.5 9-4.76 9-9.95z"/>',
  twitterIcon: '<path d="M22.46 6c-.77.35-1.6.58-2.46.69.88-.53 1.56-1.37 1.88-2.38-.83.5-1.75.85-2.72 1.05C18.37 4.5 17.26 4 16 4c-2.35 0-4.27 1.92-4.27 4.29 0 .34.04.67.11.98C8.28 9.09 5.11 7.38 3 4.79c-.37.63-.58 1.37-.58 2.15 0 1.49.75 2.81 1.91 3.56-.71 0-1.37-.2-1.95-.5v.03c0 2.08 1.48 3.82 3.44 4.21a4.22 4.22 0 0 1-1.93.07 4.28 4.28 0 0 0 4 2.98 8.521 8.521 0 0 1-5.33 1.84c-.34 0-.68-.02-1.02-.06C3.44 20.29 5.7 21 8.12 21 16 21 20.33 14.46 20.33 8.79c0-.19 0-.37-.01-.56.84-.6 1.56-1.36 2.14-2.23z"/>',
  pinterestIcon: '<path d="M12 2C6.48 2 2 6.48 2 12c0 4.24 2.65 7.86 6.39 9.29-.09-.78-.17-1.98.04-2.83.18-.77 1.18-5.01 1.18-5.01s-.3-.6-.3-1.49c0-1.4.81-2.44 1.82-2.44.86 0 1.27.64 1.27 1.42 0 .86-.55 2.15-.83 3.35-.24 1 .5 1.82 1.48 1.82 1.78 0 3.15-1.88 3.15-4.58 0-2.4-1.72-4.07-4.18-4.07-2.85 0-4.52 2.14-4.52 4.35 0 .86.33 1.78.74 2.29.08.1.09.19.07.29-.08.31-.24 1-.28 1.14-.04.18-.14.22-.33.13-1.25-.58-2.03-2.4-2.03-3.87 0-3.15 2.29-6.04 6.6-6.04 3.47 0 6.16 2.47 6.16 5.77 0 3.44-2.17 6.21-5.18 6.21-1.01 0-1.96-.53-2.29-1.15l-.62 2.38c-.23.87-.83 1.96-1.24 2.62.93.29 1.93.44 2.96.44 5.52 0 10-4.48 10-10S17.52 2 12 2z"/>'
});
function renderBuiltinIcon(id, data) {
  if (!Object.hasOwn(builtinIconPaths, id)) return null;
  const options = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  const className = typeof options.iconClass === 'string' ? options.iconClass : '';
  const safeClasses = className.split(/\s+/).filter(token => /^[a-zA-Z0-9_-]+$/.test(token)).join(' ');
  const cls = escapeHtml(['svg-icon-24', safeClasses].filter(Boolean).join(' '));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}" viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">${builtinIconPaths[id]}</svg>`;
  return options.button === true ? `<button type="button" class="${cls}" aria-label="${escapeHtml(id)}">${svg}</button>` : svg;
}
// Fallbacks for platform-provided base widget markup absent from exported XML.
// This does not execute scripts or contact Blogger. Unknown platform methods
// are skipped with diagnostics rather than aborting the whole page.
function renderPlatformInherited(id, scope, context) {
  if (!['image','title','description','main','defaultAdUnit','inlineAd','headerByline','postLabels','widgetNotAvailableInPreview'].includes(id)) throw new Error(`Missing inherited Blogger includable: super.${id} (no platform fallback available)`);
  context.diagnostics?.push(`Blogger platform includable fallback: super.${id}`);
  const widget = scope.this || scope.data || scope.widget || {};
  const safe = value => escapeHtml(value ?? '');
  if (id === 'title') return widget.title ? `<h2 class="title">${safe(widget.title)}</h2>` : '';
  if (id === 'description') return widget.description ? `<p>${safe(widget.description)}</p>` : '';
  if (id === 'image') {
    const url = widget.image?.url || widget.imageUrl || widget.image?.src;
    return typeof url === 'string' && /^(https?:|data:image\/)/.test(url) ? `<img class="header-image" src="${safe(url)}" alt="${safe(widget.title)}">` : '';
  }
  if (['defaultAdUnit','inlineAd','widgetNotAvailableInPreview'].includes(id)) return context.showAdPlaceholders ? '<div class="bls-ad-placeholder" role="note">Ad placeholder (disabled)</div>' : '';
  if (id === 'headerByline' || id === 'postLabels') return '';
  if (id === 'main') {
    const title = widget.title ? `<h2 class="title">${safe(widget.title)}</h2>` : '';
    const items = Array.isArray(widget.posts) ? widget.posts : Array.isArray(widget.items) ? widget.items : Array.isArray(scope.posts) ? scope.posts : [];
    return title + items.map(item => `<article class="post"><h3><a href="${safe(item.url || '#')}">${safe(item.title || item.name)}</a></h3><p>${safe(item.summary || item.snippet || '')}</p></article>`).join('');
  }
  return '';
}
// Preview policy: keep theme presentation code, never embed known advertising or analytics endpoints.
const trackingHost = /(?:^|\.)(?:googlesyndication\.com|doubleclick\.net|google-analytics\.com|googletagmanager\.com|googleadservices\.com|adservice\.google\.com|facebook\.net|connect\.facebook\.net)$/i;
function blockedResource(value) {
  try { const url = new URL(String(value), 'https://preview.invalid'); return trackingHost.test(url.hostname); }
  catch { return false; }
}
// The preview is served over http://127.0.0.1, so Blogger's protocol-relative URLs
// (`//resources.blogblog.com/...`) would resolve to http and be blocked. Use https.
export function fixProtocolRelative(css) {
  return String(css).replace(/url\(\s*(["']?)\/\/(?!\/)/gi, 'url($1https://');
}
function skinSource(node, source) {
  // Blogger also documents a literal <style> inside b:skin. XML parsers
  // expose that as a child node, not as the text of b:skin.
  return (node.children || []).map(child => {
    if (child.type !== 'element') return child.value ?? '';
    if (child.name.toLowerCase() === 'style') return skinSource(child, source);
    if (child.name === 'b:variable') return source.slice(child.start,child.end).replace(/^<b:/,'<').replace(/<\/b:variable>/i,'</variable>');
    if (/^(?:variable|group)$/i.test(child.name)) return source.slice(child.start,child.end);
    return '';
  }).join('');
}
function skinCompiler(css, direction = 'ltr') {
  // Blogger resolves startSide/endSide from the blog language direction: left/right for LTR, right/left for RTL.
  const rtl = String(direction).toLowerCase() === 'rtl';
  const startSide = rtl ? 'right' : 'left';
  const endSide = rtl ? 'left' : 'right';
  // Blogger's skin is a small declarative stylesheet language, not plain CSS.
  // Group and Variable declarations must be removed before handing it to a browser.
  const variables = new Map();
  for (const match of css.matchAll(/<(?:b:)?Variable\b([^>]*?)\/?>/gi)) {
    const attrs = Object.fromEntries([...match[1].matchAll(/([\w.-]+)\s*=\s*(["'])([\s\S]*?)\2/g)].map(x => [x[1], x[3]]));
    if (attrs.name) variables.set(attrs.name, { value: attrs.value ?? attrs.default ?? '', attrs });
  }
  const resolve = (name, seen = new Set()) => {
    if (name === 'startSide') return startSide;
    if (name === 'endSide') return endSide;
    if (seen.has(name) || seen.size >= 64) return null;
    seen.add(name);
    if (variables.has(name)) { const variable = variables.get(name); return substitute(variable.value, seen, variable.attrs); }
    const derived = name.match(/^(.*)\.(red|green|blue|transparent|size|family)$/);
    if (!derived) return null;
    const parent = resolve(derived[1], new Set(seen));
    if (!parent) return null;
    if (['size','family'].includes(derived[2])) {
      const font = parent.match(/(?:^|\s)(\d+(?:\.\d+)?(?:px|pt|em|rem|%))(?:\s*\/\s*[^\s]+)?\s+(.+)$/);
      if (derived[2] === 'size') return font?.[1] ?? null;
      return font?.[2]?.trim() || null;
    }
    let rgb;
    const hex = parent.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
    if (hex) {
      let h = hex[1]; if (h.length === 3) h = [...h].map(c => c+c).join('');
      rgb = [0,2,4].map(i => parseInt(h.slice(i,i+2),16));
    } else {
      const match = parent.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
      if (match) rgb = match.slice(1,4).map(Number);
    }
    if (derived[2] === 'transparent') return rgb ? `rgba(${rgb.join(', ')}, 0)` : 'transparent';
    return rgb ? String(rgb[['red','green','blue'].indexOf(derived[2])]) : null;
  };
  // Inside a Variable's own value/default, `$(color)`, `$(size)`, `$(family)` ... refer to that
  // Variable's sibling attributes (e.g. `color="$(body.background.color)"`), not to another variable.
  const localReserved = new Set(['name', 'value', 'default', 'description', 'type']);
  function substitute(value, seen = new Set(), local = null) {
    const expanded = String(value).replace(/\$\(([^()]+)\)/g, (whole, expression) => {
      const name = expression.trim();
      if (local && !localReserved.has(name) && Object.hasOwn(local, name)) {
        const own = substitute(local[name], new Set(seen));
        if (!own.includes('$(')) return own;
      }
      const direct = resolve(name, new Set(seen));
      if (direct !== null) return direct;
      // Numeric expressions in Blogger skins are converted to CSS calc().
      // This retains the original math without executing arbitrary JavaScript.
      if (/^[\w.\s+*\/\-\d%]+$/.test(name) && /[+*\/]|\s-\s/.test(name)) {
        let unresolved = false;
        const replaced = name.replace(/\b[a-zA-Z_][\w.]*\b/g, token => {
          if (/^(px|em|rem|pt|vh|vw)$/.test(token)) return token;
          const value = resolve(token, new Set(seen));
          if (value === null || !/^-?\d+(?:\.\d+)?(?:px|em|rem|pt|%|vh|vw)?$/.test(value.trim())) { unresolved = true; return token; }
          return value;
        });
        if (!unresolved) return `calc(${replaced})`;
      }
      return whole;
    });
    // Blogger also documents the legacy bare $name syntax. Preserve quoted
    // literals, URL tokens and comments instead of replacing ordinary text.
    return expanded.replace(/\/\*[\s\S]*?\*\/|url\(\s*(?:["'][^"']*["']|[^)]*)\)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\$([a-zA-Z_][\w.-]*)/gi,
      (whole, name) => name ? resolve(name, new Set(seen)) ?? whole : whole);

  }
  return {
    render: () => fixProtocolRelative(substitute(css.replace(/<\/?(?:b:)?Variable\b[^>]*?\/?>/gi, '')
    .replace(/<\/?(?:b:)?Group\b[^>]*>/gi, '')
    .replace(/<\/?b:skin\b[^>]*>/gi, ''))
    .replace(/\$(startSide|endSide)\b/g, (_, key) => key === 'startSide' ? startSide : endSide)),
    values: () => Object.fromEntries(Array.from(variables, ([name, definition]) =>
      [name.replace(/\./g,'_'),resolve(name) ?? definition.value]))
  };
}

// Blogger layout sections and widgets create actual DOM containers. Their IDs and
// classes are CSS hooks, not merely editor metadata. Preserve these hooks when
// rendering full layout widgets, while retaining simplified fixture compatibility.
function layoutContainer(tag, attrs, inner) {
  const attributes = Object.entries(attrs).filter(([,value]) => value !== undefined && value !== null && value !== '')
    .map(([name,value]) => ` ${name}="${escapeHtml(value)}"`).join('');
  return `<${tag}${attributes}>${inner}</${tag}>`;
}
function widgetContainer(node, inner, context, extra = {}) {
  if (!context.layoutDom) return inner;
  if (!node.attributes.type) return inner;
  const type = node.attributes.type;
  const { class: extraClass, id: extraId, ...otherAttributes } = extra;
  const id = extraId || node.attributes.id || '';
  const classes = ['widget', type, ...(node.attributes.class || '').split(/\s+/).filter(Boolean), ...String(extraClass || '').split(/\s+/).filter(Boolean)];
  return layoutContainer('div', { id, class: classes.join(' '), ...otherAttributes }, inner);
}
// English defaults for Blogger's built-in message catalogue (approximate wording).
const builtinMessages = Object.freeze({ poweredByBlogger: 'Powered by Blogger', postAComment: 'Post a Comment', numberOfComments: '{numComments} comments', adsGoHere: 'Advertisement', templateImagesBy: 'Images by', templateImagesByLink: 'Images by', authorSaid: '{authorName} said...', authorSaidWithLink: '{authorName} said...', home: 'Home', olderPosts: 'Older Posts', newerPosts: 'Newer Posts', readMore: 'Read more', search: 'Search', searchThisBlog: 'Search This Blog', labels: 'Labels', archive: 'Blog Archive', followers: 'Followers', share: 'Share', postedBy: 'Posted by', loading: 'Loading...', noResults: 'No results found', showAll: 'Show all', reportAbuse: 'Report Abuse', subscribeTo: 'Subscribe to', popularPosts: 'Popular Posts', pages: 'Pages', menu: 'Menu', close: 'Close', translate: 'Translate', more: 'More', moreLabel: 'More', previousPost: 'Previous Post', nextPost: 'Next Post' });
// Blogger's platform `extendableItems` renders a list through a named includable (usually
// `super.list` / `super.flat`, resolved relative to the *caller's* layer) and adds show-more
// controls. Locally the items are rendered in full: there is no hosted JavaScript to expand them.
function renderExtendableItems(node, scope, context) {
  const options = node.attributes.data ? evaluate(node.attributes.data, scope) : undefined;
  const markup = String(options?.itemsMarkup || '');
  const inherited = markup.startsWith('super.');
  const id = inherited ? markup.slice(6) : markup;
  const layers = context.includeLayers || [];
  let target;
  for (let layer = (inherited ? context.currentIncludeLayer - 1 : layers.length - 1); layer >= 0; layer--) {
    if (layers[layer]?.has(id)) { target = { node: layers[layer].get(id), layer }; break; }
  }
  if (!target) throw new Error(`Missing b:includable: ${markup || 'itemsMarkup'} (requested by extendableItems)`);
  const items = Array.isArray(options?.items) ? options.items : [];
  const inner = renderNodes(target.node.children, { ...scope, items, itemSet: options?.itemSet, buttonClass: options?.buttonClass, [target.node.attributes.var || 'data']: scope[target.node.attributes.var || 'data'] }, { ...context, depth: context.depth + 1, currentIncludeLayer: target.layer });
  return `<div class="extendable-items">${inner}</div>`;
}
// Blogger's legacy XML writer sometimes splits a structural DIV's opening
// tag around data: and b:if nodes, and escapes the matching closing tag.
// Recognize paired, standalone authored group boundaries only. This is not a
// general HTML unescape: no styles, URLs, events, scripts or arbitrary markup.
function escapedDivPairs(nodes, scope, context) {
  const result = new Map(), opens = [];
  if (context.rawText || context.inertScript || context.literalText || context.widgetType === 'HTML') return result;
  const plain = node => {
    if (node.type === 'text' && !node.cdata && /^[\p{L}\p{N}_\-\s]*$/u.test(node.value)) return node.value;
    if (node.type === 'element' && node.name.startsWith('data:')) {
      const value=String(evaluate(node.name,scope) ?? '');
      return /^[\p{L}\p{N}_\-\s]*$/u.test(value) ? value : null;
    }
    if (node.type === 'element' && node.name === 'b:if') {
      const branches=[{cond:node.attributes.cond,nodes:[]}];
      for (const child of node.children) {
        if (child.type==='element' && ['b:elseif','b:else'].includes(child.name)) branches.push({cond:child.name==='b:else'?null:child.attributes.cond,nodes:[...child.children]});
        else branches.at(-1).nodes.push(child);
      }
      const chosen=branches.find(branch=>branch.cond===null || isTruthy(evaluate(branch.cond || '',scope)));
      const values=chosen?chosen.nodes.map(plain):[];
      return values.includes(null)?null:values.join('');
    }
    return null;
  };
  for (let i=0; i<nodes.length; i++) {
    const n=nodes[i]; if(n.type!=='text'||n.cdata) continue;
    if (/^\s*<\/div>\s*$/i.test(n.value) && opens.length) {
      const open=opens.pop();
      if (!nodes.slice(open.end+1,i).some(child=>child.type==='element')) continue;
      result.set(open.start,open.text);
      for(let k=open.start+1;k<=open.end;k++) result.set(k,'');
      result.set(i,n.value);
      continue;
    }
    if(!/^\s*<div\s+/i.test(n.value))continue;
    let text=n.value, end=i;
    // The dynamic pieces are limited to class/id token text, and the final
    // authored suffix must be precisely the closing quote and tag delimiter.
    if(!text.includes('>')) for(let k=i+1;k<Math.min(nodes.length,i+20);k++){
      const next=nodes[k];
      if(next.type==='text' && !next.cdata && /^[\p{L}\p{N}_\-\s]*['"]\s*>\s*$/u.test(next.value)){text+=next.value;end=k;break;}
      const value=plain(next);if(value===null||text.length+value.length>512)break;
      text+=value;
    }
    if(/^\s*<div(?:\s+(?:id|class)\s*=\s*(?:"[\p{L}\p{N}_\-\s]*"|'[\p{L}\p{N}_\-\s]*'))+\s*>\s*$/iu.test(text)){
      opens.push({start:i,end,text});i=end;
    }
  }
  return result;
}
function renderNodes(nodes, scope, context) {
  // Older HTML widgets may encode an authored numeric JS configuration assignment
  // as text around data:content to survive Blogger's XML writer. Only accept a
  // bounded numeric literal; content must never become arbitrary executable code.
  if (context.widgetType === 'HTML' && !context.rawText) {
    const meaningful = nodes.filter(n => n.type !== 'text' || n.value.trim());
    if (meaningful.length === 3 && meaningful[0].type === 'text' && meaningful[1].name === 'data:content' && meaningful[2].type === 'text') {
      const prefix = /^\s*<script(?:\s+type=['"]text\/javascript['"])?\s*>\s*(?:\/\/<!\[CDATA\[\s*)?(var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*$/.exec(meaningful[0].value);
      const suffix = /^\s*;\s*(?:\/\/\]\]>\s*)?<\/script>\s*$/.test(meaningful[2].value);
      const value = String(scope.content ?? '').trim();
      if (prefix && suffix && /^-?\d{1,9}(?:\.\d{1,6})?$/.test(value)) return '<script>'+prefix[1]+' '+prefix[2]+' = '+Number(value)+';</script>';
    }
  }
  const escapedPairs = escapedDivPairs(nodes, scope, context);
  return nodes.map((node, index) => {
    try { if (escapedPairs.has(index)) return escapedPairs.get(index); if (sink && node.type === 'element') sink.node = node; return renderNode(node, scope, context); }
    catch (error) {
      if (sink && !error.templateLocation) { sink.report(error, {}, node); return ''; }
      if (!error.templateLocation && node.type === 'element') {
        const before = context.source.slice(0, node.start);
        error.templateLocation = {
          element: node.name,
          line: before.split('\n').length,
          column: before.length - before.lastIndexOf('\n'),
          offset: node.start
        };
      }
      throw error;
    }
  }).join('');
}
// `<b:class name='x'/>` is literal, `<b:class expr:name='data:x'/>` is evaluated.
// A value that itself starts with `data:` is evaluated too (earlier alpha behaviour).
const htmlBooleans = new Set('allowfullscreen async autofocus autoplay checked controls default defer disabled formnovalidate hidden inert ismap loop multiple muted nomodule novalidate open playsinline readonly required reversed selected'.split(' '));
function protocolRelative(name, value) {
  return /^(?:src|srcset|href|poster|data-src)$/i.test(name) && typeof value === 'string' && /^\/\/[^/]/.test(value) ? 'https:' + value : value;
}
function directiveValue(child, key, scope) {
  if (child.attributes[`expr:${key}`] !== undefined) return evaluate(child.attributes[`expr:${key}`], scope);
  const raw = child.attributes[key] ?? '';
  return /^\s*(?:data:|['"])/.test(raw) ? evaluate(raw, scope) : raw;
}
function applyDirective(child, scope, attributes) {
  if (child.name === 'b:attr') {
    // An inactive directive is never validated. Literal event attributes in authored templates
    // behave like literal HTML events in the sandboxed preview; dynamic event names stay blocked.
    if (child.attributes.cond && !isTruthy(evaluate(child.attributes.cond, scope))) return;
    const name = child.attributes['expr:name'] === undefined ? child.attributes.name : evaluate(child.attributes['expr:name'], scope);
    if (typeof name !== 'string' || !/^[a-zA-Z_:][\w:.-]*$/.test(name) || (/^on/i.test(name) && (child.attributes['expr:name'] !== undefined || child.attributes['expr:value'] !== undefined || /^\s*data:/.test(child.attributes.value || ''))) || name === '__proto__' || name === 'constructor') throw new Error('Invalid b:attr name');
    const value = directiveValue(child, 'value', scope);
    if (value !== undefined && value !== null && value !== false) {
      attributes[name] = String(value);
      delete attributes['expr:' + name];
    }
  } else {
    if (child.attributes.cond && !isTruthy(evaluate(child.attributes.cond, scope))) return;
    const value = directiveValue(child, 'name', scope);
    if (value !== undefined && value !== null && value !== false) attributes.class = [attributes.class, String(value)].filter(Boolean).join(' ');
  }
}
// LinkList targets can contain icons in Blogger themes. Serialize only inert SVG
// geometry rather than unescaping arbitrary target strings or enabling SVG scripts.
const svgShapes = new Map([
  ['svg', 'svg'], ['path', 'path'], ['g', 'g'], ['circle', 'circle'], ['rect', 'rect'],
  ['ellipse', 'ellipse'], ['line', 'line'], ['polyline', 'polyline'], ['polygon', 'polygon'],
  ['title', 'title'], ['desc', 'desc'], ['image', 'image']
]);
const svgNumbers = new Set(['width','height','x','y','x1','x2','y1','y2','cx','cy','r','rx','ry','opacity','stroke-width','stroke-opacity','fill-opacity','stroke-dasharray','stroke-dashoffset','stroke-miterlimit','points']);
function inertLinkIcon(value, captionOptions) {
  if (value.length > 16000 || !/^\s*<svg\b/i.test(value)) return null;
  try {
    const parts = parseXml(value).children.filter(n => n.type !== 'text' || n.value.trim());
    if (parts[0]?.name?.toLowerCase() !== 'svg' || parts.slice(1).some(n => n.type !== 'text')) return null;
    let count = 0;
    let scoped = false;
    const iconId = createHash('sha256').update(value).digest('hex').slice(0,20);
    const iconSelector = 'svg[data-bls-link-icon="' + iconId + '"]';
    const safeStyle = node => {
      if (node.children.some(n=>n.type !== 'text')) throw new Error('Unsupported SVG style node');
      const raw = node.children.map(n=>n.value).join('');
      if (raw.length > 1500) throw new Error('SVG style too large');
      const rules = raw.match(/[^{}]+\{[^{}]*\}/g) || [];
      if (rules.join('').trim() !== raw.trim()) throw new Error('Invalid SVG style rules');
      return rules.map(rule=>{
        const [, prefix, selector, body] = /^\s*(?:(\.dark_mode|\.dark)\s+)?(\.[a-zA-Z_][\w-]{0,63})\s*\{([^{}]*)\}$/.exec(rule) || [];
        if (!selector) throw new Error('Unsupported SVG style selector');
        const declarations = body.split(';').map(v=>v.trim()).filter(Boolean);
        if (!declarations.every(v=>/^(?:(?:fill|stroke)\s*:\s*(?:#[0-9a-f]{3,8}|[a-z]+)|transition\s*:\s*(?:fill|stroke)\s+\d{1,3}(?:\.\d{1,3})?m?s(?:\s+(?:linear|ease(?:-in|-out|-in-out)?))?)$/i.test(v))) {
          throw new Error('Unsupported SVG style declaration');
        }
        return (prefix ? prefix+' ' : '') + iconSelector + ' ' + selector + '{' + declarations.join(';') + '}';
      }).join('');
    };
    const walk = (node, depth = 0, textAllowed = false) => {
      if (depth > 12 || ++count > 120) throw new Error('SVG too complex');
      if (node.type === 'text' && (textAllowed || !node.value.trim())) return escapeHtml(node.value);
      if (node.type === 'element' && node.name === 'style' && depth > 0) {
        if (captionOptions) return '';
        try {const css = safeStyle(node); if (css) {scoped=true; return '<style>'+css+'</style>';}}
        catch { /* Lose unsupported paint only, not the icon geometry. */ }
        return '';
      }
      if (node.type !== 'element' || !svgShapes.has(node.name.toLowerCase())) throw new Error('Unsupported SVG content');
      const tag = svgShapes.get(node.name.toLowerCase());
      const attrs = Object.entries(node.attributes).flatMap(([name, value]) => {
        const key = name.toLowerCase(), v = value.trim();
        if (key === 'xmlns' && v === 'http://www.w3.org/2000/svg') return [' xmlns="http://www.w3.org/2000/svg"'];
        if ((key === 'viewbox' || svgNumbers.has(key)) && /^[+0-9eE.,%\s-]+$/.test(v)) return [` ${key === 'viewbox' ? 'viewBox' : key}="${v}"`];
        if (key === 'preserveaspectratio' && /^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?: (?:meet|slice))?)$/.test(v)) return [` preserveAspectRatio="${v}"`];
        if (captionOptions && key === 'id' && /^[a-zA-Z_][\w-]{0,79}$/.test(v)) return [` id="${v}"`];
        if (tag === 'image' && (key === 'href' || key === 'xlink:href')) {
          if (captionOptions && key === 'xlink:href' && Object.hasOwn(node.attributes, 'href')) return [];
          try {
            const url = new URL(v);
            if (url.protocol === 'https:' && !url.username && !url.password && !url.port && /\.(?:svg|png|jpe?g|gif|webp|avif)$/i.test(url.pathname) && !blockedResource(url.href)) {
              const aliases = captionOptions?.localImages;
              const local = aliases && Object.hasOwn(aliases, url.href) ? aliases[url.href] : '';
              const src = typeof local === 'string' && /^\/__studio\/assets\/[a-f0-9]{20}\.(?:png|svg|webp)$/.test(local) ? local : url.href;
              return [` href="${escapeHtml(src)}"`];
            }
          } catch { /* no unsafe or malformed image URL */ }
          return [];
        }
        if (key === 'd' && /^[MmZzLlHhVvCcSsQqTtAa0-9eE.,+\s-]+$/.test(v)) return [` d="${v}"`];
        if (['fill','stroke'].includes(key) && /^(?:#[0-9a-fA-F]{3,8}|[a-zA-Z]+|var\(--[A-Za-z_][A-Za-z0-9_-]{0,63}(?:\s*,\s*(?:#[0-9a-fA-F]{3,8}|[A-Za-z]+))?\))$/.test(v)) return [` ${key}="${v}"`];
        if (['fill-rule','clip-rule','stroke-linecap','stroke-linejoin','vector-effect','aria-hidden','focusable','role'].includes(key) && /^[a-z-]+$/.test(v)) return [` ${key}="${v}"`];
        if (key === 'aria-label' || key === 'class') return [` ${key}="${escapeHtml(v)}"`];
        return [];
      }).join('');
      const inside = node.children.map(child => walk(child, depth+1, tag === 'title' || tag === 'desc')).join('');
      const scope = depth === 0 && scoped ? ' data-bls-link-icon="' + iconId + '"' : '';
      return `<${tag}${attrs}${scope}>${inside}</${tag}>`;
    };
    return walk(parts[0]) + parts.slice(1).map(n => escapeHtml(n.value)).join('');
  } catch { return null; }
}


// Image widget captions may be rich text. Don't unescape unrelated Blogger data
// or pass raw caption text into the document as HTML.
const captionTags = new Set('a b br code div em i p small span strong sub sup u wbr'.split(' '));
function captionMarkup(value, localImages) {
  if (value.length > 24000 || !/<[a-z]/i.test(value)) return escapeHtml(value);
  try {
    const nodes = parseXml(value).children;
    let count = 0;
    const walk = (node, depth = 0, insideAnchor = false) => {
      if (depth > 18 || ++count > 300) throw new Error('Caption too complex');
      if (node.type === 'text') return escapeHtml(node.value);
      if (node.type !== 'element') return '';
      const tag = node.name.toLowerCase();
      if (tag === 'svg') return inertLinkIcon(value.slice(node.start, node.end), {localImages}) || '';
      if (!captionTags.has(tag) || (tag === 'a' && insideAnchor)) return '';
      const attrs = Object.entries(node.attributes).flatMap(([name, val]) => {
        const key = name.toLowerCase();
        if (key === 'id' && /^[a-zA-Z_][\w-]{0,79}$/.test(val)) return [` id="${val}"`];
        if (['class', 'title', 'aria-label', 'data-id'].includes(key)) return [` ${key}="${escapeHtml(val)}"`];
        if (tag === 'a' && key === 'href' && !/[\\\u0000-\u0020]/.test(val)) {
          if (/^(?:\/(?!\/)|#)/.test(val)) return [` href="${escapeHtml(val)}"`];
          try {
            const url = new URL(val);
            if (url.protocol === 'https:' && !url.username && !url.password && !blockedResource(url.href)) return [` href="${escapeHtml(url.href)}"`];
          } catch { /* no unsafe or malformed URL */ }
        }
        if (tag === 'a' && key === 'target' && val === '_blank') return [' target="_blank" rel="noopener noreferrer"'];
        return [];
      }).join('');
      if (tag === 'br' || tag === 'wbr') return `<${tag}${attrs}>`;
      const children = node.children.map(child => walk(child, depth+1, insideAnchor || tag === 'a')).join('');
      return `<${tag}${attrs}>${children}</${tag}>`;
    };
    return nodes.map(node => walk(node)).join('');
  } catch { return escapeHtml(value); }
}

function restoreEscapedHeadMetadata(html) {
  // Blogger themes can build escaped metadata across includes. Only decode a single inert
  // meta tag in head content, never a script/comment or markup from ordinary body text.
  const token = /<!--[\s\S]*?(?:-->|$)|<(script|style|title|textarea)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|&lt;meta\s+[^<]{1,4096}?\/&gt;/gi;
  return html.replace(token, source => {
    if (!source.startsWith('&lt;')) return source;
    try {
      const xml = '<' + source.slice(4, -4) + '>';
      const { children } = parseXml(xml);
      if (children.length !== 1 || children[0].name !== 'meta') return source;
      const attributes = children[0].attributes;
      const keys = Object.keys(attributes);
      if (!keys.every(key => ['name', 'property', 'content', 'itemprop'].includes(key))) return source;
      if (!Object.hasOwn(attributes, 'content') || !['name','property','itemprop'].some(key => attributes[key])) return source;
      const rendered = Object.entries(attributes).map(([key, value]) => ` ${key}="${escapeHtml(value)}"`).join('');
      return `<meta${rendered}>`;
    } catch { return source; }
  });
}

function reportScriptPolicy(outcome,node,context,source) {
  if (!context.inertScript && !context.scriptText && !context.rawText && context.onScriptPolicy) {
    context.onScriptPolicy(outcome, () => locate(context.source,node),source);
  }
}

function renderNode(node, scope, context) {
  if (node.type === 'raw' && /^<\?xml(?:\s|\?)/i.test(node.value)) return ''; // XML declaration is not part of HTML output
  if (node.type === 'raw') return node.value;
  // Entities in ordinary template text were decoded by the parser, so they must be
  // escaped again; otherwise `&lt;b&gt;` would become real markup. CDATA and
  // script/style bodies are intentionally emitted as-is (Blogger does the same).
  // Blogger idiom: `&lt;!--` ... `--&gt;` and `&lt;/head&gt;` in template text are emitted as real markup
  // (templates use it to hide a `</head>` from Blogger's own head injection). Only these exact tokens.
  if (node.type === 'text' && /^\s*(?:<!--|-->|--><\/head>|<head>|<\/head>|<\/body>|<\/?textarea\b[^<>]*>)\s*$/.test(node.value)) return node.value;
  if (node.type === 'text') {
    const text = !context.rawText && node.start === 0 ? node.value.replace(/^\uFEFF/, '') : node.value;
    // Blogger-exported navigation controls may double-encode isolated glyphs.
    // Decode only these passive punctuation tokens, never a whole HTML fragment
    // or prose (which may deliberately show a literal entity).
    if (!node.cdata && !context.rawText && /^\s*&(?:lsaquo|rsaquo|laquo|raquo|larr|rarr|uarr|darr|bull|middot|ndash|mdash);\s*$/.test(text)) return text;
    return node.cdata || context.rawText ? text : text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  if (node.type !== 'element') return renderNodes(node.children, scope, context);
  // Never execute or embed remote advertising, analytics or tracking code in preview.
  if (node.name === 'b:template-script') {
    reportScriptPolicy('blogger-hosted', node, context);
    return ''; // Blogger-hosted runtime unavailable locally.
  }
  if (node.name.toLowerCase() === 'script') {
    const attribute = name => Object.keys(node.attributes).find(key => key.toLowerCase() === name);
    const srcExpr = attribute('expr:src');
    const src = node.attributes[attribute('src')] || (srcExpr ? evaluate(node.attributes[srcExpr], scope) : '');
    // Permit explicit same-server Blogger JSONP feeds, not arbitrary script URLs.
    const localFeed = typeof src === 'string' && /^\/feeds\/posts\/(?:default|summary)(?:\/-\/[^?#\s]*)?\?[^#\s]+$/.test(src)
      && !src.includes('\\') && new URL(src, 'http://localhost').pathname.startsWith('/feeds/posts/')
      && new URLSearchParams(src.slice(src.indexOf('?') + 1)).get('alt') === 'json-in-script';
    // Match only the official, full jQuery 3.x core. Preview uses one audited
    // local 3.7.0 build; the exported source keeps the original requested version.
    const bundledSource = bundledVendorAsset(src,'application/javascript');
    const defaultAllowed = bundledSource || /^https:\/\/www\.gstatic\.com\/external_hosted\/clipboardjs\//.test(src);
    const translateAllowed = context.allowTranslate && /^https:\/\/(?:translate\.google\.com\/translate_a\/|translate\.googleapis\.com\/|www\.gstatic\.com\/_\/translate_http\/)/i.test(src);
    const cdnAllowed = context.allowCdnScripts && /^https:\/\/(?:cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|unpkg\.com|code\.jquery\.com|ajax\.googleapis\.com)\//i.test(src);
    if (src && !localFeed && (blockedResource(src) || (!defaultAllowed && !translateAllowed && !cdnAllowed))) {
      reportScriptPolicy('omitted', node, context, src);
      return '';
    }
    const code = renderNodes(node.children, scope, { ...context, rawText: true, scriptText: true, collectDirectives: undefined });
    // Google's hosted threaded-comment bootstrap relies on platform-owned
    // arguments and scripts. The local preview renders local comments and a
    // hosted-form notice instead; do not emit invalid or misleading JS.
    const commentSlots = new Set(node.children.filter(child => child.type === 'element' && child.name.startsWith('data:')).map(child => child.name.split('.').at(-1)));
    const legacyHostedComments = ['commentJso', 'commentMsgs', 'commentConfig'].every(name => commentSlots.has(name))
      && /\b(?:window\.)?goog\.comments(?:\.render|\.loadQueue)\b/.test(code);
    if (legacyHostedComments || /^\s*blogger\.widgets\.blog\.initThreadedComments\([\s\S]*\)\s*;?\s*$/.test(code)) {
      reportScriptPolicy('blogger-hosted', node, context);
      return '';
    }
    // Drop tracker/ad bootstrap calls only. Matching bare words would also hit large application
    // bundles that merely mention `.adsbygoogle` in a CSS selector or name a function `ga`.
    if (/\b(?:gtag\s*\(\s*['"`]|dataLayer\.push\s*\(|fbq\s*\(\s*['"`]|ga\s*\(\s*['"`](?:create|send|set)|(?:window\.)?adsbygoogle\s*(?:=\s*window\.adsbygoogle|\)\s*\.push|\.push\s*\())/.test(code)) {
      reportScriptPolicy('omitted', node, context);
      return '';
    }
    // Keep the script's own attributes (type="application/json", id, data-*, ...): templates read their
    // JSON data blocks by id and rely on `type` to keep them from running as code.
    let scriptType;
    const kept = Object.entries(node.attributes).map(([key, raw]) => {
      const name = key.startsWith('expr:') ? key.slice(5) : key;
      if (/^on/i.test(name) || /^(?:src|xmlns)/i.test(name) || name === 'async' && !src || bundledSource && name.toLowerCase() === 'integrity') return '';
      const value = key.startsWith('expr:') ? evaluate(raw, scope) : raw;
      if (name.toLowerCase() === 'type' && scriptType === undefined && value != null && value !== false) scriptType = String(value);
      return value === undefined || value === null || value === false ? '' : ` ${name}="${escapeHtml(String(value))}"`;
    }).join('');
    if (src) {
      const localSrc = bundledSource || src;
      reportScriptPolicy(localFeed ? 'local-feed' : localSrc !== src ? 'bundled' : 'requires-network', node, context);
      return `<script src="${escapeHtml(localSrc)}"${kept}></script>`;
    }
    if (!context.inertScript && !context.scriptText && !context.rawText && context.onInlineScript) {
      context.onInlineScript(code, scriptType, () => locate(context.source, node));
    }
    return `<script${kept}>${code.replace(/<\/script/gi, '<\\/script')}</script>`;
  }
  if (node.name === 'noscript') return '';
  if (node.name === 'ins' && /(?:^|\s)adsbygoogle(?:\s|$)/.test(node.attributes.class || '')) return context.showAdPlaceholders ? adPlaceholder({attributes:{id:'AdSense'},name:'b:widget'}, context) : '';
  if (node.name === 'data:blog.feedLinks' && context.headSlots && !context.rawText) { context.headSlots.feeds = true; return ''; }
  if (node.name.startsWith('data:')) {
    const value = evaluate(node.name, scope);
    // These members already produce quoted-string-safe JavaScript/JSON escapes.
    // HTML escaping inside a raw <script> would turn " into \&quot; literally.
    // Only use this path for the explicit, safe members, not ordinary data.
    if (context.scriptText && /\.(?:jsEscaped|jsonEscaped)$/.test(node.name)) return String(value ?? '');
    if (!context.rawText && (/\.target$/.test(node.name) || node.name === 'data:link.name') && typeof value === 'string') {
      const icon = inertLinkIcon(value);
      if (icon) return icon;
    }
    if (!context.rawText && !context.captionTextOnly && context.widgetType === 'Image' && node.name === 'data:caption' && typeof value === 'string') {
      return captionMarkup(value, context.localCaptionImages);
    }
    // Post and widget bodies are HTML in Blogger and are emitted unescaped. Because the
    // preview runs local mock data, they pass through a conservative sanitizer first.
    if (/(?:^data:|\.)(?:body|content|notification)$/.test(node.name) && typeof value === 'string') return sanitizeHtml(value);
    return escapeHtml(value);
  }
  if (node.name === 'b:loop') {
    const raw = evaluate(node.attributes.values || '', scope);
    let items = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && !(raw instanceof String) && (Object.getPrototypeOf(raw) === Object.prototype || Object.getPrototypeOf(raw) === null) ? Object.values(raw) : null;
    if (!items) return '';
    const revAttr = node.attributes['expr:reverse'] !== undefined ? evaluate(node.attributes['expr:reverse'], scope) : node.attributes.reverse;
    if (revAttr === true || /^(?:true|yes|1)$/i.test(String(revAttr ?? ''))) items = [...items].reverse();
    return items.map((item, index) => renderNodes(node.children, { ...scope, [node.attributes.var || 'item']: item, ...(node.attributes.index ? { [node.attributes.index]: index } : {}), loopIndex: index }, context)).join('');
  }
  if (node.name === 'b:if') {
    const branches = [{ cond: node.attributes.cond, nodes: [] }];
    for (const child of node.children) {
      if (child.type === 'element' && (child.name === 'b:elseif' || child.name === 'b:else')) {
        branches.push({ cond: child.name === 'b:else' ? null : child.attributes.cond, nodes: [...child.children] });
      } else branches.at(-1).nodes.push(child);
    }
    const chosen = branches.find(branch => branch.cond === null || isTruthy(evaluate(branch.cond || '', scope)));
    return chosen ? renderNodes(chosen.nodes, scope, context) : '';
  }
  if (node.name === 'b:with') {
    const key = node.attributes.var;
    if (!key) throw new Error('b:with requires var');
    return renderNodes(node.children, { ...scope, [key]: evaluate(node.attributes.value || '', scope) }, context);
  }
  if (node.name === 'b:eval') {
    const expression = node.attributes.expr || '';
    const evaluated = context.scriptText ? evaluate(expression, scope, {scriptString:true}) : null;
    const value = context.scriptText ? evaluated?.value : evaluate(expression, scope);
    // A computed terminal .jsonEscaped/.jsEscaped is a string fragment, just
    // like a direct data:x.jsonEscaped tag. Converting its escaped quotes into
    // HTML entities corrupts script/JSON strings, where entities are literal.
    // Revalidate and re-encode the fragment before emitting so an arbitrary
    // object property with that name cannot introduce a raw string delimiter.
    if (context.scriptText && evaluated?.scriptStringEscape && typeof value === 'string') {
      try {
        const decoded = JSON.parse('"'+value+'"');
        return JSON.stringify(decoded).slice(1,-1).replace(/[<>&'`$\u2028\u2029]/g, char => '\\u' + char.charCodeAt(0).toString(16).padStart(4,'0'));
      } catch { /* A non-string-escape value falls back to ordinary rendering. */ }
    }
    const proto = value && typeof value === 'object' ? Object.getPrototypeOf(value) : undefined;
    if (context.scriptText && (Array.isArray(value) || proto === Object.prototype || proto === null)) {
      // Keep collections typed in script expressions and escape HTML-sensitive code points before serialization.
      return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
    }
    // Some Blogger LinkList themes generate a list's opening/closing
    // structure with b:eval rather than fixed XML elements. Only recognize
    // inert list delimiters (no URLs, IDs, event attributes or active HTML).
    if (context.listStructure && !context.rawText && typeof value === 'string' &&
        /^(?:\s*(?:<\/(?:ul|ol|li)>|<(?:ul|ol|li)(?:\s+class=(?:'[A-Za-z0-9_ -]+'|"[A-Za-z0-9_ -]+"))?\s*>))+\s*$/i.test(value)) return value;
    return escapeHtml(value);
  }
  if (node.name === 'b:switch') {
    const value = evaluate(node.attributes.var || '', scope);
    // `b:case value='2px'` is a literal in Blogger; quoted or data: values stay expressions.
    const same = (a, b) => a === b || (a != null && b != null && typeof a !== 'object' && typeof b !== 'object' && String(a) === String(b));
    const isLabel = child => child.type === 'element' && (child.name === 'b:case' || child.name === 'b:default');
    const selectedIndex = (() => {
      const found = node.children.findIndex(child => child.name === 'b:case' && same(directiveValue(child, 'value', scope), value));
      return found >= 0 ? found : node.children.findIndex(child => child.name === 'b:default');
    })();
    if (selectedIndex < 0) return '';
    // `<b:case value='1px'/>1<b:case value='2px'/>2`: a self-closed label owns the siblings that follow it
    // up to the next label; consecutive empty labels fall through to the next non-empty body.
    let output = '';
    for (let index = selectedIndex; index < node.children.length; index++) {
      const label = node.children[index];
      if (!isLabel(label)) continue;
      let body = label.children;
      if (!body.length) {
        let end = index + 1;
        while (end < node.children.length && !isLabel(node.children[end])) end++;
        body = node.children.slice(index + 1, end);
      }
      output = renderNodes(body, scope, context);
      if (label.children.length || output.trim() !== '' || body.some(child => child.type === 'element')) break;
    }
    return output;
  }
  if (node.name === 'b:template-skin' && !scope?.view?.isLayoutMode && !scope.legacyTemplateSkin) return '';
  if (node.name === 'b:skin' || node.name === 'b:template-skin') {
    const css = skinCompiler(skinSource(node, context.source), scope?.blog?.languageDirection).render().replace(/<\/style/gi, '<\\/style');
    return `<style>${css}</style>`;
  }
  if (node.name === 'b:attr' || node.name === 'b:class') {
    if (context.collectDirectives) applyDirective(node, scope, context.collectDirectives);
    return '';
  }
  if (node.name === 'b:param') return '';
  if (node.name === 'b:message') {
    const key = (node.attributes.name || '').replace(/^messages\./, '');
    const params = {};
    for (const child of node.children) if (child.type === 'element' && child.name === 'b:param' && child.attributes.name) params[child.attributes.name] = child.attributes['expr:value'] !== undefined ? evaluate(child.attributes['expr:value'], scope) : child.attributes.value ?? '';
    const template = scope.messages?.[key] ?? builtinMessages[key] ?? key.replace(/([a-z])([A-Z])/g, '$1 $2');
    return escapeHtml(String(template).replace(/\{(\w+)\}/g, (whole, name) => Object.hasOwn(params, name) ? String(params[name] ?? '') : whole));
  }
  // Blogger default markup is a registry of widget templates, not visible page content.
  // Do not render its includables or place them in the global include namespace.
  if (['b:defaultmarkups','b:defaultmarkup','b:comment','b:widget-settings','b:widget-setting'].includes(node.name)) return '';
  if (node.name === 'b:section') {
    // A section's `cond` hides the whole section (e.g. homepage-only widget areas).
    if (node.attributes.cond && !isTruthy(evaluate(node.attributes.cond, scope))) return '';
    const isLayout = Boolean(node.attributes.id || node.attributes.name || node.attributes.class || node.attributes.tag);
    const attributes = isLayout ? {id: node.attributes.id, class: ['section', ...(node.attributes.class || '').split(/\s+/).filter(Boolean)].join(' ')} : context.collectDirectives;
    const inner = renderNodes(node.children, scope, { ...context, layoutDom: context.layoutDom || isLayout, sectionId: node.attributes.id || context.sectionId, collectDirectives: attributes });
    // Blogger renders a section as a container with section-specific CSS hooks.
    // A section's tag may be customized by the theme (e.g. footer).
    // Blogger always emits `<div class="section" id=…>` for a section (the template's CSS counts on it);
    // an anonymous section without any identity stays transparent.
    if (!node.attributes.id && !node.attributes.class && !node.attributes.tag && !node.attributes.name) return inner;
    const tag = /^[a-z][a-z0-9-]*$/i.test(node.attributes.tag || '') ? node.attributes.tag : 'div';
    return layoutContainer(tag, attributes, inner);
  }
  if (node.name === 'b:widget') {
    if (!widgetVisible(node, scope)) return '';
    if (isAdWidget(node)) {
      const adData = { title: node.attributes.title || '', id: node.attributes.id || '', type: node.attributes.type };
      if (node.attributes.cond && !isTruthy(evaluate(node.attributes.cond, { ...scope, ...adData, data: adData }))) return '';
      return adPlaceholder(node, context);
    }
    const widgetId = node.attributes.id;
    const widgetSource = context.widgetData || scope.widgets || {};
    const widgetData = widgetId && Object.hasOwn(widgetSource, widgetId) ? widgetSource[widgetId] : {};
    // Blogger supplies widget-specific data independently of the exported XML.
    // Seed common display fields from the blog and declared widget settings,
    // while preserving explicit fixture overrides.
    const settings = {};
    for (const child of node.children) {
      if (child.name !== 'b:widget-settings') continue;
      for (const setting of child.children || []) {
        if (setting.name === 'b:widget-setting' && setting.attributes.name) {
          settings[setting.attributes.name] = (setting.children || []).map(x => x.value || '').join('').trim();
        }
      }
    }
    const type = node.attributes.type;
    const common = type === 'Header' ? {
      // Blogger's Page Header data:title is the blog title, not the
      // exported gadget label (often 'Example (Header)').
      title: scope.blog?.title ?? node.attributes.title ?? '',
      description: scope.blog?.description || '',
      imagePlacement: settings.imagePlacement || 'BEHIND',
      shrinkToFit: settings.shrinkToFit === 'true',
      sourceUrl: settings.displayUrl || settings.sourceUrl || '',
      image: settings.displayUrl || settings.sourceUrl || '',
      homeUrl: scope.blog?.homepageUrl || '/'
    } : {};
    const widget = { mobile: scope.blog?.isMobileRequest === true, ...(node.attributes.title !== undefined ? { title: node.attributes.title } : {}), ...widgetDefaults(type, scope, settings), ...common, id: widgetId, instanceId: widgetId, sectionId: context.sectionId || '', type, ...widgetData };
    // In Blogger a widget's fields are reachable as `data:title`, `data:posts`, ... while
    // `data:blog`, `data:view` and friends stay global and cannot be shadowed.
    const reserved = new Set(['blog', 'view', 'widgets', 'messages', '__proto__', 'constructor', 'prototype']);
    const exposed = Object.fromEntries(Object.entries(widget).filter(([key]) => !reserved.has(key)));
    const widgetScope = { ...scope, ...exposed, widget, posts: widgetData.posts ?? exposed.posts ?? scope.posts, data: widget };
    // The widget's own `cond` sees its fields too (`data:title contains "[Desktop]"`, `data:id`, `data:type`).
    if (node.attributes.cond && !isTruthy(evaluate(node.attributes.cond, { ...widgetScope }))) return '';
    const local = new Map();
    for (const child of node.children) {
      if (child.type !== 'element' || child.name !== 'b:includable') continue;
      const id = child.attributes.id;
      if (!id) throw new Error('b:includable requires id');
      if (local.has(id)) throw new Error(`Duplicate b:includable in widget: ${id}`);
      local.set(id, child);
    }
    // Each includable retains its inheritance layer. `super.*` starts at the
    // parent of the currently executing definition, not the widget's top layer.
    const layers = [];
    const platform = context.platformMarkups;
    if (platform) {
      layers.push(new Map(platform.get('Common') || []));
      for (const [name, definitions] of platform) if (name !== 'Common' && name.split(',').map(x => x.trim()).includes(widget.type)) layers.push(new Map(definitions));
    }
    const platformLayerCount = layers.length;
    layers.push(new Map(context.defaultMarkups.get('Common') || []));
    for (const [name, definitions] of context.defaultMarkups) {
      if (name !== 'Common' && name.split(',').map(x => x.trim()).includes(widget.type)) layers.push(new Map(definitions));
    }
    layers.push(local);
    const defaults = new Map();
    for (const layer of layers) for (const [id, definition] of layer) defaults.set(id, definition);
    const widgetContext = { ...context, widgetType: type, includables: defaults, includeLayers: layers, platformLayerCount, currentIncludeLayer: layers.length };
    // Blogger widgets invoke their main includable; ordinary child nodes are retained
    // for backwards compatibility with simplified templates.
    const ordinary = node.children.filter(child => child.name !== 'b:includable');
    if (defaults.has('main')) {
      const main = defaults.get('main');
      const layer = layers.findLastIndex(layer => layer.get('main') === main);
      const variable = main.attributes.var || 'data';
      const mainScope = { ...widgetScope, [variable]: widget };
      // Blogger's archive data tag is a collection, not widget metadata.
      if (type === 'BlogArchive' && Array.isArray(widget.data)) mainScope.data = widget.data;
      // b:class / b:attr written directly in a widget's main includable style the widget's own container.
      const containerAttributes = {};
      return widgetContainer(node, renderNodes(main.children, mainScope, { ...widgetContext, currentIncludeLayer: layer, collectDirectives: containerAttributes }), context, containerAttributes);
    }
    const attrs = {};
    const inner = renderNodes(ordinary, widgetScope, {...widgetContext, collectDirectives: attrs});
    return widgetContainer(node, inner, context, attrs);
  }
  if (node.name === 'b:includable') return '';
  if (node.name === 'b:include') {
    if (node.attributes.cond && !isTruthy(evaluate(node.attributes.cond, scope))) return '';
    if (node.attributes.name === 'google-analytics') return '';
    const requested = node.attributes.name || '';
    const inherited = requested.startsWith('super.');
    const id = inherited ? requested.slice(6) : requested;
    let target;
    let targetLayer = -1;
    if (context.includeLayers) {
      const top = inherited ? context.currentIncludeLayer - 1 : context.includeLayers.length - 1;
      const platformCount = context.platformLayerCount || 0;
      // Exported themes carry a widget's resolved includables, so a widget-local definition can be a
      // verbatim copy of the type default it overrides. `super.X` must not run that copy a second time.
      // Never slice `context.source` with offsets from platform layers (different source string).
      const normalized = n => context.source.slice(n.start, n.end).replace(/\s+/g, ' ').trim();
      const caller = inherited && context.currentIncludeLayer >= platformCount ? context.includeLayers[context.currentIncludeLayer]?.get(id) : undefined;
      for (let layer = top; layer >= 0; layer--) {
        if (context.includeLayers[layer].has(id)) {
          const candidate = context.includeLayers[layer].get(id);
          if (caller && layer >= platformCount && caller !== candidate && candidate.start !== undefined && caller.start !== undefined && normalized(candidate) === normalized(caller)) continue;
          target = candidate;
          targetLayer = layer;
          break;
        }
      }
    } else if (!inherited) {
      target = context.includables.get(id) || context.defaultMarkups.get('Common')?.get(id) || context.platformMarkups?.get('Common')?.get(id);
    }
    if (!target) {
      if (id === 'extendableItems' && !inherited) return renderExtendableItems(node, scope, context);
      const builtin = !inherited ? renderBuiltinIcon(id, node.attributes.data ? evaluate(node.attributes.data, scope) : undefined) : null;
      if (builtin !== null) return builtin;
      // Blogger supplies this head fragment outside the exported XML. Only local, inert metadata is synthesized.
      if (!inherited && id === 'all-head-content') { if (context.headSlots && !context.rawText) context.headSlots.all = true; return ''; }
      if (!inherited && id === 'openGraphMetaData') {
        const title = scope.view?.titleEscaped || scope.blog?.pageTitle || scope.blog?.title || '';
        const desc = String(scope.view?.description ?? scope.blog?.metaDescription ?? '');
        const url = scope.blog?.canonicalUrl || scope.blog?.homepageUrl || '';
        const image = scope.view?.featuredImage || '';
        const type = scope.view?.isPost ? 'article' : 'website';
        const tags = [
          url ? `<meta property="og:url" content="${escapeHtml(url)}">` : '',
          title ? `<meta property="og:title" content="${escapeHtml(title)}">` : '',
          desc ? `<meta property="og:description" content="${escapeHtml(desc)}">` : '',
          image ? `<meta property="og:image" content="${escapeHtml(image)}">` : '',
          `<meta property="og:type" content="${type}">`
        ];
        return tags.filter(Boolean).join('');
      }
      if ([
        'responsiveImageStyle', 'google-analytics', 'skipNavigation', 'reportAbuse', 'urlParamsAsFormInput',
        'quickEdit', 'quickedit', 'postQuickEdit', 'adSenseFooter',
        'sharingButtons', 'shareButtons', 'shareButtonsMenu', 'emailPostIcon',
        'postReactions', 'postIcons', 'backlinks', 'backlinkCreateLink', 'threadedCommentJs',
        'threadedCommentForm', 'commentForm', 'addComments', 'googlePlusBootstrap', 'feedLinks',
        'feedLinksBody', 'aboutPostAuthor', 'adUnit', 'googleAds', 'widgetNotAvailableInPreview'
      ].includes(id) && !inherited) return '';
      if (id === 'widget-title') return scope.widget?.title ? `<h2 class="title">${escapeHtml(scope.widget.title)}</h2>` : '';
      if (id === 'noContentPlaceholder') return '';
      if (id === 'snippetedPosts') {
        const posts = Array.isArray(scope.posts) ? scope.posts : [];
        return posts.map(post => `<article class="post"><h2 class="post-title"><a href="${escapeHtml(post.url || '#')}">${escapeHtml(post.title)}</a></h2><div class="post-body">${escapeHtml(post.snippet || post.body?.replace(/<[^>]+>/g, '').slice(0, 200) || '')}</div></article>`).join('');
      }
      if (id === 'main' || id === 'content') return renderPlatformInherited(id, scope, context);
      if (inherited) return renderPlatformInherited(id, scope, context);
      throw new Error(`Missing b:includable: ${id}`);
    }
    if (context.depth >= 32) throw new Error('Blogger include recursion limit reached');
    const explicitVar = target.attributes.var;
    const variable = explicitVar || 'data';
    const data = node.attributes.data ? evaluate(node.attributes.data, scope) : scope[variable];
    const innerScope = { ...scope, [variable]: data };
    // In Blogger, calling an includable without an explicit `var` attribute and passing an object
    // exposes the object's fields directly as `data:<key>` without shadowing reserved globals.
    if (!explicitVar && node.attributes.data && data && typeof data === 'object' && !Array.isArray(data) && !(data instanceof String) && !(data instanceof Date)) {
      const proto = Object.getPrototypeOf(data);
      if (proto === Object.prototype || proto === null) {
        const reserved = new Set(['blog', 'view', 'widgets', 'messages', '__proto__', 'constructor', 'prototype']);
        for (const [key, value] of Object.entries(data)) {
          if (!reserved.has(key)) innerScope[key] = value;
        }
      }
    }
    // Includables called straight from a widget's main (not inside an element) may style the widget container.
    return renderNodes(target.children, innerScope, { ...context, depth: context.depth + 1, ...(targetLayer >= 0 ? { currentIncludeLayer: targetLayer } : {}) });
  }
  if (node.name === 'b:tag') {
    // `<b:tag name='div' cond='...'>`: an element whose wrapper can be dropped by `cond`, keeping its content.
    const { name: literalName, 'expr:name': nameExpression, cond, ...rest } = node.attributes;
    if (cond && !isTruthy(evaluate(cond, scope))) return renderNodes(node.children, scope, context);
    const name = nameExpression !== undefined ? evaluate(nameExpression, scope) : literalName;
    if (typeof name !== 'string' || !name || !/^[a-zA-Z][\w-]*$/.test(name) || /^(?:iframe|object|embed)$/i.test(name)) throw new Error('Invalid b:tag name');
    // Dynamic script/style tags must go through the same filtering and raw-text
    // handling as ordinary tags, rather than being rendered as generic elements.
    // This is essential for Blogger themes using b:tag name='script'.
    return renderNode({ ...node, name, attributes: rest }, scope, context);
  }
  if (node.name.startsWith('b:')) throw new Error(`Unsupported Blogger tag in alpha: ${node.name}`);
  // Run the selected XML branch once in its actual scope. Transparent constructs
  // (include, switch, loop, with) inherit this nearest real HTML element's attributes.
  const tag = node.name.toLowerCase();
  const renderedAttributes = { ...node.attributes };
  const headSlots = tag === 'head' ? {all:false,feeds:false} : context.headSlots;
  const children = renderNodes(node.children, scope, {
    ...context, headSlots, literalText: context.literalText || ['pre','code','samp','kbd','p'].includes(tag), inertScript: context.inertScript || ['template','textarea','title','xmp','plaintext','iframe','noembed','noscript','select'].includes(tag), captionTextOnly: context.captionTextOnly || ['textarea','title','xmp','plaintext','iframe','noembed','noscript','select'].includes(tag), listStructure: ['ul','ol','li'].includes(tag),
    ...(tag === 'style' ? { rawText: true } : {}),
    collectDirectives: renderedAttributes
  });
  if (tag==='html' && (context.previewDocumentLanguage==='ar'||context.previewDocumentLanguage==='en')) {
    for (const key of Object.keys(renderedAttributes)) if (/^(?:expr:)?(?:lang|dir)$/i.test(key)) delete renderedAttributes[key];
    renderedAttributes.lang=context.previewDocumentLanguage;
    renderedAttributes.dir=context.previewDocumentLanguage==='ar'?'rtl':'ltr';
  }
  if (sink) sink.node = node;
  const vendorStyle = tag==='link' && String(renderedAttributes.rel||'').toLowerCase().split(/\s+/).includes('stylesheet') &&
    bundledVendorAsset(renderedAttributes['expr:href']===undefined?renderedAttributes.href:evaluate(renderedAttributes['expr:href'],scope),'text/css');
  const attributes = Object.entries(renderedAttributes).map(([key, value]) => {
    if (key.startsWith('xmlns:')) return '';
    if (!key.startsWith('expr:') && key !== 'class' && Object.hasOwn(renderedAttributes, 'expr:' + key)) return '';
    if (key === 'class' && Object.hasOwn(renderedAttributes, 'expr:class')) return '';
    if (key === 'expr:class') {
      const tokens = [evaluate(value, scope), renderedAttributes.class].filter(v => v != null && v !== false)
        .flatMap(v => String(v).trim().split(/\s+/)).filter(Boolean);
      return ` class="${escapeHtml([...new Set(tokens)].join(' '))}"`;
    }
    const dynamic = key.startsWith('expr:');
    const name = dynamic ? key.slice(5) : key;
    if (vendorStyle && name.toLowerCase()==='integrity') return '';
    const computed = vendorStyle && name==='href' ? vendorStyle : dynamic ? evaluate(value, scope) : value;
    if (['img','iframe','link','source'].includes(tag) && ['src','href','srcset'].includes(name) && blockedResource(computed)) return null;
    if (computed == null) return '';
    if (dynamic && htmlBooleans.has(name.toLowerCase())) return computed === false ? '' : ` ${name}=""`;
    return ` ${name}="${escapeHtml(protocolRelative(name, computed))}"`;
  });
  if (attributes.includes(null)) return '';
  const serialized = attributes.join('');
  const voidTags = new Set(['meta','link','img','input','br','hr','source','area','base','embed','col','track','wbr']);
  if (voidTags.has(tag)) return `<${node.name}${serialized}>`;
  return `<${node.name}${serialized}>${tag === 'head' ? addHeadMetadata(restoreEscapedHeadMetadata(children), scope.blog, scope.view, headSlots) : tag === 'style' ? children.replace(/<\/style/gi, '<\\/style') : children}</${node.name}>`;
}
// Blogger exposes every <Variable> declared in any b:skin or b:template-skin (even one wrapped in a false b:if)
// as `data:skin.vars.<name>`, with dots in the name replaced by underscores.
function collectSkinVariables(tree, source, direction) {
  const vars = Object.create(null);
  (function walk(node) {
    if (node.name === 'b:skin' || node.name === 'b:template-skin') {
      Object.assign(vars,skinCompiler(skinSource(node, source),direction).values());
      return;
    }
    for (const child of node.children || []) walk(child);
  })(tree);
  return vars;
}
const containsLegacyMacros = source => /<(?:macro:|b:section-contents\b)/.test(source);

// Reuse the parsed, source-exact XML for a bounded series of distinct page scopes.
// Old macro expansion stays on the original path, since it transforms the tree.
// Compiles <b:template-skin> blocks (using <Variable> declarations from both b:skin and b:template-skin)
// for the Studio's body#layout wireframe canvas. Returns { css, hasTemplateSkin }.
export function compileTemplateSkin(source, direction = 'ltr') {
  const tree = parseXml(source);
  const skinVarDecls = [];
  const templateSkins = [];
  const regularSkins = [];
  (function walk(node) {
    if (node.type === 'element') {
      if (node.name === 'b:skin') {
        const raw = skinSource(node, source);
        regularSkins.push(raw);
        for (const m of raw.matchAll(/<(?:b:)?Variable\b[^>]*?\/?>/gi)) skinVarDecls.push(m[0]);
      } else if (node.name === 'b:template-skin') {
        templateSkins.push(skinSource(node, source));
      }
    }
    for (const child of node.children || []) walk(child);
  })(tree);
  const geometryCompiler = skinCompiler(regularSkins.join('\n'), direction);
  const geometryCss = geometryCompiler.render().replace(/<\/style/gi, '<\\/style');
  if (!templateSkins.length) return { css: '', hasTemplateSkin: false, geometryCss, variables: geometryCompiler.values() };
  const combined = skinVarDecls.join('\n') + '\n' + templateSkins.join('\n');
  const css = skinCompiler(combined, direction).render().replace(/<\/style/gi, '<\\/style');
  return { css, hasTemplateSkin: true, geometryCss, variables: skinCompiler(combined, direction).values() };
}

export function createTemplateRenderer(source) {
  const parsed=containsLegacyMacros(source)?null:parseXml(source);
  return (scope,options={}) => renderTemplateInternal(source,scope,options,parsed);
}

export function renderTemplate(source, scope, options = {}) {
  return renderTemplateInternal(source,scope,options,null);
}

function renderTemplateInternal(source, scope, options, parsedTree) {
  if (options.lenient && !sink) {
    const seen = new Set();
    sink = {
      node: null,
      report(error, extra, node = sink.node) {
        const where = locate(source, node);
        const key = `${error.message}@${where?.offset}`;
        if (seen.has(key)) return;
        seen.add(key);
        options.diagnostics?.push({ message: error.message, ...(extra.expression ? { expression: extra.expression } : {}), ...(where ? { location: where } : {}) });
      }
    };
    try { return renderTemplateInternal(source, scope, { ...options, lenient: false }, parsedTree); }
    finally { sink = null; }
  }
  const parsed = parsedTree ?? parseXml(source);
  const tree = !parsedTree && containsLegacyMacros(source) ? expandLegacyLayout(parsed, evaluateStrict, sink ? (error,node)=>sink.report(error,{},node) : null) : parsed;
  const includables = new Map();
  function collect(node, insideWidget = false) {
    if (node.name === 'b:widget' || node.name === 'b:defaultmarkups' || node.name === 'b:defaultmarkup') return;
    if (node.name === 'b:includable' && !insideWidget) {
      if (!node.attributes.id) throw new Error('b:includable requires id');
      if (includables.has(node.attributes.id)) throw new Error(`Duplicate b:includable: ${node.attributes.id}`);
      includables.set(node.attributes.id, node);
    }
    for (const child of node.children || []) collect(child, insideWidget);
  }
  collect(tree);
  const defaultMarkups = new Map();
  function collectDefaults(node) {
    if (node.name === 'b:defaultmarkup') {
      const definitions = new Map();
      for (const child of node.children) if (child.name === 'b:includable' && child.attributes.id) definitions.set(child.attributes.id, child);
      const type = node.attributes.type || '';
      const existing = defaultMarkups.get(type) || new Map();
      for (const [id, definition] of definitions) existing.set(id, definition);
      defaultMarkups.set(type, existing);
    }
    for (const child of node.children || []) collectDefaults(child);
  }
  collectDefaults(tree);
  // `data:widgets` in Blogger is the list of the layout's widgets (id, type, sectionId),
  // also indexed by widget type (`data:widgets.Blog`). Fixture data keyed by widget id is
  // kept separately for per-widget data lookups.
  const widgetData = scope.widgets && typeof scope.widgets === 'object' ? scope.widgets : {};
  const rootElement = tree.children.find(child => child.type === 'element');
  const layoutsVersion = Number(rootElement?.attributes?.['b:layoutsVersion'] ?? rootElement?.attributes?.['b:version']) || 0;
  const legacyMobileLayout = rootElement?.attributes?.['b:responsive'] !== 'true' && layoutsVersion > 0 && layoutsVersion < 3;
  scope = { ...scope, legacyMobileLayout, legacyTemplateSkin: layoutsVersion === 2 && rootElement?.attributes?.['b:version'] === '2' };
  const descriptors = [];
  const widgetSetting = (node, name) => { for (const child of node.children || []) if (child.name === 'b:widget-settings') for (const setting of child.children || []) if (setting.name === 'b:widget-setting' && setting.attributes.name === name) return (setting.children || []).map(x => x.value || '').join('').trim(); return undefined; };
  const widgetSettingsMap = node => {
    const map = {};
    for (const child of node.children || []) {
      if (child.name !== 'b:widget-settings') continue;
      for (const setting of child.children || []) {
        if (setting.name === 'b:widget-setting' && setting.attributes.name) {
          map[setting.attributes.name] = (setting.children || []).map(x => x.value || '').join('').trim();
        }
      }
    }
    return map;
  };
  (function walk(node, sectionId) {
    const section = node.name === 'b:section' ? (node.attributes.id || sectionId) : sectionId;
    // Widgets hidden in the layout (visible='false') are not part of the page's widget list, so
    // template logic that counts them (carousel slides, menus...) follows the layout editor too.
    if (node.name === 'b:widget' && !widgetVisible(node, scope)) return;
    if (node.name === 'b:widget') {
      const wType = node.attributes.type || '';
      const extra = wType === 'FeaturedPost'
        ? { postId: widgetSetting(node, 'postId') ?? scope.allPosts?.[0]?.id }
        : wType === 'Blog'
          ? { allBylineItems: buildAllBylineItems(widgetSettingsMap(node)) }
          : {};
      descriptors.push({ id: node.attributes.id || '', type: wType, sectionId: section || '', title: node.attributes.title || '', ...extra });
    }
    for (const child of node.children || []) walk(child, section);
  })(tree, '');
  const widgetList = Array.isArray(widgetData) ? widgetData : descriptors;
  if (!Array.isArray(widgetData)) {
    for (const [key, value] of Object.entries(widgetData)) if (!Object.hasOwn(widgetList, key)) widgetList[key] = value;
    for (const type of new Set(descriptors.map(item => item.type).filter(Boolean))) if (!Object.hasOwn(widgetList, type)) widgetList[type] = descriptors.filter(item => item.type === type);
    // Templates also test for a widget by its id (`data:widgets.LinkList02`, `data:widgets.Profile01`).
    for (const item of descriptors) if (item.id && !Object.hasOwn(widgetList, item.id)) widgetList[item.id] = item;
  }
  const skin = { ...scope.skin, vars: { ...collectSkinVariables(tree, source, scope.blog?.languageDirection), ...scope.skin?.vars } };
  scope = { ...scope, skin, widgets: widgetList, layoutsVersion, messages: buildMessages(scope.messages, builtinMessages) };
  const output = renderNodes(tree.children, scope, { widgetData: Array.isArray(widgetData) ? {} : widgetData, includables, defaultMarkups, platformMarkups: platformMarkups(), depth: 0, source, onInlineScript: options.onInlineScript, onScriptPolicy: options.onScriptPolicy, localCaptionImages: options.localCaptionImages, previewDocumentLanguage:options.previewDocumentLanguage, showAdPlaceholders: options.showAdPlaceholders === true, allowCdnScripts: options.allowCdnScripts === true, allowTranslate: options.allowTranslate === true });
  // A Blogger head-injection workaround can emit both an escaped closing sequence and
  // the renderer's real closing tag. Keep one boundary, without touching raw script text.
  const normalized = output.replace(/<!--[\s\S]*?(?:-->|$)|<(script|style|title|textarea)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|&lt;\/head&gt;&lt;!--<\/head>-->|&lt;style&gt;\/\*(?=<style\b)/gi,
    token => token.startsWith('&lt;style') ? '' : token.startsWith('&lt;') ? '</head>' : token);
  // Processing instructions can leave whitespace before the HTML5 doctype.
  // Keep whitespace elsewhere; normalize only the document prologue.
  return /^\s*<!DOCTYPE html>/i.test(normalized) ? normalized.trimStart() : normalized;
}
