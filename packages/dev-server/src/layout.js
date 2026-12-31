// Layout editor engine: reads the b:section / b:widget structure of a Blogger template and applies a new
// arrangement (reorder, move between sections, show/hide, rename) by editing the ORIGINAL XML text in place,
// using the parser's source offsets. Everything outside the edited sections stays byte-for-byte identical,
// and an unchanged layout round-trips to exactly the same file.
import { createHash } from 'node:crypto';
import { parseXml } from '../../xml-parser/src/index.js';
import { compileTemplateSkin } from '../../blogger-runtime/src/index.js';

export class LayoutError extends Error {
  constructor(message, status = 400) { super(message); this.name = 'LayoutError'; this.status = status; }
}
export const revisionOf = xml => createHash('sha1').update(xml).digest('hex').slice(0, 16);

const isWhitespace = node => node.type === 'text' && !node.cdata && /^\s*$/.test(node.value);
const slice = (source, nodes) => nodes.map(node => source.slice(node.start, node.end)).join('');

// End offset (exclusive) of an element's opening tag; honours quotes so a ">" inside an attribute is safe.
function openTagEnd(source, node) {
  let quote = null;
  for (let i = node.start; i < node.end; i++) {
    const ch = source[i];
    if (quote) { if (ch === quote) quote = null; } else if (ch === '"' || ch === "'") quote = ch; else if (ch === '>') return i + 1;
  }
  throw new LayoutError('Malformed opening tag', 422);
}
const closeTagStart = (source, node) => source.lastIndexOf('</', node.end - 1);
const lineIndent = (source, position) => {
  const lineStart = source.lastIndexOf('\n', position - 1) + 1;
  const before = source.slice(lineStart, position);
  return /^[ \t]*$/.test(before) ? before : '';
};
const escapeAttribute = (value, quote) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(quote === "'" ? /'/g : /"/g, quote === "'" ? '&apos;' : '&quot;');

// Set (or add) one attribute on an opening tag, keeping the tag's own quote style.
function setAttribute(tag, name, value) {
  const attribute = /(\s)([\w:.-]+)(\s*=\s*)("[^"]*"|'[^']*')/g;
  let match;
  while ((match = attribute.exec(tag))) {
    if (match[2] !== name) continue;
    const quote = match[4][0];
    return tag.slice(0, match.index) + match[1] + name + match[3] + quote + escapeAttribute(value, quote) + quote + tag.slice(match.index + match[0].length);
  }
  const end = tag.endsWith('/>') ? tag.length - 2 : tag.length - 1;
  return tag.slice(0, end).replace(/\s+$/, '') + ` ${name}='${escapeAttribute(value, "'")}'` + tag.slice(end);
}

function openTagWithChanges(source, node, changes) {
  const openEnd = openTagEnd(source, node);
  let tag = source.slice(node.start, openEnd);
  if (changes.title !== undefined && changes.title !== (node.attributes.title ?? '')) tag = setAttribute(tag, 'title', changes.title);
  if (changes.visible !== undefined) {
    const wanted = changes.visible ? 'true' : 'false';
    if ((node.attributes.visible ?? 'true') !== wanted) tag = setAttribute(tag, 'visible', wanted);
  }
  return { openEnd, tag };
}

const settingsNode = widget => widget.children.find(c => c.type === 'element' && c.name === 'b:widget-settings');
const settingNodes = widget => (settingsNode(widget)?.children || []).filter(c => c.type === 'element' && c.name === 'b:widget-setting' && c.attributes.name);
const settingValue = node => (node.children || []).map(c => c.value || '').join('');
const MAX_SETTING = 20000;

function collect(tree) {
  const sections = [];
  const problems = [];
  const walk = (node, inSection) => {
    for (const child of node.children || []) {
      if (child.type !== 'element') continue;
      if (child.name === 'b:section') {
        if (inSection) problems.push('Nested sections are not supported by the layout editor');
        sections.push({ node: child, widgets: child.children.filter(c => c.type === 'element' && c.name === 'b:widget') });
        walk(child, true);
      } else walk(child, inSection);
    }
  };
  walk(tree, false);
  const sectionIds = new Set();
  const widgetIds = new Set();
  for (const { node, widgets } of sections) {
    const id = node.attributes.id;
    if (!id) problems.push('A section has no id'); else if (sectionIds.has(id)) problems.push(`Duplicate section id: ${id}`); else sectionIds.add(id);
    for (const widget of widgets) {
      const widgetId = widget.attributes.id;
      if (!widgetId) problems.push('A widget has no id'); else if (widgetIds.has(widgetId)) problems.push(`Duplicate widget id: ${widgetId}`); else widgetIds.add(widgetId);
    }
  }
  return { sections, problems };
}

export function analyzeLayout(xml) {
  const tree = parseXml(xml);
  const { sections, problems } = collect(tree);
  let hasTemplateSkin = false;
  (function scan(node) {
    if (hasTemplateSkin) return;
    if (node.type === 'element' && node.name === 'b:template-skin') { hasTemplateSkin = true; return; }
    for (const child of node.children || []) scan(child);
  })(tree);
  return {
    editable: problems.length === 0,
    hasTemplateSkin,
    problems,
    sections: sections.map(({ node, widgets }) => ({
      id: node.attributes.id || '',
      name: node.attributes.name || node.attributes.id || '',
      className: node.attributes.class || '',
      showAddElement: node.attributes.showaddelement !== 'false',
      maxWidgets: Number.parseInt(node.attributes.maxwidgets, 10) || null,
      widgets: widgets.map(widget => ({
        id: widget.attributes.id || '',
        type: widget.attributes.type || '',
        title: widget.attributes.title ?? '',
        visible: widget.attributes.visible !== 'false',
        locked: widget.attributes.locked === 'true',
        conditional: Boolean(widget.attributes.cond),
        settings: settingNodes(widget).map(node => ({ name: node.attributes.name, value: settingValue(node), cdata: (node.children || []).some(c => c.cdata) }))
      }))
    }))
  };
}

function validateRequest(request, sections) {
  if (!request || typeof request !== 'object' || !Array.isArray(request.sections)) throw new LayoutError('Invalid layout');
  const known = new Set(sections.map(section => section.node.attributes.id));
  const existing = new Set(sections.flatMap(section => section.widgets.map(widget => widget.attributes.id)));
  const seenSections = new Set();
  const seenWidgets = new Set();
  const result = new Map();
  for (const section of request.sections) {
    if (!section || typeof section.id !== 'string' || !known.has(section.id) || seenSections.has(section.id) || !Array.isArray(section.widgets)) throw new LayoutError('Invalid section in layout');
    seenSections.add(section.id);
    const list = [];
    for (const widget of section.widgets) {
      if (!widget || typeof widget.id !== 'string' || !existing.has(widget.id) || seenWidgets.has(widget.id)) throw new LayoutError('Invalid or duplicate widget in layout');
      seenWidgets.add(widget.id);
      if (widget.title !== undefined && (typeof widget.title !== 'string' || widget.title.length > 200 || /[\u0000-\u001f\u007f]/.test(widget.title))) throw new LayoutError('Invalid widget title');
      if (widget.visible !== undefined && typeof widget.visible !== 'boolean') throw new LayoutError('Invalid widget visibility');
      let settings;
      if (widget.settings !== undefined) {
        if (!widget.settings || typeof widget.settings !== 'object' || Array.isArray(widget.settings)) throw new LayoutError('Invalid widget settings');
        settings = {};
        for (const [name, value] of Object.entries(widget.settings)) {
          if (!/^[A-Za-z][\w.-]{0,63}$/.test(name) || typeof value !== 'string' || value.length > MAX_SETTING || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw new LayoutError('Invalid widget setting: ' + name);
          settings[name] = value;
        }
      }
      list.push({ id: widget.id, title: widget.title, visible: widget.visible, settings });
    }
    result.set(section.id, list);
  }
  if (seenSections.size !== known.size) throw new LayoutError('Every section must be listed');
  if (seenWidgets.size !== existing.size) throw new LayoutError('Every widget must appear exactly once');
  return result;
}

function reindent(text, from, to) {
  if (from === to) return text;
  return text.split('\n').map((line, i) => (i === 0 || line.trim() === '' ? line : line.startsWith(from) ? to + line.slice(from.length) : line)).join('\n');
}

// New content for a section whose widget list changed.
function rebuildSection(source, section, items) {
  const { node } = section;
  const openEnd = openTagEnd(source, node);
  const selfClosing = openEnd === node.end;
  const children = selfClosing ? [] : node.children;
  const sectionIndent = lineIndent(source, node.start);
  const isWidget = new Set(section.widgets);
  const first = children.findIndex(child => isWidget.has(child));
  let last = -1;
  children.forEach((child, i) => { if (isWidget.has(child)) last = i; });
  const widgetIndent = (first >= 0 && lineIndent(source, children[first].start)) || sectionIndent + '  ';
  const joined = items.map(item => reindent(item.text, item.indent, widgetIndent)).join('\n' + widgetIndent);

  let content;
  if (first >= 0) {
    const before = children.slice(0, first);
    const after = children.slice(last + 1);
    // Comments or other nodes that sat between the old widgets stay with the section, after the widgets.
    const between = children.slice(first, last + 1).filter(child => !isWidget.has(child) && !isWhitespace(child));
    const keptBetween = between.map(child => '\n' + widgetIndent + source.slice(child.start, child.end)).join('');
    if (items.length) content = slice(source, before) + joined + keptBetween + slice(source, after);
    else {
      const head = before.slice();
      if (head.length && isWhitespace(head.at(-1))) head.pop();
      content = slice(source, head) + keptBetween + slice(source, after);
    }
  } else {
    const tail = children.length && isWhitespace(children.at(-1)) ? children.at(-1) : null;
    const head = tail ? children.slice(0, -1) : children;
    const closing = tail && source.slice(tail.start, tail.end).includes('\n') ? source.slice(tail.start, tail.end) : '\n' + sectionIndent;
    content = slice(source, head) + '\n' + widgetIndent + joined + closing;
  }
  if (selfClosing) return { start: node.start, end: node.end, text: source.slice(node.start, node.end).replace(/\s*\/>$/, '>') + content + '</b:section>' };
  return { start: openEnd, end: closeTagStart(source, node), text: content };
}

const escapeText = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cdataOf = value => '<![CDATA[' + value.replace(/\]\]>/g, ']]]]><![CDATA[>') + ']]>';
// Rewrites the <b:widget-setting> values the request changes (existing ones keep their CDATA/escaped style;
// unknown names are appended), editing only those ranges of the original text.
function applySettings(xml, sections, validated) {
  const wanted = new Map();
  for (const widgets of validated.values()) for (const widget of widgets) {
    if (widget.settings && Object.keys(widget.settings).length) wanted.set(widget.id, widget.settings);
  }
  if (!wanted.size) return xml;
  const edits = [];
  for (const section of sections) for (const widget of section.widgets) {
    const changes = wanted.get(widget.attributes.id);
    if (!changes) continue;
    const nodes = settingNodes(widget);
    const byName = new Map(nodes.map(node => [node.attributes.name, node]));
    const additions = [];
    for (const [name, value] of Object.entries(changes)) {
      const node = byName.get(name);
      if (!node) { additions.push([name, value]); continue; }
      if (settingValue(node) === value) continue;
      const openEnd = openTagEnd(xml, node);
      const hasCdata = (node.children || []).some(c => c.cdata);
      const text = hasCdata || /^\s|\s$/.test(value) && /[<&]/.test(value) ? cdataOf(value) : escapeText(value);
      if (openEnd === node.end) edits.push({ start: node.start, end: node.end, text: xml.slice(node.start, node.end).replace(/\s*\/>$/, '>') + text + '</b:widget-setting>' });
      else edits.push({ start: openEnd, end: closeTagStart(xml, node), text });
    }
    if (additions.length) {
      const container = settingsNode(widget);
      const body = additions.map(([name, value]) => `<b:widget-setting name='${name}'>${escapeText(value)}</b:widget-setting>`);
      if (container) {
        const closeAt = closeTagStart(xml, container);
        const own = lineIndent(xml, closeAt);
        const indent = (nodes.length ? lineIndent(xml, nodes[0].start) : '') || own + '  ';
        const start = own ? closeAt - own.length : closeAt;
        edits.push({ start, end: start, text: indent + body.join('\n' + indent) + '\n' + (own ? '' : '') });
      } else {
        const at = openTagEnd(xml, widget);
        edits.push({ start: at, end: at, text: '<b:widget-settings>' + body.join('') + '</b:widget-settings>' });
      }
    }
  }
  edits.sort((a, b) => a.start - b.start);
  let next = xml;
  for (const edit of [...edits].reverse()) next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
  return next;
}

