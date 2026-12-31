import {htmlEntities} from './html-entities.js';
// Dependency-free XML tokenizer with source positions. DTD/entity expansion is intentionally disabled.
export class XmlSyntaxError extends Error {
  constructor(message, source, offset) {
    const prefix = source.slice(0, offset);
    const line = prefix.split('\n').length;
    const column = prefix.length - prefix.lastIndexOf('\n');
    super(`${message} at ${line}:${column}`);
    this.name = 'XmlSyntaxError'; this.line = line; this.column = column; this.offset = offset;
  }
}
const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decode(value, source, offset, raw = false) {
  return value.replace(/&(#[xX][\da-fA-F]+|#\d+|[\w.-]+);/g, (full, name, pos) => {
    if (Object.hasOwn(named, name)) return named[name];
    if (name.startsWith('#')) {
      const n = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      if (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff)) return String.fromCodePoint(n);
    }
    if (!name.startsWith('#')) {
      if (raw) return full; // HTML's named entities are literal in raw JS and CSS.
      if (Object.hasOwn(htmlEntities, name)) return htmlEntities[name];
    }
    throw new XmlSyntaxError(`Unsupported XML entity ${full}`, source, offset + pos);
  });
}
export function parseXml(source) {
  const root = { type: 'root', children: [], start: 0, end: source.length };
  const stack = [root]; let i = 0, rawBoundary = null;
  const fail = (msg, at = i) => { throw new XmlSyntaxError(msg, source, at); };
  const add = node => stack.at(-1).children.push(node);
  // Inline JS/CSS in hybrid themes can contain unescaped "<" and literal tags
  // in strings. Recognize only the Blogger control tags, CDATA, and the raw
  // element's closing tag while scanning. CDATA is still the unambiguous way
  // to embed a literal Blogger-prefixed tag in JavaScript or CSS.
  const rawMarker = /<(?:(?:!\[CDATA\[)|!--|\/?(?:b|data|macro):[A-Za-z_][\w:.-]*(?=[\s/>])|\/(?:script|style)(?=[\s>]))/gi;
  const boundary = (index) => {
    if (!rawBoundary) return source.indexOf('<', index);
    rawMarker.lastIndex = index;
    let match;
    while ((match = rawMarker.exec(source))) {
      const tag = match[0].slice(2);
      if (/^<\/(?:script|style)$/i.test(match[0]) && tag !== rawBoundary.name) continue;
      return match.index;
    }
    return -1;
  };
  while (i < source.length) {
    const start = i;
    const next = boundary(i);
    if (next !== i) {
      i = next < 0 ? source.length : next;
      add({ type: 'text', value: decode(source.slice(start, i), source, start, Boolean(rawBoundary)), start, end: i }); continue;
    }
    if (source.startsWith('<!--', i) || source.startsWith('<![CDATA[', i) || source.startsWith('<?', i)) {
      const comment = source.startsWith('<!--', i), cdata = source.startsWith('<![CDATA[', i);
      const marker = comment ? '-->' : cdata ? ']]>' : '?>';
      const end = source.indexOf(marker, i + (comment ? 4 : cdata ? 9 : 2));
      if (end < 0) fail(`Unterminated ${comment ? 'comment' : cdata ? 'CDATA' : 'processing instruction'}`);
      i = end + marker.length;
      add({ type: cdata ? 'text' : 'raw', ...(cdata ? { cdata: true } : {}), value: cdata ? source.slice(start + 9, end) : source.slice(start, i), start, end: i }); continue;
    }
    // A plain HTML5 doctype is a fixed marker, not an entity-bearing DTD.
    // Preserve it in the output; reject internal subsets, external identifiers,
    // and all other declarations to avoid entity expansion and file/network I/O.
    if (/^<!DOCTYPE\b/i.test(source.slice(i, i + 10))) {
      const match = /^<!DOCTYPE\s+html\s*>/i.exec(source.slice(i));
      if (!match) fail('DTD/declarations are not supported');
      i += match[0].length;
      add({ type: 'raw', value: '<!DOCTYPE html>', start, end: i });
      continue;
    }
    if (source.startsWith('<!', i)) fail('DTD/declarations are not supported');
    if (source.startsWith('</', i)) {
      const match = /^<\/\s*([\w:.-]+)\s*>/.exec(source.slice(i));
      if (!match) fail('Invalid closing tag');
      i += match[0].length;
      if (stack.length === 1 || stack.at(-1).name !== match[1]) fail(`XML closing tag mismatch: ${match[1]}`, start);
      const closed = stack.pop();
      closed.end = i;
      if (closed === rawBoundary) rawBoundary = null;
      continue;
    }
    i++;
    const nameMatch = /^[\w:.-]+/.exec(source.slice(i)); if (!nameMatch) fail('Invalid XML element', start);
    const name = nameMatch[0]; i += name.length;
    const attributes = {}; let selfClosing = false;
    while (i < source.length) {
      while (/\s/.test(source[i] || '')) i++;
      if (source.startsWith('/>', i)) { i += 2; selfClosing = true; break; }
      if (source[i] === '>') { i++; break; }
      const keyMatch = /^[\w:.-]+/.exec(source.slice(i)); if (!keyMatch) fail('Invalid XML attribute');
      const key = keyMatch[0]; if (Object.hasOwn(attributes, key)) fail(`Duplicate attribute: ${key}`);
      i += key.length; while (/\s/.test(source[i] || '')) i++;
      if (source[i++] !== '=') fail(`Missing '=' after ${key}`);
      while (/\s/.test(source[i] || '')) i++;
      const quote = source[i++]; if (quote !== '"' && quote !== "'") fail('Attribute value must be quoted');
      const valueStart = i; const end = source.indexOf(quote, i); if (end < 0) fail('Unterminated attribute');
      if (source.slice(i, end).includes('<')) fail('Unescaped < in attribute');
      Object.defineProperty(attributes, key, {value:decode(source.slice(i, end), source, valueStart), enumerable:true, configurable:true, writable:true}); i = end + 1;
    }
    if (i > source.length || (i === source.length && source[i - 1] !== '>')) fail('Unterminated opening tag', start);
    const node = { type: 'element', name, attributes, children: [], start, end: i };
    add(node);
    if (!selfClosing) {
      stack.push(node);
      if (!rawBoundary && (/^(?:script|style)$/i.test(name) ||
          (name === 'b:tag' && /^(?:script|style)$/i.test(attributes.name || '')))) rawBoundary = node;
    }
  }
  if (stack.length !== 1) fail(`Unclosed XML tag: ${stack.at(-1).name}`, stack.at(-1).start);
  return root;
}
