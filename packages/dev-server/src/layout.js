// Layout editor engine: reads the b:section / b:widget structure of a Blogger template and applies a new
// arrangement (reorder, move between sections, show/hide, rename) by editing the ORIGINAL XML text in place,
// using the parser's source offsets. Everything outside the edited sections stays byte-for-byte identical,
// and an unchanged layout round-trips to exactly the same file.
import { createHash } from 'node:crypto';
import { parseXml } from '../../xml-parser/src/index.js';
import { compileTemplateSkin } from '../../blogger-runtime/src/index.js';
import { evaluate } from '../../expression-engine/src/index.js';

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
      showAddElement: !/^(false|no)$/i.test(node.attributes.showaddelement || ''),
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

function validateSettingChanges(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new LayoutError('Invalid widget settings');
  const settings = Object.create(null);
  const entries=Object.entries(input);
  if(entries.length>2000)throw new LayoutError('Too many widget settings');
  for (const [name,value] of entries) {
    if (!/^[A-Za-z][\w.-]{0,63}$/.test(name) || typeof value !== 'string' || value.length > MAX_SETTING || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw new LayoutError('Invalid widget setting: ' + name);
    settings[name]=value;
  }
  return settings;
}

function validateRequest(request, sections) {
  if (!request || typeof request !== 'object' || !Array.isArray(request.sections)) throw new LayoutError('Invalid layout');
  const known = new Set(sections.map(section => section.node.attributes.id));
  const existing = new Map(sections.flatMap(section => section.widgets.map(widget => [widget.attributes.id,widget])));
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
      const settings=widget.settings===undefined?undefined:validateSettingChanges(widget.settings);
      let removeSettings;
      if(widget.removeSettings!==undefined){
        const node=existing.get(widget.id),type=node.attributes.type,knownNames=new Set(settingNodes(node).map(n=>n.attributes.name));
        const pattern=type==='LinkList'?/^(?:text|link)-(?:0|[1-9]\d{0,8})$/:type==='TextList'?/^item-(?:0|[1-9]\d{0,8})$/:null;
        if(!pattern||!Array.isArray(widget.removeSettings)||widget.removeSettings.length>2000)throw new LayoutError('Invalid widget setting removal');
        const seen=new Set();removeSettings=[];
        for(const name of widget.removeSettings){if(typeof name!=='string'||!pattern.test(name)||!knownNames.has(name)||seen.has(name)||Object.hasOwn(settings||{},name))throw new LayoutError('Invalid widget setting removal: '+name);seen.add(name);removeSettings.push(name);}
      }
      list.push({ id: widget.id, title: widget.title, visible: widget.visible, settings, removeSettings });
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
    if (Object.keys(widget.settings||{}).length || widget.removeSettings?.length) wanted.set(widget.id, widget);
  }
  if (!wanted.size) return xml;
  const edits = [];
  for (const section of sections) for (const widget of section.widgets) {
    const request = wanted.get(widget.attributes.id);
    if (!request) continue;
    const changes=request.settings||{},removals=new Set(request.removeSettings||[]);
    const nodes = settingNodes(widget);
    const byName = new Map(nodes.map(node => [node.attributes.name, node]));
    const additions = [];
    for(const node of nodes)if(removals.has(node.attributes.name))edits.push({start:node.start,end:node.end,text:''});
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
      const body = additions.map(([name,value])=>'<b:widget-setting name="'+name+'">'+escapeText(value)+'</b:widget-setting>');
      if (container) {
        const end=openTagEnd(xml,container);
        if(end===container.end){
          const tag=xml.slice(container.start,container.end).replace(/\s*\/>$/, '>');
          edits.push({start:container.start,end:container.end,text:tag+body.join('')+'</b:widget-settings>'});
        } else {
          const closeAt = closeTagStart(xml, container);
          const own = lineIndent(xml, closeAt);
          const indent = (nodes.length ? lineIndent(xml, nodes[0].start) : '') || own + '  ';
          const start = own ? closeAt - own.length : closeAt;
          edits.push({ start, end: start, text: indent + body.join('\n' + indent) + '\n' });
        }
      } else {
        const at = openTagEnd(xml, widget),containerText='<b:widget-settings>'+body.join('')+'</b:widget-settings>';
        if(at===widget.end){
          const tag=xml.slice(widget.start,at).replace(/\s*\/>$/, '>');
          edits.push({start:widget.start,end:at,text:tag+containerText+'</b:widget>'});
        }else edits.push({ start: at, end: at, text: containerText });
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
      && Object.entries(expected[i].settings || {}).every(([name, value]) => widget.settings.find(x => x.name === name)?.value === value)
      && (expected[i].removeSettings||[]).every(name=>!widget.settings.some(x=>x.name===name)));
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

export function addWidget(original, { sectionId, type = 'HTML', title = '', settings, visible = true, respectConstraints = false } = {}) {
  if (!ALLOWED_WIDGET_TYPES.has(type)) throw new LayoutError('Unsupported widget type: ' + type, 400);
  const initial = collect(parseXml(original));
  if (initial.problems.length) throw new LayoutError(initial.problems[0], 422);
  const target = initial.sections.find(s => s.node.attributes.id === sectionId);
  if (!target) throw new LayoutError('Unknown section: ' + sectionId, 404);
  if(respectConstraints===true){const max=Number.parseInt(target.node.attributes.maxwidgets,10);if(/^(false|no)$/i.test(target.node.attributes.showaddelement||'')||(max>0&&target.widgets.length>=max))throw new LayoutError('This section cannot accept another widget',400);}
  if (typeof title !== 'string' || title.length > 200 || /[\u0000-\u001f\u007f]/.test(title)) throw new LayoutError('Invalid widget title', 400);
  const id = nextWidgetId(original, type);
  if(typeof visible!=='boolean')throw new LayoutError('Invalid widget visibility');
  const pairs=Object.entries(settings===undefined?{}:validateSettingChanges(settings));
  const startTag="<b:widget id='"+id+"' locked='false' title='"+escapeAttribute(title,"'")+"' type='"+type+"' visible='"+String(visible)+"'";
  const snippet=pairs.length?startTag+'><b:widget-settings>'+pairs.map(([name,value])=>'<b:widget-setting name="'+name+'">'+escapeText(value)+'</b:widget-setting>').join('')+'</b:widget-settings></b:widget>':startTag+'/>';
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

export function duplicateWidget(original, widgetId, {respectConstraints=false}={}) {
  const initial = collect(parseXml(original));
  if (initial.problems.length) throw new LayoutError(initial.problems[0], 422);
  for (const section of initial.sections) {
    const node = section.widgets.find(w => w.attributes.id === widgetId);
    if (!node) continue;
    if(respectConstraints===true){
      const max=Number.parseInt(section.node.attributes.maxwidgets,10);
      if(/^(false|no)$/i.test(section.node.attributes.showaddelement||'')||(max>0&&section.widgets.length>=max))throw new LayoutError('This section cannot accept another widget',400);
    }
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
const safeAttr = value => escapeCanvas(String(value ?? '').trim());
const CANVAS_WRAPPERS = new Set(['div', 'header', 'nav', 'main', 'section', 'article', 'aside', 'footer']);

// Only this first-party script runs in an opaque-origin layout frame. Template
// scripts, handlers, URLs and markup are never copied into the scaffold.
function layoutCanvasClient(nonce, revision, parentOrigin, regularCss, hasTemplateSkin, labels) {
  const sections = new Map([...document.querySelectorAll('[data-bls-section]')].map(el => [el.dataset.blsSection,el]));
  const widgets = new Map([...document.querySelectorAll('[data-bls-widget]')].map(el => [el.dataset.blsWidget,el]));
  // The ordinary b:skin can also define layout geometry. Parse with the browser,
  // keep only structural properties, and scope ordinary rules to real wrappers.
  // Dedicated layout rules take precedence; never copy ordinary colors or effects.
  try {
    const sheet = new CSSStyleSheet();sheet.replaceSync(regularCss);
    const rules=[];
    const geometry=/^(?:display|(?:min-|max-)?width|(?:min-|max-)?inline-size|margin(?:-[\w-]+)?|padding(?:-[\w-]+)?|float|clear|(?:row-|column-)?gap|grid-template(?:-[\w-]+)?|grid-auto-[\w-]+|grid-(?:row|column)(?:-[\w-]+)?|flex(?:-[\w-]+)?|(?:align|justify|place)-(?:content|items|self)|order|--[\w-]+)$/;
    const walk=items=>{for(const rule of items){
      if(rule.type===CSSRule.MEDIA_RULE){if(matchMedia(rule.conditionText).matches)walk(rule.cssRules);continue;}
      if(rule.type!==CSSRule.STYLE_RULE)continue;
      const layoutRule=/body\s*#layout\b|#layout\b/.test(rule.selectorText);
      if(hasTemplateSkin&&!layoutRule)continue;
      let matches;try{matches=[...document.querySelectorAll(rule.selectorText)];}catch(_){continue;}
      const targets=matches.filter(el=>el.hasAttribute('data-bls-wrapper')||el.hasAttribute('data-bls-section')||el===document.documentElement||el===document.body);
      if(!targets.length)continue;
      const values=[];
      for(const prop of rule.style){const value=rule.style.getPropertyValue(prop);
        if(!geometry.test(prop)||/url\s*\(|image-set\s*\(/i.test(value)||prop==='display'&&!/^(?:block|inline-block|flow-root|grid|inline-grid|flex|inline-flex)$/.test(value.trim()))continue;
        values.push([prop,value,rule.style.getPropertyPriority(prop)]);
      }
      if(values.length)rules.push([targets,values,rule.selectorText]);
    }};
    walk(sheet.cssRules);
    // Match exact original selectors and cascade in a temporary sheet, but only
    // on wrapper IDs we generated: no arbitrary template selectors/control styling.
    let serial=0;
    const keys=new Map();
    const css=rules.map(([targets,values,authoredSelector])=>targets.map(el=>{
      if(!keys.has(el)){const key='g'+(++serial);keys.set(el,key);el.dataset.blsGeometry=key;}
      const selector='[data-bls-geometry="'+keys.get(el)+'"]';
      return selector+'{'+values.map(([p,v,priority])=>p+':'+v+(priority?' !important':'')+';').join('')+'}';
    }).join('\n')).join('\n');
    if(css){const style=document.createElement('style');style.textContent=css;document.head.insertBefore(style,document.querySelector('[data-template-skin]')||document.querySelector('[data-studio-canvas-colors]'));}
  } catch (_) { /* CSSOM unavailable: authored template-skin & semantic fallback still render. */ }
  // Authored layout skins often float two 50%-wide cards (or place cards in
  // adjacent grid tracks) with no gutter. Keep those exact tracks and give
  // only side-by-side widget lists a visible inset between card surfaces.
  const updateCardGutters=()=>{
    for(const section of sections.values()){
      const list=section.querySelector('.bls-sec-widgets');
      const rects=[...list.querySelectorAll(':scope > .bls-widget')].map(card=>card.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
      const adjacent=rects.some((a,i)=>rects.slice(i+1).some(b=>
        Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1&&
        (a.right<=b.left+1||b.right<=a.left+1)));
      list.toggleAttribute('data-bls-side-by-side',adjacent);
    }
  };
  let gutterFrame=0;
  const queueCardGutters=()=>{if(gutterFrame)return;gutterFrame=requestAnimationFrame(()=>{gutterFrame=0;updateCardGutters();});};
  updateCardGutters();
  addEventListener('resize',queueCardGutters);
  // A narrowly scoped gesture bridge handles fullscreen pan/pinch and the
  // remaining vertical movement near a normal layout boundary. Coordinates reported
  // by screenX/Y are stable while the parent scales the frame.
  let expanded=false,scale=1,touch=null,suppressClickUntil=0,lastDirectTap=null;
  // Resolve the real control first. Card text is also a convenient touch target
  // for the visible Move control, without changing the card's visual geometry.
  const actionAt=(target,allowContent=false)=>{
    const element=target?.nodeType===1?target:target?.parentElement;
    const direct=element?.closest('button[data-bls-action]');
    if(direct)return direct;
    if(!allowContent)return null;
    const content=element?.closest('.widget-content');
    const move=content?.closest('[data-bls-widget]')?.querySelector('button[data-bls-action="move"]');
    return move&&!move.hidden&&!move.disabled?move:null;
  };
  const usable=button=>Boolean(button?.isConnected&&!button.disabled&&!button.hidden);
  // Drag only from the dedicated grip. Ordinary card swipes still scroll,
  // and a short grip tap remains an accessible way to open the move dialog.
  let gripDrag=null,dragFrame=0;
  const acceptsDrop=new Map();
  const clearDragMark=d=>{d.mark?.classList.remove('bls-drop-section','bls-drop-before','bls-drop-after');d.mark=null;d.destination=null;};
  function resolveDrop(d,x,y){
    clearDragMark(d);
    const hit=document.elementFromPoint(x,y),section=hit?.closest('[data-bls-section]');
    if(!section||(!acceptsDrop.get(section.dataset.blsSection)&&section!==d.source))return;
    const list=section.querySelector('.bls-sec-widgets'),cards=[...list.querySelectorAll(':scope > [data-bls-widget]')];
    let index=cards.length,mark=section,kind='bls-drop-section';
    let card=hit.closest('[data-bls-widget]');
    if(!card||!cards.includes(card)){
      card=cards.find(el=>{const r=el.getBoundingClientRect();return y<r.top+r.height/2;});
    }
    if(card){
      const r=card.getBoundingClientRect(),side=list.hasAttribute('data-bls-side-by-side');
      const after=side&&y>=r.top&&y<=r.bottom?(getComputedStyle(list).direction==='rtl'?x<r.left+r.width/2:x>r.left+r.width/2):y>=r.top+r.height/2;
      index=cards.indexOf(card)+(after?1:0);mark=card;kind=after?'bls-drop-after':'bls-drop-before';
    }
    d.mark=mark;mark.classList.add(kind);d.destination={sectionId:section.dataset.blsSection,index};
  }
  function updateDrag(d,x,y){
    d.x=x;d.y=y;
    d.ghost.style.left=Math.max(0,Math.min(innerWidth-d.ghost.offsetWidth,x-d.offsetX))+'px';
    d.ghost.style.top=Math.max(0,Math.min(innerHeight-d.ghost.offsetHeight,y-d.offsetY))+'px';
    resolveDrop(d,x,y);
  }
  function scrollDrag(){
    dragFrame=0;const d=gripDrag;if(!d?.active)return;
    const edge=Math.min(100,innerHeight*.15),y=d.y;
    const amount=y<edge?-Math.min(20,(edge-y)*.25):y>innerHeight-edge?Math.min(20,(y-innerHeight+edge)*.25):0;
    if(amount){const before=scrollY;window.scrollBy(0,amount);if(scrollY!==before)resolveDrop(d,d.x,d.y);}
    dragFrame=requestAnimationFrame(scrollDrag);
  }
  function finishGrip(event,commit=false){
    const d=gripDrag;if(!d)return;
    gripDrag=null;
    if(d.active){
      if(commit&&usable(d.button)&&event)updateDrag(d,event.clientX,event.clientY);
      const destination=d.destination;
      clearDragMark(d);d.ghost.remove();d.card.classList.remove('bls-drag-source');document.documentElement.classList.remove('bls-grip-dragging');
      if(dragFrame){cancelAnimationFrame(dragFrame);dragFrame=0;}
      if(commit&&usable(d.button)&&destination)send('drop',d.button.dataset.blsId,destination);
    }else if(commit&&usable(d.button)){
      send('move',d.button.dataset.blsId);
    }
    lastDirectTap={button:d.button,at:performance.now()};
    // Pointer capture identifies the specific grip; never suppress a later
    // independent pencil/eye click merely because the grip was just used.
    suppressClickUntil=0;
    if(d.button.hasPointerCapture?.(d.pointerId))try{d.button.releasePointerCapture(d.pointerId);}catch(_){}
  }
  document.addEventListener('pointerdown',event=>{
    if(gripDrag&&!event.isPrimary){finishGrip(null);return;}
    const button=actionAt(event.target);
    if(!event.isPrimary||event.button!==0||!usable(button)||button.dataset.blsAction!=='move')return;
    const card=button.closest('[data-bls-widget]'),source=card?.closest('[data-bls-section]');if(!source)return;
    const r=card.getBoundingClientRect();
    gripDrag={button,card,source,pointerId:event.pointerId,startX:event.screenX,startY:event.screenY,offsetX:event.clientX-r.left,offsetY:event.clientY-r.top,active:false,mark:null,destination:null};
    touch=null;suppressClickUntil=0;
    try{button.focus({preventScroll:true});button.setPointerCapture(event.pointerId);}catch(_){}
    if(event.cancelable)event.preventDefault();
  },{capture:true,passive:false});
  document.addEventListener('pointermove',event=>{
    const d=gripDrag;if(!d||event.pointerId!==d.pointerId)return;
    if(!usable(d.button)){finishGrip(null);return;}
    if(!d.active){
      if(Math.hypot(event.screenX-d.startX,event.screenY-d.startY)<5)return;
      d.active=true;const r=d.card.getBoundingClientRect(),ghost=document.createElement('div');
      ghost.className='bls-drag-ghost';ghost.setAttribute('aria-hidden','true');ghost.dir=d.card.closest('.bls-sec-inner')?.dir||'auto';
      ghost.style.width=r.width+'px';ghost.style.height=r.height+'px';ghost.textContent=d.card.querySelector('.bls-wt strong')?.textContent||d.button.dataset.blsId;
      d.ghost=ghost;document.body.append(ghost);d.card.classList.add('bls-drag-source');document.documentElement.classList.add('bls-grip-dragging');
      dragFrame=requestAnimationFrame(scrollDrag);
    }
    if(event.cancelable)event.preventDefault();
    updateDrag(d,event.clientX,event.clientY);
  },{capture:true,passive:false});
  document.addEventListener('pointerup',event=>{if(gripDrag?.pointerId===event.pointerId){if(event.cancelable)event.preventDefault();finishGrip(event,true);}},{capture:true,passive:false});
  for(const type of ['pointercancel','lostpointercapture'])document.addEventListener(type,event=>{if(gripDrag?.pointerId===event.pointerId)finishGrip(null);},true);
  addEventListener('blur',()=>finishGrip(null));
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&gripDrag){finishGrip(null);event.preventDefault();}});
  document.addEventListener('contextmenu',event=>{if(gripDrag||actionAt(event.target)?.dataset.blsAction==='move')event.preventDefault();});

  const gesture=(action,values)=>parent.postMessage({channel:'bls-layout-gesture',nonce,revision,action,...values},parentOrigin);
  const touchDistance=(a,b)=>Math.hypot(a.screenX-b.screenX,a.screenY-b.screenY);
  const setTouch=list=>{
    if(list.length>=2)touch={kind:'pinch',distance:touchDistance(list[0],list[1])};
    else if(list.length===1)touch={kind:'single',x:list[0].screenX,y:list[0].screenY,moved:false};
    else touch=null;
  };
  addEventListener('message',event=>{
    const msg=event.data;
    if(event.source!==parent||event.origin!==parentOrigin||!msg||msg.channel!=='bls-layout-gesture-state'||msg.nonce!==nonce||msg.revision!==revision||typeof msg.expanded!=='boolean'||!Number.isFinite(msg.scale)||msg.scale<=0||msg.scale>2)return;
    expanded=msg.expanded;scale=msg.scale;const density=msg.largeCards===true;if(document.documentElement.hasAttribute('data-bls-large-cards')!==density){document.documentElement.toggleAttribute('data-bls-large-cards',msg.largeCards===true);queueCardGutters();}document.documentElement.style.touchAction=expanded?'none':'';
    document.body.style.touchAction=expanded?'none':'';
    if(!expanded&&touch?.kind==='pinch'){touch=null;suppressClickUntil=0;}
    if(expanded&&Number.isFinite(msg.scrollY)&&msg.scrollY>=0)window.scrollTo(0,msg.scrollY);
  });
  addEventListener('touchstart',event=>{
    if(gripDrag&&event.touches.length===1){touch=null;return;}
    if(gripDrag)finishGrip(null);
    if(!expanded&&event.touches.length!==1){touch=null;return;}
    setTouch(event.touches);
    if(event.touches.length===1&&touch?.kind==='single'){
      const button=actionAt(event.target,true);
      if(usable(button)){
        touch.button=button;touch.startX=event.touches[0].screenX;touch.startY=event.touches[0].screenY;
        // A fresh finger-down is a new gesture, not the ghost click left over
        // from a previous drag/pinch. Do not discard a deliberate quick tap.
        suppressClickUntil=0;
      }
    }
    if(expanded&&event.touches.length>=2){event.preventDefault();suppressClickUntil=performance.now()+600;}
  },{passive:false});
  addEventListener('touchmove',event=>{
    if(gripDrag){if(event.cancelable)event.preventDefault();return;}
    if(!touch)return;
    const list=event.touches;
    if(!expanded){
      // Native scrolling remains in charge in the interior. Chromium can
      // latch a touch to the opaque iframe for its entire gesture; when a
      // swipe starts within reach of an edge, transfer only the unconsumed
      // vertical distance to the verified parent within the same gesture.
      if(list.length!==1||touch.kind!=='single'){touch=null;return;}
      if(touch.normal==='native')return;
      const a=list[0],dx=a.screenX-touch.x,dy=a.screenY-touch.y,scroller=document.scrollingElement;
      if(!touch.normal){
        if(Math.hypot(dx,dy)<5)return;
        const remaining=dy<0?scroller.scrollHeight-scroller.clientHeight-scroller.scrollTop:scroller.scrollTop;
        if(Math.abs(dy)<=Math.abs(dx)||remaining<=1||remaining>Math.min(innerHeight*.65,160/scale)||!event.cancelable){touch.normal='native';touch.moved=true;return;}
        touch.normal='manual';
      }
      if(!event.cancelable)return;
      event.preventDefault();touch.moved=true;touch.x=a.screenX;touch.y=a.screenY;
      const wanted=-dy/scale,before=scroller.scrollTop;
      scroller.scrollTop+=wanted;
      const consumed=scroller.scrollTop-before,left=(wanted-consumed)*scale;
      if(Math.abs(left)>.5)gesture('chain',{dy:left});
      suppressClickUntil=performance.now()+350;
      return;
    }
    if(list.length>=2){
      if(touch.kind!=='pinch'){setTouch(list);return;}
      const a=list[0],b=list[1],distance=touchDistance(a,b),factor=distance/touch.distance;
      if(distance>5&&touch.distance>5&&Number.isFinite(factor)){
        event.preventDefault();gesture('pinch',{factor,x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,scrollY:window.scrollY});
        touch.distance=distance;suppressClickUntil=performance.now()+600;
      }
    }else if(list.length===1){
      if(touch.kind!=='single'){setTouch(list);return;}
      const a=list[0],dx=a.screenX-touch.x,dy=a.screenY-touch.y;
      if(touch.moved||Math.hypot(dx,dy)>4){event.preventDefault();touch.moved=true;touch.x=a.screenX;touch.y=a.screenY;gesture('pan',{dx});window.scrollBy(0,-dy/scale);suppressClickUntil=performance.now()+350;}
    }
  },{passive:false});
  const endTouch=event=>{
    if(gripDrag){if(event.cancelable)event.preventDefault();return;}
    const current=touch;
    // Android WebViews can drop synthesized clicks after scrolling a scaled
    // iframe. Activate a clean, stationary single-finger tap on touchend;
    // never activate a swipe, pinch, cancel, or a different/disabled control.
    const changed=event.changedTouches?.[0];
    const cleanTap=event.type==='touchend'&&event.touches.length===0&&event.changedTouches.length===1&&current?.kind==='single'&&!current.moved&&!current.normal&&usable(current.button)&&changed&&Math.hypot(changed.screenX-current.startX,changed.screenY-current.startY)<=5;
    if(cleanTap){
      if(event.cancelable)event.preventDefault();
      lastDirectTap={button:current.button,at:performance.now()};
      send(current.button.dataset.blsAction,current.button.dataset.blsId);
      touch=null;return;
    }
    if(expanded&&(current?.kind==='pinch'||current?.moved)||!expanded&&current?.normal==='manual'){if(event.cancelable)event.preventDefault();suppressClickUntil=performance.now()+350;}
    if(expanded)setTouch(event.touches);else touch=null;
  };
  addEventListener('touchend',endTouch,{passive:false});addEventListener('touchcancel',endTouch,{passive:false});
  addEventListener('wheel',event=>{
    if(!expanded||!event.ctrlKey)return;event.preventDefault();
    gesture('pinch',{factor:Math.exp(Math.max(-100,Math.min(100,-event.deltaY))*.008),x:event.clientX,y:event.clientY,scrollY:window.scrollY});
  },{passive:false});
  const send=(action,id,extra={})=>parent.postMessage({channel:'bls-layout',nonce,revision,action,id,...extra},parentOrigin);
  document.addEventListener('click',event=>{
    const button=actionAt(event.target);
    if(!usable(button))return;
    const now=performance.now();
    // Only suppress the synthesized duplicate of a direct finger tap, not
    // keyboard activation or the next independent clean touch gesture.
    const duplicate=event.detail!==0&&lastDirectTap?.button===button&&now-lastDirectTap.at<650;
    if(duplicate||(event.detail!==0&&now<suppressClickUntil)){event.preventDefault();return;}
    send(button.dataset.blsAction,button.dataset.blsId);
  });
  addEventListener('message',event=>{
    const msg=event.data;
    if(event.source!==parent||event.origin!==parentOrigin||!msg||msg.channel!=='bls-layout-state'||msg.nonce!==nonce||msg.revision!==revision||!Array.isArray(msg.sections))return;
    const seen=new Set(),seenSections=new Set();
    for(const sec of msg.sections){if(!sec||!sections.has(sec.id)||seenSections.has(sec.id)||!Array.isArray(sec.widgets))return;seenSections.add(sec.id);for(const w of sec.widgets){if(!w||!widgets.has(w.id)||seen.has(w.id)||typeof w.title!=='string'||typeof w.visible!=='boolean'||w.movable!==undefined&&typeof w.movable!=='boolean')return;seen.add(w.id);}}
    if(seen.size!==widgets.size||seenSections.size!==sections.size)return;
    let geometryChanged=false;
    for(const sec of msg.sections){
      const el=sections.get(sec.id),list=el.querySelector('.bls-sec-widgets');let previous=null;
      acceptsDrop.set(sec.id,Boolean(sec.allowAdd));
      for(const w of sec.widgets){const card=widgets.get(w.id),eye=card.querySelector('[data-bls-action="visibility"]');
        const title=card.querySelector('.bls-wt strong'),nextTitle=w.title||card.dataset.type;
        if(title.textContent!==nextTitle){title.textContent=nextTitle;title.title=nextTitle;geometryChanged=true;}
        if(card.classList.contains('is-hidden')===w.visible){card.classList.toggle('is-hidden',!w.visible);}
        if(eye){const pressed=String(!w.visible),label=w.visible?labels.hide:labels.show;if(eye.getAttribute('aria-pressed')!==pressed)eye.setAttribute('aria-pressed',pressed);if(eye.getAttribute('aria-label')!==label){eye.setAttribute('aria-label',label);eye.title=label;}if(eye.disabled!==!!msg.disabled)eye.disabled=!!msg.disabled;}
        const pencil=card.querySelector('[data-bls-action="edit"]');if(pencil&&pencil.disabled!==!!msg.disabled)pencil.disabled=!!msg.disabled;
        const move=card.querySelector('[data-bls-action="move"]'),lock=card.querySelector('.bls-lock'),movable=w.movable??!card.classList.contains('is-locked');
        if(move){if(move.hidden===movable){move.hidden=!movable;geometryChanged=true;}if(move.disabled!==!!msg.disabled)move.disabled=!!msg.disabled;}
        if(lock&&lock.hidden!==movable){lock.hidden=movable;geometryChanged=true;}
        const next=previous?previous.nextElementSibling:list.firstElementChild;
        if(next!==card){list.insertBefore(card,next);geometryChanged=true;}
        previous=card;
      }
      const add=el.querySelector('[data-bls-action="add"]'),disabled=!!msg.disabled||!sec.allowAdd;if(add&&add.disabled!==disabled)add.disabled=disabled;
      const empty=el.querySelector('.bls-empty'),hidden=!!sec.widgets.length||!!sec.allowAdd;if(empty&&empty.hidden!==hidden){empty.hidden=hidden;geometryChanged=true;}
    }
    if(gripDrag&&!usable(gripDrag.button))finishGrip(null);
    if(geometryChanged)queueCardGutters();
  });
  send('ready','');
}
// Blogger's layout canvas can have a fixed authored axis, even when the
// published blog and Studio controls are RTL. Only an explicit root layout
// rule can override the blog direction; ordinary theme styles never do.
function authoredLayoutDirection(css, fallback) {
  let explicit='', alignment='';
  for (const match of String(css).replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/(?:^|[{}])\s*body\s*#layout\s*\{([^{}]*)\}/gi)) {
    const declarations=match[1];
    for(const m of declarations.matchAll(/(?:^|;)\s*direction\s*:\s*(ltr|rtl)\b/gi))explicit=m[1].toLowerCase();
    for(const m of declarations.matchAll(/(?:^|;)\s*text-align\s*:\s*(left|right)\b/gi))alignment=m[1].toLowerCase();
  }
  return explicit||(alignment==='left'?'ltr':alignment==='right'?'rtl':fallback);
}
export function renderLayoutCanvas(xml, { direction = 'rtl', title = 'Layout', language = 'en', uiDirection = direction, theme = '', bridge = null, labels = {} } = {}) {
  const tree = parseXml(xml);
  let compiled=compileTemplateSkin(xml,direction);
  const layoutDirection=authoredLayoutDirection(compiled.css,direction);
  if(layoutDirection!==direction)compiled=compileTemplateSkin(xml,layoutDirection);
  const {css,hasTemplateSkin,geometryCss,variables}=compiled;
  // Evaluate only the wrapper name/id/class with known skin values. Conditions
  // don't remove editable sections from the layout outline. No template code runs.
  const expressionScope={skin:{vars:variables},vars:variables,blog:{languageDirection:direction}};
  const attribute=(node,key)=>{const a=node.attributes||{};if(a['expr:'+key])try{const value=evaluate(a['expr:'+key],expressionScope);if(typeof value==='string')return value;}catch(_){}return a[key]||'';};
  const wrapperName=node=>node.name==='b:tag'?String(attribute(node,'name')).toLowerCase():node.name;
  const words={add:'Add a widget',edit:'Edit widget',move:'Move widget',hide:'Hide widget',show:'Show widget',locked:'Locked',closed:'Adding unavailable',empty:'Empty section',noSections:'No b:section elements found in this template.',skin:'b:template-skin active',fallback:'No b:template-skin (default layout)',...labels};
  const editable=collect(tree).problems.length===0;
  const validBridge=bridge && /^[\da-f-]{16,64}$/i.test(bridge.nonce) && /^[\da-f-]{16,64}$/i.test(bridge.scriptNonce) && typeof bridge.origin==='string';
  const icons={move:'<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="3"/>',edit:'<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/>',visibility:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="bls-eye-slash" d="m4 4 16 16"/>',add:'<path d="M12 5v14M5 12h14"/>'};
  const action=(name,id,label,extra='')=>validBridge&&editable?'<button type="button" class="bls-action bls-'+name+'" data-bls-action="'+name+'" data-bls-id="'+escapeCanvas(id)+'" aria-label="'+escapeCanvas(label)+'" title="'+escapeCanvas(label)+'" '+extra+'><svg viewBox="0 0 24 24" aria-hidden="true">'+icons[name]+'</svg>'+(name==='add'?'<span>'+escapeCanvas(label)+'</span>':'')+'</button>':'';
  const sectionMemo=new WeakMap();
  const hasSection = node => {
    if(node?.type!=='element')return false;
    if(sectionMemo.has(node))return sectionMemo.get(node);
    const result=node.name==='b:section'||(node.children||[]).some(hasSection);
    sectionMemo.set(node,result);return result;
  };
  const renderWidgetBox = w => {
    const id = w.attributes.id || '', type = w.attributes.type || 'Widget', locked = w.attributes.locked === 'true', hidden = w.attributes.visible === 'false';
    const cls = ['bls-widget','draggable-widget','widget',type,locked?'is-locked':'',hidden?'is-hidden':''].filter(Boolean).join(' ');
    return '<div class="'+escapeCanvas(cls)+'"'+(id?' id="'+escapeCanvas(id)+'"':'')+' data-bls-widget="'+escapeCanvas(id)+'" data-type="'+escapeCanvas(type)+'"><div class="widget-content"><div class="bls-wt"><strong dir="auto" title="'+escapeCanvas(w.attributes.title||type)+'">'+escapeCanvas(w.attributes.title||type)+'</strong>'+(locked?'<span class="bls-lock" title="'+escapeCanvas(words.locked)+'" aria-label="'+escapeCanvas(words.locked)+'"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span>':'')+'</div><div class="bls-wm layout-widget-description" dir="ltr" title="'+escapeCanvas(type+' · '+id)+'"><bdi dir="ltr">'+escapeCanvas(type)+'</bdi> · <bdi dir="ltr">'+escapeCanvas(id)+'</bdi></div></div><div class="bls-widget-tools">'+action('visibility',id,hidden?words.show:words.hide,'aria-pressed="'+String(hidden)+'"')+action('edit',id,words.edit)+action('move',id,words.move,locked?'hidden':'')+'</div></div>';
  };
  const renderSectionBox = s => {
    const id=s.attributes.id||'',extraCls=safeAttr(s.attributes.class||''),name=s.attributes.name||id||'Section';
    const widgets=(s.children||[]).filter(c=>c.type==='element'&&c.name==='b:widget');
    const max=Number.parseInt(s.attributes.maxwidgets,10),closed=/^(false|no)$/i.test(s.attributes.showaddelement||'')||(max>0&&widgets.length>=max);
    const add=action('add',id,words.add,closed?'disabled':'');
    return '<div class="section bls-section'+(extraCls?' '+extraCls:'')+'"'+(id?' id="'+escapeCanvas(id)+'"':'')+' data-bls-section="'+escapeCanvas(id)+'"><div class="bls-sec-inner" dir="'+(uiDirection==='rtl'?'rtl':'ltr')+'"><h4 class="bls-sec-head"><strong class="bls-sec-title" dir="auto">'+escapeCanvas(name)+'</strong>'+(name!==id?'<code dir="ltr">'+escapeCanvas(id)+'</code>':'')+'</h4><div class="bls-sec-widgets">'+widgets.map(renderWidgetBox).join('')+'<div class="bls-empty"'+(widgets.length||(!closed&&add)?' hidden':'')+'>'+escapeCanvas(words.empty)+'</div></div>'+(add||'')+'</div></div>';
  };
  const walk = node => {
    if (!hasSection(node)) return '';
    if (node.name==='b:section') return renderSectionBox(node);
    const inner=(node.children||[]).map(walk).join('');
    if(!inner)return '';
    const name=wrapperName(node);
    if(CANVAS_WRAPPERS.has(name)){
      const id=safeAttr(attribute(node,'id')),cls=safeAttr(attribute(node,'class'));
      // Semantic sibling columns are a safe layout fallback, not a guessed
      // arbitrary section grouping. Authored geometry can override the fallback.
      const children=node.children.filter(c=>c.type==='element'&&hasSection(c));
      const columns=!hasTemplateSkin&&children.some(c=>wrapperName(c)==='main')&&children.some(c=>wrapperName(c)==='aside');
      return '<'+name+' data-bls-wrapper'+(columns?' data-bls-columns':'')+(id?' id="'+id+'"':'')+(cls?' class="'+cls+'"':'')+'>'+inner+'</'+name+'>';
    }
    return inner;
  };
  const findBody = node => {
    if(node.type==='element'&&node.name==='body')return node;
    for(const child of node.children||[]){const found=findBody(child);if(found)return found;}return null;
  };
  const bodyNode=findBody(tree)||tree,bodyClass=safeAttr(attribute(bodyNode,'class'));
  const content=(bodyNode.children||[]).map(walk).join('')||'<div class="bls-empty">'+escapeCanvas(words.noSections)+'</div>';
  const dir = layoutDirection === 'ltr' ? 'ltr' : 'rtl';
  const baseCss = `
*{box-sizing:border-box}
html,body#layout{margin:0;padding:0;color:#182524;font:14px/1.4 "Inter","Segoe UI","Noto Sans Arabic",Tahoma,system-ui,sans-serif;min-height:100%;background:#f8faf9}
body#layout{padding:12px}
body#layout::after{content:"";display:table;clear:both}
[data-bls-wrapper]{min-width:0}
[data-bls-columns]{display:grid;grid-template-columns:minmax(0,2.2fr) minmax(0,1fr);gap:12px;align-items:start}
.bls-canvas-bar{display:flex;justify-content:space-between;gap:8px;margin-block-end:12px;padding:8px 12px;border:1px solid #dbe4e1;border-radius:8px}
.bls-skin-pill{font-size:12px}
body#layout .bls-section{display:block;margin:7px 0;padding:8px;border:1px solid #c5d1ce;border-radius:8px;min-width:0}
body#layout .bls-sec-head{display:flex;align-items:center;justify-content:space-between;gap:5px;margin:0 0 7px;min-width:0}
body#layout .bls-sec-title{font-size:14px;font-weight:700;overflow-wrap:anywhere}
body#layout .bls-sec-head code,body#layout .bls-wm code{font:11px ui-monospace,monospace;direction:ltr;overflow-wrap:anywhere}
body#layout .bls-sec-widgets{display:flow-root;min-width:0}
body#layout .bls-sec-widgets[data-bls-side-by-side]>.bls-widget.is-hidden{position:relative}
body#layout .bls-sec-widgets[data-bls-side-by-side]>.bls-widget.is-hidden::after{content:"";position:absolute;inset:0;border:1px dashed var(--bls-line);border-radius:6px;pointer-events:none}
body#layout .bls-sec-widgets > .bls-widget + .bls-widget{margin-block-start:6px}
body#layout .bls-widget{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin:0;padding:7px 8px;min-width:0;border:1px solid #d0ddda;border-radius:6px}
body#layout .bls-widget .widget-content{display:block;min-width:0;flex:1 1 60px;padding:0;margin:0;width:auto}
body#layout .bls-wt{display:flex;align-items:center;gap:5px;min-width:0}
body#layout .bls-wt strong{font-size:13px;line-height:1.35;overflow-wrap:anywhere}
body#layout .bls-wm{display:flex;gap:6px;flex-wrap:wrap;margin-top:2px;font-size:11px;line-height:1.2}
body#layout .bls-widget-tools{display:flex;gap:3px;flex:0 0 auto;margin:0}
body#layout .bls-action{display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:5px;border:1px solid transparent;background:transparent;min-width:36px;height:36px;padding:6px;color:var(--bls-accent);font:inherit;font-size:12px;font-weight:600;cursor:pointer}
body#layout .bls-action svg{display:block;width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0}
body#layout .bls-action:focus-visible{outline:2px solid var(--bls-accent);outline-offset:2px}
body#layout .bls-action:hover:not(:disabled){background:var(--bls-accent-soft);border-color:var(--bls-line)}
body#layout .bls-action:disabled{opacity:.42;cursor:default}
body#layout .bls-add{width:100%;margin:7px 0 0;border:1px dashed var(--bls-line);height:34px}
body#layout .bls-add:disabled{display:none}
body#layout .bls-lock{font-size:10px}
body#layout .bls-eye-slash{display:none}
body#layout .is-hidden .bls-eye-slash{display:block}
body#layout .bls-widget.is-hidden{border-style:dashed}
body#layout .bls-empty{padding:8px;border:1px dashed #bfcfcb;border-radius:5px;text-align:center;font-size:12px}
[hidden]{display:none!important}
`.trim();
  // The template skin retains its complete geometry. These colors only style the generated Studio scaffold;
  // a template may paint light backgrounds even in a dark Studio, so make text and surfaces coherent.
  const studioColors = `
:root{--bls-bg:#f8faf9;--bls-panel:#fff;--bls-card:#eef4f2;--bls-ink:#182524;--bls-muted:#586966;--bls-line:#c5d1ce;--bls-accent:#16746b;--bls-accent-soft:#e3f4f0}
@media(prefers-color-scheme:dark){:root:not([data-theme="light"]){--bls-bg:#1e1e1e;--bls-panel:#252526;--bls-card:#2d2d30;--bls-ink:#fffdfc;--bls-muted:#b5b5bb;--bls-line:#545454;--bls-accent:#9ee8de;--bls-accent-soft:#20453f}}
:root[data-theme="dark"]{--bls-bg:#1e1e1e;--bls-panel:#252526;--bls-card:#2d2d30;--bls-ink:#fffdfc;--bls-muted:#b5b5bb;--bls-line:#545454;--bls-accent:#9ee8de;--bls-accent-soft:#20453f}
html,body#layout{background-color:var(--bls-bg)!important;color:var(--bls-ink)!important}
body#layout .bls-canvas-bar{background-color:var(--bls-panel)!important;color:var(--bls-muted)!important;border-color:var(--bls-line)!important}
body#layout .bls-canvas-bar strong,body#layout .bls-sec-title,body#layout .bls-wt strong{color:var(--bls-ink)!important}
body#layout .bls-skin-pill{background-color:var(--bls-accent-soft)!important;color:var(--bls-accent)!important;border-color:var(--bls-line)!important}
html body#layout div.section.bls-section{background-color:var(--bls-panel)!important;border-color:var(--bls-line)!important}
html body#layout .widget.bls-widget{background-color:var(--bls-card)!important;color:var(--bls-ink)!important;border-color:var(--bls-line)!important}
body#layout .bls-widget.is-hidden{opacity:1!important;border-style:dashed}
body#layout .bls-widget.is-hidden .bls-wt strong,body#layout .bls-wm{color:var(--bls-muted)!important}
body#layout .bls-sec-meta code,body#layout .bls-wm code,body#layout .bls-badge:not(.bls-warn){background-color:var(--bls-bg)!important;color:var(--bls-muted)!important;border-color:var(--bls-line)!important}
body#layout .bls-sec-head code{color:var(--bls-muted)!important}
html body#layout .bls-widget-tools .bls-action,html body#layout .bls-sec-inner > .bls-add{color:var(--bls-accent)!important}
body#layout .bls-empty{background-color:var(--bls-bg)!important;color:var(--bls-muted)!important;border-color:var(--bls-line)!important}
`.trim();
  // Mobile fullscreen overview: increase the actual card content/height, not
  // the virtual canvas width or authored column topology. The zoom gesture
  // scales those same cards continuously; it never toggles this density.
  const overviewCss=`
/* The template controls all section widths and positions. Studio controls only
   the cards, labels, actions and contrast drawn inside those sections. */
html body#layout{scrollbar-width:thin;scrollbar-color:var(--bls-line) var(--bls-bg)}
html body#layout::-webkit-scrollbar{width:6px!important;height:6px!important}
html body#layout::-webkit-scrollbar-track{background:var(--bls-bg)!important}
html body#layout::-webkit-scrollbar-thumb{background:var(--bls-line)!important;border-radius:5px!important}
html body#layout .bls-widget{box-sizing:border-box!important;align-items:center!important;flex-wrap:nowrap!important;gap:7px!important;min-width:0!important;overflow:hidden!important}
html body#layout .bls-widget .widget-content{flex:1 1 0!important;min-width:0!important;overflow:hidden!important}
html body#layout .bls-widget .bls-wt{min-width:0;align-items:flex-start;gap:4px}
html body#layout .bls-widget .bls-wt strong{unicode-bidi:isolate;min-width:0;max-width:100%;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:600}
/* Interface alignment is physical; label direction remains auto for text reading.
   A third tool belongs with the existing eye and pencil, never in the title. */
html body#layout .bls-sec-inner[dir=rtl] .bls-widget{direction:rtl}
html body#layout .bls-sec-inner[dir=ltr] .bls-widget{direction:ltr}
html body#layout .bls-sec-inner[dir=rtl] .bls-wt{direction:rtl;justify-content:flex-start}
html body#layout .bls-sec-inner[dir=ltr] .bls-wt{direction:ltr;justify-content:flex-start}
html body#layout .bls-sec-inner[dir=rtl] .bls-wt strong{text-align:right!important}
html body#layout .bls-sec-inner[dir=ltr] .bls-wt strong{text-align:left!important}

html body#layout .bls-widget .bls-wm{unicode-bidi:isolate;display:block;min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;line-height:1.25;white-space:nowrap;text-align:left}
html body#layout .bls-sec-inner[dir=rtl] .bls-wm{text-align:right}
html body#layout .bls-lock{display:grid;place-items:center;flex:0 0 16px;height:16px;color:var(--bls-muted)}
html body#layout .bls-lock svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}

html body#layout .bls-widget-tools{flex:0 0 auto;align-items:center;gap:2px;margin:0!important}
html body#layout .bls-widget-tools .bls-action{flex:0 0 32px;width:32px!important;min-width:32px!important;height:32px!important;padding:4px!important}


html body#layout .widget.bls-widget{min-height:58px!important;height:58px!important;padding:7px 8px!important;border:2px solid transparent!important;background-clip:padding-box!important;box-shadow:inset 0 0 0 1px var(--bls-line)!important;border-radius:8px!important}
html body#layout .bls-widget.is-hidden{outline:1px dashed var(--bls-line);outline-offset:-4px}
html body#layout .bls-sec-widgets[data-bls-side-by-side]>.widget.bls-widget{border-inline-width:8px!important;border-radius:14px / 8px!important}
html body#layout .bls-sec-widgets[data-bls-side-by-side]>.bls-widget.is-hidden{outline:none!important;box-shadow:inset 0 0 0 1px var(--bls-line)!important}
html body#layout .bls-widget .bls-wt strong{font-size:14px!important;line-height:1.15!important}
html body#layout .bls-widget .bls-wm,html body#layout .bls-widget .bls-wm code{font-size:11px!important}
html body#layout .bls-section h4.bls-sec-head{justify-content:center;gap:5px;padding:5px 6px!important;margin:0 0 7px!important;border:1px solid var(--bls-line)!important;border-radius:6px!important;background:var(--bls-bg)!important;text-align:center!important}
html body#layout .bls-section .bls-sec-title{font-size:15px!important;line-height:1.25;font-weight:600}
html body#layout .bls-sec-inner>.bls-add{min-height:34px!important;font-size:13px!important}
html[data-bls-large-cards] body#layout .bls-section .bls-sec-title{font-size:19px!important;line-height:1.25}
html[data-bls-large-cards] body#layout .bls-section .bls-sec-head code,html[data-bls-large-cards] body#layout .bls-widget .bls-wm code{font-size:14px!important;line-height:1.25}
html[data-bls-large-cards] body#layout .bls-widget{min-height:80px!important;height:80px!important;padding:8px 9px!important;gap:5px!important}
html[data-bls-large-cards] body#layout .bls-widget .bls-wt strong{font-size:18px!important;line-height:1.15!important}
html[data-bls-large-cards] body#layout .bls-widget .bls-wm{font-size:14px!important;line-height:1.25}
html[data-bls-large-cards] body#layout .bls-widget-tools .bls-action{flex-basis:39px;width:39px!important;min-width:39px!important;height:39px!important;padding:4px!important}
html[data-bls-large-cards] body#layout .bls-action svg{width:23px!important;height:23px!important}
html[data-bls-large-cards] body#layout .bls-sec-inner>.bls-add{height:43px!important;font-size:16px!important}
html[data-bls-large-cards] body#layout .bls-lock svg{width:15px;height:15px}
html[data-bls-large-cards] body#layout .bls-empty{font-size:16px!important}
@media(hover:none){html body#layout .bls-action:hover:not(:disabled){background:transparent;border-color:transparent}}
`.trim();
  const dragCss=`
html body#layout .bls-widget-tools .bls-move{touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;cursor:grab}
html body#layout .bls-widget-tools .bls-move:active{cursor:grabbing}
html.bls-grip-dragging,html.bls-grip-dragging *{user-select:none!important;-webkit-user-select:none!important;-webkit-touch-callout:none!important;cursor:grabbing!important}
html body#layout .bls-drag-source{opacity:.45!important}
html body#layout .bls-drop-section{outline:2px dashed var(--bls-accent)!important;outline-offset:-3px}
html body#layout .bls-drop-before{box-shadow:0 -3px 0 var(--bls-accent),inset 0 0 0 1px var(--bls-line)!important}
html body#layout .bls-drop-after{box-shadow:0 3px 0 var(--bls-accent),inset 0 0 0 1px var(--bls-line)!important}
html body#layout .bls-drag-ghost{position:fixed!important;z-index:2147483647!important;inset:auto;margin:0!important;box-sizing:border-box;display:flex;align-items:center;padding:10px 16px;overflow:hidden;pointer-events:none!important;opacity:.94;color:var(--bls-ink);background:var(--bls-card);border:2px solid var(--bls-accent);border-radius:8px;box-shadow:0 6px 22px #0005;font-size:16px;font-weight:600}
`.trim();
  const safeTitle=escapeCanvas(title);
  const pill=hasTemplateSkin?'<span class="bls-skin-pill">'+escapeCanvas(words.skin)+'</span>':'<span class="bls-skin-pill none">'+escapeCanvas(words.fallback)+'</span>';
  const script=validBridge?'<script nonce="'+escapeCanvas(bridge.scriptNonce)+'">('+layoutCanvasClient.toString()+')('+[bridge.nonce,revisionOf(xml),bridge.origin,geometryCss,hasTemplateSkin,words].map(v=>JSON.stringify(v).replace(/</g,'\\u003c')).join(',')+')</script>':'';
  const bar=validBridge?'':'<div class="bls-canvas-bar"><strong>body#layout · '+safeTitle+'</strong>'+pill+'</div>';
  return '<!doctype html><html lang="'+escapeCanvas(language)+'" dir="'+dir+'"'+(['light','dark'].includes(theme)?' data-theme="'+theme+'"':'')+'><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+safeTitle+' · Layout</title><style>'+baseCss+'</style>'+(css?'<style data-template-skin="1">'+css+'</style>':'')+'<style data-studio-canvas-colors="1">'+studioColors+'</style><style data-studio-layout-overview="1">'+overviewCss+'</style>'+(validBridge?'<style data-studio-layout-drag="1">'+dragCss+'</style>':'')+'</head><body id="layout"'+(bodyClass?' class="'+bodyClass+'"':'')+'>'+bar+content+script+'</body></html>';
}