export function applyLayout(original, request) {
  const initial = collect(parseXml(original));
  if (initial.problems.length) throw new LayoutError(initial.problems[0], 422);
  const wanted = validateRequest(request, initial.sections);
  const xml = applySettings(original, initial.sections, wanted);
  // A settings edit changes offsets but does not change the validated section/widget IDs.
  const sections = xml === original ? initial.sections : collect(parseXml(xml)).sections;
  const nodeOf = new Map(sections.flatMap(section => section.widgets.map(widget => [widget.attributes.id, widget])));
  const edits = [];
  for (const section of sections) {
    const items = wanted.get(section.node.attributes.id);
    const unchanged = items.length === section.widgets.length && items.every((item, i) => item.id === section.widgets[i].attributes.id);
    if (unchanged) {
      items.forEach((item, i) => {
        const node = section.widgets[i];
        const { openEnd, tag } = openTagWithChanges(xml, node, item);
        if (tag !== xml.slice(node.start, openEnd)) edits.push({ start: node.start, end: openEnd, text: tag });
      });
      continue;
    }
    const prepared = items.map(item => {
      const node = nodeOf.get(item.id);
      const { openEnd, tag } = openTagWithChanges(xml, node, item);
      return { text: tag + xml.slice(openEnd, node.end), indent: lineIndent(xml, node.start) };
    });
    edits.push(rebuildSection(xml, section, prepared));
  }
  edits.sort((a, b) => a.start - b.start);
  for (let i = 1; i < edits.length; i++) if (edits[i].start < edits[i - 1].end) throw new LayoutError('Overlapping layout edits', 500);
  let next = xml;
  for (const edit of [...edits].reverse()) next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);

  // Verify the result parses and really contains the requested arrangement.
  let result;
  try { result = analyzeLayout(next); } catch (error) { throw new LayoutError('Layout produced invalid XML: ' + error.message, 500); }
  for (const section of result.sections) {
    const expected = wanted.get(section.id);
    const same = section.widgets.length === expected.length && section.widgets.every((widget, i) => widget.id === expected[i].id
      && (expected[i].title === undefined || widget.title === expected[i].title)
      && (expected[i].visible === undefined || widget.visible === expected[i].visible)
      && Object.entries(expected[i].settings || {}).every(([name, value]) => widget.settings.find(x => x.name === name)?.value === value));
    if (!same) throw new LayoutError('Layout verification failed', 500);
  }
  return { xml: next, changed: next !== original };
}

function nextWidgetId(xml, type) {
  const existing = new Set(analyzeLayout(xml).sections.flatMap(s => s.widgets.map(w => w.id)));
  let n = 1;
  while (existing.has(`${type}${n}`)) n++;
  return `${type}${n}`;
}

const ALLOWED_WIDGET_TYPES = new Set(['HTML', 'Text', 'LinkList', 'TextList', 'Image', 'Label', 'BlogArchive', 'PopularPosts', 'FeaturedPost', 'PageList', 'Profile', 'BlogSearch', 'Attribution', 'Header', 'Blog']);

export function addWidget(original, { sectionId, type = 'HTML', title = '' } = {}) {
  if (!ALLOWED_WIDGET_TYPES.has(type)) throw new LayoutError('Unsupported widget type: ' + type, 400);
  const initial = collect(parseXml(original));
  if (initial.problems.length) throw new LayoutError(initial.problems[0], 422);
  const target = initial.sections.find(s => s.node.attributes.id === sectionId);
  if (!target) throw new LayoutError('Unknown section: ' + sectionId, 404);
  if (typeof title !== 'string' || title.length > 200 || /[\u0000-\u001f\u007f]/.test(title)) throw new LayoutError('Invalid widget title', 400);
  const id = nextWidgetId(original, type);
  const snippet = `<b:widget id='${id}' locked='false' title='${escapeAttribute(title, "'")}' type='${type}' visible='true'/>`;
  const openEnd = openTagEnd(original, target.node);
  const selfClosing = openEnd === target.node.end;
  const indent = lineIndent(original, target.node.start) + '  ';
  let xml;
  if (selfClosing) {
    xml = original.slice(0, target.node.start) + original.slice(target.node.start, target.node.end).replace(/\s*\/>$/, '>') + '\n' + indent + snippet + '\n' + lineIndent(original, target.node.start) + '</b:section>' + original.slice(target.node.end);
  } else {
    const closeAt = closeTagStart(original, target.node);
    const beforeClose = original.slice(0, closeAt);
    const pad = beforeClose.endsWith('\n') ? indent : '\n' + indent;
    xml = beforeClose + pad + snippet + '\n' + lineIndent(original, closeAt) + original.slice(closeAt);
  }
  return { xml, id, revision: revisionOf(xml) };
}

export function deleteWidget(original, widgetId) {
  const initial = collect(parseXml(original));
  if (initial.problems.length) throw new LayoutError(initial.problems[0], 422);
  for (const section of initial.sections) {
    const node = section.widgets.find(w => w.attributes.id === widgetId);
    if (!node) continue;
    if (node.attributes.locked === 'true') throw new LayoutError('Cannot delete a locked widget', 400);
    let start = node.start;
    let end = node.end;
    const lineStart = original.lastIndexOf('\n', start - 1) + 1;
    if (/^[ \t]*$/.test(original.slice(lineStart, start)) && original[end] === '\n') {
      start = lineStart;
      end = end + 1;
    }
    const xml = original.slice(0, start) + original.slice(end);
    return { xml, deletedId: widgetId, revision: revisionOf(xml) };
  }
  throw new LayoutError('Widget not found: ' + widgetId, 404);
}

export function duplicateWidget(original, widgetId) {
  const initial = collect(parseXml(original));
  if (initial.problems.length) throw new LayoutError(initial.problems[0], 422);
  for (const section of initial.sections) {
    const node = section.widgets.find(w => w.attributes.id === widgetId);
    if (!node) continue;
    const type = node.attributes.type || 'HTML';
    const newId = nextWidgetId(original, type);
    const openEnd = openTagEnd(original, node);
    const openTag = setAttribute(setAttribute(original.slice(node.start, openEnd), 'id', newId), 'locked', 'false');
    const copyText = openTag + original.slice(openEnd, node.end);
    const indent = lineIndent(original, node.start);
    const xml = original.slice(0, node.end) + '\n' + indent + copyText + original.slice(node.end);
    return { xml, id: newId, revision: revisionOf(xml) };
  }
  throw new LayoutError('Widget not found: ' + widgetId, 404);
}

const escapeCanvas = value => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const safeAttr = value => String(value ?? '').replace(/[^a-zA-Z0-9_\- ]/g, '').trim();
const CANVAS_WRAPPERS = new Set(['div', 'header', 'nav', 'main', 'section', 'article', 'aside', 'footer']);

// Builds a zero-script body#layout wireframe preserving the theme's wrapper DOM (id/class hooks)
// around <b:section> elements, styled with the theme's own compiled <b:template-skin> CSS.
export function renderLayoutCanvas(xml, { direction = 'rtl', title = 'Layout' } = {}) {
  const tree = parseXml(xml);
  const { css, hasTemplateSkin } = compileTemplateSkin(xml, direction);
  const hasSection = node => {
    if (!node || node.type !== 'element') return false;
    if (node.name === 'b:section') return true;
    return (node.children || []).some(hasSection);
  };
  const renderWidgetBox = w => {
    const id = safeAttr(w.attributes.id || '');
    const type = w.attributes.type || 'Widget';
    const wTitle = w.attributes.title || type;
    const locked = w.attributes.locked === 'true';
    const hidden = w.attributes.visible === 'false';
    const cls = ['bls-widget', 'draggable-widget', 'widget', type, locked ? 'is-locked' : '', hidden ? 'is-hidden' : ''].filter(Boolean).join(' ');
    const badges = [
      locked ? '<span class="bls-badge">locked</span>' : '',
      hidden ? '<span class="bls-badge bls-warn">hidden</span>' : ''
    ].join('');
    return `<div class="${cls}"${id ? ` id="${id}"` : ''} data-type="${escapeCanvas(type)}"><div class="widget-content"><div class="bls-wt"><strong>${escapeCanvas(wTitle)}</strong>${badges}</div><div class="bls-wm"><span>${escapeCanvas(type)}</span>${id ? `<code>${id}</code>` : ''}</div></div></div>`;
  };
  const renderSectionBox = s => {
    const id = safeAttr(s.attributes.id || '');
    const extraCls = safeAttr(s.attributes.class || '');
    const name = s.attributes.name || s.attributes.id || 'Section';
    const widgets = (s.children || []).filter(c => c.type === 'element' && c.name === 'b:widget');
    const closed = s.attributes.showaddelement === 'false';
    const head = `<div class="bls-sec-head"><span class="bls-sec-title">${escapeCanvas(name)}</span><span class="bls-sec-meta">${id ? `<code>#${id}</code>` : ''}${closed ? '<span class="bls-badge">locked</span>' : ''}</span></div>`;
    const body = widgets.length ? widgets.map(renderWidgetBox).join('') : '<div class="bls-empty">Empty section</div>';
    return `<div class="section bls-section${extraCls ? ' ' + extraCls : ''}"${id ? ` id="${id}"` : ''}><div class="bls-sec-inner">${head}<div class="bls-sec-widgets">${body}</div></div></div>`;
  };
  const walk = node => {
    if (!node || node.type !== 'element') return '';
    if (node.name === 'b:section') return renderSectionBox(node);
    if (!hasSection(node)) return '';
    const inner = (node.children || []).map(walk).join('');
    if (!inner) return '';
    if (CANVAS_WRAPPERS.has(node.name)) {
      const id = safeAttr(node.attributes.id || '');
      const cls = safeAttr(node.attributes.class || '');
      return `<${node.name}${id ? ` id="${id}"` : ''}${cls ? ` class="${cls}"` : ''}>${inner}</${node.name}>`;
    }
    return inner;
  };
  const findBody = node => {
    if (node.type === 'element' && node.name === 'body') return node;
    for (const child of node.children || []) { const found = findBody(child); if (found) return found; }
    return null;
  };
  const bodyNode = findBody(tree) || tree;
  const bodyClass = safeAttr(bodyNode.attributes?.class || '');
  const content = (bodyNode.children || []).map(walk).join('') || '<div class="bls-empty">No b:section elements found in this template.</div>';
  const dir = direction === 'ltr' ? 'ltr' : 'rtl';
  const baseCss = `
*{box-sizing:border-box}
html,body#layout{margin:0;padding:0;background:#f8faf9;color:#182524;font:12.5px/1.45 "Inter","Segoe UI","Noto Sans Arabic",Tahoma,system-ui,sans-serif;min-height:100%}
body#layout{padding:10px}
body#layout::after{content:"";display:table;clear:both}
.bls-canvas-bar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin:0 0 12px;padding:8px 12px;border:1px solid #dbe4e1;border-radius:12px;background:#fff;font-size:11.5px;color:#586966}
.bls-canvas-bar strong{color:#182524;font-weight:750}
.bls-skin-pill{padding:2px 9px;border-radius:999px;font-weight:650;background:#e3f4f0;color:#16746b;border:1px solid rgba(41,158,148,.24)}
.bls-skin-pill.none{background:#eef4f2;color:#586966;border-color:#dbe4e1}
.bls-canvas-root{display:flow-root;min-width:0}
body#layout .bls-section{display:block;margin:6px 0;padding:8px;border:1.5px dashed #bfcfcb;border-radius:12px;background:#eef4f2;min-width:0}
body#layout .bls-sec-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 0 7px;padding:0 2px}
body#layout .bls-sec-title{font-weight:750;font-size:12px;color:#182524}
body#layout .bls-sec-meta{display:inline-flex;align-items:center;gap:5px}
body#layout .bls-sec-meta code,body#layout .bls-wm code{font:10.5px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:#fff;border:1px solid #dbe4e1;border-radius:6px;padding:1px 5px;color:#586966;direction:ltr}
body#layout .bls-sec-widgets{display:grid;gap:6px}
body#layout .bls-widget{display:block;padding:8px 10px;border:1px solid #d0ddda;border-radius:9px;background:#fff;box-shadow:0 1px 2px rgba(24,37,36,.05)}
body#layout .bls-widget.is-hidden{opacity:.58;border-style:dashed}
body#layout .bls-wt{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
body#layout .bls-wt strong{font-size:12px;color:#182524;overflow-wrap:anywhere}
body#layout .bls-wm{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-top:3px;font-size:10.5px;color:#586966}
body#layout .bls-badge{font-size:9.5px;font-weight:700;padding:1px 6px;border-radius:999px;background:#eef4f2;color:#586966;border:1px solid #dbe4e1;text-transform:uppercase}
body#layout .bls-badge.bls-warn{background:#fff5e3;color:#95620c;border-color:rgba(149,98,12,.25)}
body#layout .bls-empty{padding:10px;border:1px dashed #bfcfcb;border-radius:8px;color:#586966;text-align:center;font-size:11.5px;background:rgba(255,255,255,.55)}
@media(prefers-color-scheme:dark){
html,body#layout{background:#1e1e1e;color:#fffdfc}
.bls-canvas-bar{background:#252526;border-color:#444444;color:#b5b5bb}
.bls-canvas-bar strong{color:#fffdfc}
.bls-skin-pill{background:#20453f;color:#9ee8de;border-color:rgba(85,201,189,.3)}
.bls-skin-pill.none{background:#2d2d30;color:#b5b5bb;border-color:#444444}
body#layout .bls-section{background:#252526;border-color:#4b4b4b}
body#layout .bls-sec-title,body#layout .bls-wt strong{color:#fffdfc}
body#layout .bls-widget{background:#2d2d30;border-color:#4b4b4b}
body#layout .bls-sec-meta code,body#layout .bls-wm code{background:#252526;border-color:#444444;color:#b5b5bb}
body#layout .bls-badge{background:#252526;border-color:#444444;color:#b5b5bb}
body#layout .bls-empty{background:rgba(255,255,255,.03);border-color:#4b4b4b;color:#b5b5bb}
}`.trim();
  // The template skin retains its complete geometry. These colors only style the generated Studio scaffold;
  // a template may paint light backgrounds even in a dark Studio, so make text and surfaces coherent.
  const studioColors = `
:root{--bls-bg:#f8faf9;--bls-panel:#fff;--bls-card:#eef4f2;--bls-ink:#182524;--bls-muted:#586966;--bls-line:#c5d1ce;--bls-accent:#16746b;--bls-accent-soft:#e3f4f0}
@media(prefers-color-scheme:dark){:root{--bls-bg:#1e1e1e;--bls-panel:#252526;--bls-card:#2d2d30;--bls-ink:#fffdfc;--bls-muted:#b5b5bb;--bls-line:#545454;--bls-accent:#9ee8de;--bls-accent-soft:#20453f}}
html,body#layout{background-color:var(--bls-bg)!important;color:var(--bls-ink)!important}
body#layout .bls-canvas-bar{background-color:var(--bls-panel)!important;color:var(--bls-muted)!important;border-color:var(--bls-line)!important}
body#layout .bls-canvas-bar strong,body#layout .bls-sec-title,body#layout .bls-wt strong{color:var(--bls-ink)!important}
body#layout .bls-skin-pill{background-color:var(--bls-accent-soft)!important;color:var(--bls-accent)!important;border-color:var(--bls-line)!important}
html body#layout div.section.bls-section{background-color:var(--bls-panel)!important;border-color:var(--bls-line)!important}
html body#layout .widget.bls-widget{background-color:var(--bls-card)!important;color:var(--bls-ink)!important;border-color:var(--bls-line)!important}
body#layout .bls-widget.is-hidden{opacity:1!important;border-style:dashed}
body#layout .bls-widget.is-hidden .bls-wt strong,body#layout .bls-wm{color:var(--bls-muted)!important}
body#layout .bls-sec-meta code,body#layout .bls-wm code,body#layout .bls-badge:not(.bls-warn){background-color:var(--bls-bg)!important;color:var(--bls-muted)!important;border-color:var(--bls-line)!important}
body#layout .bls-empty{background-color:var(--bls-bg)!important;color:var(--bls-muted)!important;border-color:var(--bls-line)!important}
`.trim();
  const safeTitle = escapeCanvas(title);
  const pill = hasTemplateSkin
    ? '<span class="bls-skin-pill">b:template-skin active</span>'
    : '<span class="bls-skin-pill none">No b:template-skin (default layout)</span>';
  return `<!doctype html><html lang="${dir === 'rtl' ? 'ar' : 'en'}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle} · Layout Canvas</title><style>${baseCss}</style>${css ? `<style data-template-skin="1">${css}</style>` : ''}<style data-studio-canvas-colors="1">${studioColors}</style></head><body id="layout"${bodyClass ? ` class="${bodyClass}"` : ''}><div class="bls-canvas-bar"><strong>body#layout · ${safeTitle}</strong>${pill}</div><div class="bls-canvas-root">${content}</div></body></html>`;
}


