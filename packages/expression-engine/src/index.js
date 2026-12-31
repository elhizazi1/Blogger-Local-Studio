// Safe, deliberately limited Blogger expression evaluator. No eval or Function.
export function isTruthy(value) {
  if (value == null || value === false || value === 0 || Number.isNaN(value)) return false;
  if (value instanceof String) return value.valueOf().length > 0;
  if (typeof value === 'string') return value.length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}
const unwrapString = value => value instanceof String ? value.valueOf() : value;
const hasOwnToString = value => value !== null && typeof value === 'object' && Object.hasOwn(value, 'toString') && typeof value.toString === 'function';
function bloggerEquals(a, b) {
  const pa = unwrapString(a) ?? null;
  const pb = unwrapString(b) ?? null;
  if (pa === pb) return true;
  if (typeof pa === 'string' && hasOwnToString(pb)) return pa === String(pb);
  if (typeof pb === 'string' && hasOwnToString(pa)) return String(pa) === pb;
  if (hasOwnToString(pa) && hasOwnToString(pb)) return String(pa) === String(pb);
  return false;
}
function isPlainMap(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value instanceof String || value instanceof Date) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
const youtubeIdOf = url => {
  const match = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/|i\.ytimg\.com\/vi\/)([A-Za-z0-9_-]{11})/i.exec(String(url ?? ''));
  return match ? match[1] : null;
};
function readMember(value, key) {
  if (['__proto__', 'constructor', 'prototype'].includes(key)) return undefined;
  if (value == null) return undefined;
  // Message catalogue values are `String` objects (they also carry `.escaped`): treat them as strings here.
  if (value instanceof String && !(Object.hasOwn(value, key) && key !== 'length')) value = value.valueOf();
  // Strings carry Blogger's URL and escaping helpers: `data:post.url.canonical`, `data:x.jsonEscaped`.
  if (typeof value === 'string') {
    if (Object.hasOwn(ESCAPERS, key)) return ESCAPERS[key](value);
    if (key === 'canonical') return value.replace(/([?&])m=[01](&|$)/, (whole, lead, tail) => (tail ? lead : '')).replace(/[?&]$/, '');
    if (key === 'https') return value.replace(/^http:/i, 'https:');
    if (key === 'http') return value.replace(/^https:/i, 'http:');
    if (key === 'size') return value.length;
    if (key === 'isYouTube') return Boolean(youtubeIdOf(value));
    if (key === 'isResizable') return /^(?:https?:)?\/\/(?:[0-9a-z-]+\.)?(?:bp\.blogspot\.com|blogger\.googleusercontent\.com|lh\d+\.googleusercontent\.com)\//i.test(value);
    if (key === 'youtubeMaxResDefaultUrl') {
      const id = youtubeIdOf(value);
      return id ? `https://i.ytimg.com/vi/${id}/maxresdefault.jpg` : value;
    }
  }
  // Blogger collections and strings expose `.empty` / `.notEmpty`.
  if ((Array.isArray(value) || typeof value === 'string') && key === 'empty') return value.length === 0;
  if ((Array.isArray(value) || typeof value === 'string') && key === 'notEmpty') return value.length > 0;
  // Blogger collections expose `.size`, `.first`, `.last`.
  if (Array.isArray(value)) { if (key === 'size') return value.length; if (key === 'first') return value[0]; if (key === 'last') return value[value.length - 1]; }
  if (Object.hasOwn(Object(value), key)) return value[key];
  if (isPlainMap(value)) {
    const count = Object.keys(value).length;
    if (key === 'size') return count;
    if (key === 'empty') return count === 0;
    if (key === 'notEmpty') return count > 0;
  }
  if (hasOwnToString(value) && (key === 'canonical' || key === 'https' || key === 'http' || key === 'isYouTube' || key === 'isResizable' || key === 'youtubeMaxResDefaultUrl')) {
    return readMember(String(value), key);
  }
  return undefined;
}
export function resolvePath(path, scope) {
  return path.trim().replace(/^data:/, '').split('.').reduce(readMember, scope);
}
export class ExpressionSyntaxError extends Error {
  constructor(message, expression, offset) {
    super(`${message} at expression offset ${offset}`);
    this.name = "ExpressionSyntaxError";
    this.expression = expression;
    this.offset = offset;
    this.code = "EXPRESSION_SYNTAX";
  }
}
function tokenize(s) {
  const out = []; let i = 0;
  while (i < s.length) {
    if (/\s/.test(s[i])) { i++; continue; }
    if (s[i] === "'" || s[i] === '"') {
      const stringStart = i; const quote = s[i++]; let value = '';
      while (i < s.length && s[i] !== quote) {
        if (s[i] === '\\' && i + 1 < s.length) {
          i++;
          const ch = s[i++];
          if (ch === 'n') value += '\n';
          else if (ch === 'r') value += '\r';
          else if (ch === 't') value += '\t';
          else if (ch === 'u' && /^[0-9a-fA-F]{4}$/.test(s.slice(i, i + 4))) {
            value += String.fromCharCode(parseInt(s.slice(i, i + 4), 16));
            i += 4;
          } else value += ch;
          continue;
        }
        value += s[i++];
      }
      if (s[i++] !== quote) throw new Error('Unterminated expression string');
      out.push({ type: 'literal', value, start: stringStart }); continue;
    }
    const m = /^(not\s+in|not\s+contains|=>|\.[A-Za-z_$][\w$]*|==|!=|>=|<=|&&|\|\||\?:|[(){}\[\],?:!<>+\-*/%]|\b(?:and|or|not|in|any|none|all|count|filter|where|map|first|limit|take|skip|offset|contains|eq|neq|ne|lte|gte|lt|gt|le|ge|fragment|path|params|appendParams|snippet|format|to)\b|\b(?:true|false|null)\b|\d+(?:\.\d+)?|data:[\w$.-]+|[A-Za-z_$][\w$.-]*)/.exec(s.slice(i));
    if (!m) throw new Error(`Unsupported expression near: ${s.slice(i, i + 35)}`);
    out.push({ type: m[0], value: m[0], start: i }); i += m[0].length;
  }
  return out;
}
const decodeEntities = v => v.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// snippet(text, { length, links, linebreaks, ellipsis }): plain-text excerpt of an HTML string.
function snippet(value, options) {
  let text = decodeEntities(String(value ?? '').replace(/<(?:br|\/p|\/div|\/li)\s*\/?>/gi, options?.linebreaks === false ? ' ' : '\n').replace(/<[^>]*>/g, ''));
  text = options?.linebreaks === false ? text.replace(/\s+/g, ' ') : text.replace(/[ \t]+/g, ' ');
  text = text.trim();
  const length = Number(options?.length);
  if (Number.isFinite(length) && length > 0 && text.length > length) {
    text = text.slice(0, length).trimEnd();
    if (options?.ellipsis !== false) text += typeof options?.ellipsis === 'string' ? options.ellipsis : '…';
  }
  return text;
}
// params(url, { name: value }): sets (or, for null/false, removes) query parameters of a URL.
function params(url, values) {
  if (url == null || url === '') return '';
  const [beforeHash, ...hash] = String(url).split('#');
  const [path, ...query] = beforeHash.split('?');
  const search = new URLSearchParams(query.join('?'));
  for (const [key, value] of Object.entries(values || {})) {
    if (value == null || value === false) search.delete(key); else search.set(key, String(value));
  }
  const queryString = search.toString();
  return path + (queryString ? `?${queryString}` : '') + (hash.length ? `#${hash.join('#')}` : '');
}
// path(url, "p/about.html"): appends a relative path to a URL.
function path(url, relative) {
  const rest = String(relative ?? '').replace(/^\/+/, '');
  if (url == null || url === '') return rest;
  return String(url).replace(/\/+$/, '') + '/' + rest;
}
// format(date, pattern): ICU-style date patterns (YYYY, MMMM, MMM, MM, d, dd, EEEE, HH, hh, mm, ss, a, 'quoted').
function format(value, pattern) {
  let date = value instanceof Date ? value : null;
  if (!date && typeof value === 'string' && value) {
    // Dates are read as UTC so the output never depends on the machine's time zone.
    date = new Date(/^\d{4}-\d{2}-\d{2}$|[zZ]$|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value} UTC`);
  }
  if (!date || Number.isNaN(date.getTime())) return value == null ? '' : String(value);
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const pad = (n, width = 2) => String(n).padStart(width, '0');
  const hours = date.getUTCHours();
  const fields = {
    YYYY: date.getUTCFullYear(), yyyy: date.getUTCFullYear(), YY: pad(date.getUTCFullYear() % 100), yy: pad(date.getUTCFullYear() % 100),
    MMMM: months[date.getUTCMonth()], MMM: months[date.getUTCMonth()].slice(0, 3), MM: pad(date.getUTCMonth() + 1), M: date.getUTCMonth() + 1,
    dd: pad(date.getUTCDate()), d: date.getUTCDate(), EEEE: days[date.getUTCDay()], EEE: days[date.getUTCDay()].slice(0, 3),
    HH: pad(hours), H: hours, hh: pad(hours % 12 || 12), h: hours % 12 || 12, mm: pad(date.getUTCMinutes()), ss: pad(date.getUTCSeconds()), a: hours < 12 ? 'AM' : 'PM'
  };
  return String(pattern ?? '').replace(/'([^']*)'|(YYYY|yyyy|YY|yy|MMMM|MMM|MM|M|dd|d|EEEE|EEE|HH|H|hh|h|mm|ss|a)/g, (whole, quoted, token) => token ? String(fields[token]) : quoted);
}
// appendParams(url, { name: value }): appends (or, for null/false, removes) query parameters of a URL.
function appendParams(url, values) {
  if (url == null || url === '') return '';
  const [beforeHash, ...hash] = String(url).split('#');
  const [path, ...query] = beforeHash.split('?');
  const search = new URLSearchParams(query.join('?'));
  for (const [key, value] of Object.entries(values || {})) {
    if (value == null || value === false) search.delete(key); else search.append(key, String(value));
  }
  const queryString = search.toString();
  return path + (queryString ? `?${queryString}` : '') + (hash.length ? `#${hash.join('#')}` : '');
}
function resizeImage(url, size, ratio) {
  if (url == null || url === '') return '';
  const text = String(url);
  if (/\/__studio\/placeholder\/\d+(?:\.svg)?(?:\?|$)/.test(text) && ratio && /^\d{1,5}:\d{1,5}$/.test(String(ratio))) {
    const [base] = text.split('?');
    return `${base}?ratio=${ratio}`;
  }
  return text;
}
function sourceSet(url, sizes, ratio) {
  if (url == null || url === '' || !Array.isArray(sizes)) return '';
  const resolved = resizeImage(url, null, ratio);
  return sizes
    .map(size => Number(size))
    .filter(size => Number.isFinite(size) && size > 0)
    .map(size => `${resolved} ${size}w`)
    .join(', ');
}
// Blogger exposes a handful of pure helper functions to templates. Only these can be called.
const FUNCTIONS = Object.freeze({
  // Local preview never fetches/resizes remote images; local SVG placeholders honor aspect ratios.
  resizeImage,
  sourceSet,
  snippet,
  params,
  appendParams,
  path,
  format,
  fragment: (url, name) => (url == null || url === '' ? '' : `${url}#${name ?? ''}`),
  youtubeMaxResDefaultUrl: url => {
    const id = youtubeIdOf(url);
    return id ? `https://i.ytimg.com/vi/${id}/maxresdefault.jpg` : (url ?? '');
  }
});
const escapeForScript = v => JSON.stringify(String(v ?? '')).slice(1, -1).replace(/[<>&']/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
// String escapers Blogger exposes as members, e.g. `(data:x + "").jsonEscaped`.
const ESCAPERS = Object.freeze({
  escaped: v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
  jsonEscaped: escapeForScript,
  jsEscaped: escapeForScript,
  urlEscaped: v => encodeURIComponent(String(v ?? '')),
  cssEscaped: v => String(v ?? '').replace(/[^\w -￿-]/g, c => '\\' + c.charCodeAt(0).toString(16) + ' ')
});
// Member access on a computed value: `(a + "").jsonEscaped`, `(list map (x => x)).last`.
function member(value, key) {
  if (Object.hasOwn(ESCAPERS, key)) return value == null ? value : ESCAPERS[key](value);
  return readMember(value, key);
}
// Collections are arrays; plain objects (such as widgets keyed by id) iterate over their values.
const toList = value => Array.isArray(value) ? value : value && typeof value === 'object' ? Object.values(value) : null;
export function evaluate(expression, scope, options = {}) {
  const source = String(expression);
  let tokens;
  try { tokens = tokenize(source); } catch (error) {
    throw new ExpressionSyntaxError(error.message, source, 0);
  }
  let i = 0;
  const peek = () => tokens[i]?.type;
  const consume = (type, message) => {
    if (peek() !== type) throw new Error(message || `Expected ${type}, got ${peek() || 'end'}`);
    i++;
  };
  // Parse into closures so unused conditional branches are never evaluated.
  function primary() {
    let value = atom();
    // Postfix `.member` and `[index]` on any value: `(a + "").jsonEscaped`, `data:e[0]`, `data:m["k"]`.
    while (/^\.[A-Za-z_$]/.test(peek() || '') || peek() === '[') {
      const target = value;
      if (peek() === '[') {
        i++;
        const index = conditional();
        consume(']', 'Missing ]');
        value = () => {
          const container = target(), key = index();
          const numericIndex = (typeof key === 'number' && Number.isInteger(key)) || (typeof key === 'string' && /^-?\d+$/.test(key));
          if (Array.isArray(container) || typeof container === 'string') return numericIndex ? container[Number(key)] : member(container, String(key));
          return member(container, String(key));
        };
      } else {
        const key = tokens[i++].value.slice(1);
        value = () => member(target(), key);
        // A terminal string-escape member may be inserted into a script
        // without further HTML escaping. Binary/conditional operators
        // produce new closures and intentionally discard this provenance.
        value.scriptStringEscape = key === 'jsonEscaped' || key === 'jsEscaped';
      }
    }
    return value;
  }
  function atom() {
    const token = tokens[i++]; if (!token) throw new Error('Incomplete expression');
    if (token.type === '{') {
      if (peek() === '}' || (tokens[i + 1]?.type !== ':')) {
        const values = [];
        while (peek() !== '}') {
          values.push(conditional());
          if (peek() === '}') break;
          consume(',', 'Missing set separator');
        }
        consume('}', 'Missing }');
        return () => values.map(value => value());
      }
      const entries = [];
      while (peek() !== '}') {
        const key = tokens[i++];
        if (!key || !/^(?:literal|[A-Za-z_$][\w$.-]*)$/.test(key.type)) throw new Error('Invalid object key');
        if (['__proto__', 'constructor', 'prototype'].includes(key.value)) throw new Error('Unsafe object key');
        consume(':', 'Missing object key colon');
        entries.push([key.value, conditional()]);
        if (peek() === '}') break;
        consume(',', 'Missing object separator');
        if (peek() === '}') break;
      }
      consume('}', 'Missing }');
      return () => {
        const obj = Object.create(null);
        for (const [key, value] of entries) obj[key] = value();
        return obj;
      };
    }
    if (token.type === '[') {
      const entries = [];
      while (peek() !== ']') {
        entries.push(conditional());
        if (peek() === ']') break;
        consume(',', 'Missing array separator');
        if (peek() === ']') break;
      }
      consume(']', 'Missing ]');
      return () => entries.map(entry => entry());
    }
    if (token.type === '(') {
      const value = conditional(); consume(')', 'Missing )'); return value;
    }
    if (token.type === '!' || token.type === 'not') { const value = primary(); return () => !isTruthy(value()); }
    if (token.type === '-') { const value = primary(); return () => -Number(value()); }
    if (token.type === '+') { const value = primary(); return () => Number(value()); }
    if (token.type === 'literal') return () => token.value;
    if (token.type === 'true') return () => true;
    if (token.type === 'false') return () => false;
    if (token.type === 'null') return () => null;
    if (/^\d/.test(token.type)) return () => Number(token.value);
    if (!/^(?:data:[\w$.-]+|[A-Za-z_$][\w$.-]*)$/.test(token.type)) throw new Error(`Unexpected expression token: ${token.type}`);
    if (peek() === '(' && Object.hasOwn(FUNCTIONS, token.value)) {
      i++;
      const args = [];
      while (peek() !== ')') {
        args.push(conditional());
        if (peek() === ')') break;
        consume(',', 'Missing argument separator');
      }
      consume(')', 'Missing )');
      const fn = FUNCTIONS[token.value];
      return () => fn(...args.map(arg => arg()));
    }
    const path = () => resolvePath(token.value, scope);
    path.scriptStringEscape = /\.(?:jsonEscaped|jsEscaped)$/.test(token.value);
    return path;
  }
  const precedence = { 'not in': 4, 'not contains': 4, in: 4, to: 4, any: 4, none: 4, all: 4, count: 4, filter: 4, where: 4, map: 4, first: 4, limit: 4, take: 4, skip: 4, offset: 4, contains: 4, or: 1, '||': 1, and: 2, '&&': 2, '==': 3, '!=': 3, eq: 3, ne: 3, neq: 3, '>': 4, '<': 4, '>=': 4, '<=': 4, lt: 4, gt: 4, le: 4, lte: 4, ge: 4, gte: 4, fragment: 7, path: 7, params: 7, appendParams: 7, snippet: 7, format: 7, resizeImage: 7, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 };
  function binary(min) {
    let left = primary();
    while (precedence[peek()] !== undefined && precedence[peek()] >= min) {
      const op = tokens[i++].type;
      let right;
      const collectionOps = ['any', 'none', 'all', 'count', 'filter', 'where', 'map', 'first'];
      const isIdent = t => t && /^[A-Za-z_$][\w$]*$/.test(t.type);
      const parenthesised = peek() === '(' && isIdent(tokens[i + 1]) && tokens[i + 2]?.type === '=>';
      const bare = isIdent(tokens[i]) && tokens[i + 1]?.type === '=>';
      if (collectionOps.includes(op) && (parenthesised || bare)) {
        // Blogger writes lambdas both as `any (w => ...)` and as `none w => ...`.
        if (parenthesised) i++;
        const parameter = tokens[i++].value;
        if (['__proto__','constructor','prototype'].includes(parameter)) throw new Error('Invalid lambda parameter');
        consume('=>');
        const start = i;
        // The body ends at the matching close parenthesis; an unparenthesised body also
        // ends at a comma or at the end of the expression.
        let depth = 0;
        while (i < tokens.length) {
          const t = tokens[i].type;
          if (t === '(' || t === '[' || t === '{') depth++;
          else if (t === ')' || t === ']' || t === '}') { if (depth === 0) break; depth--; }
          else if (t === ',' && depth === 0 && !parenthesised) break;
          i++;
        }
        if (parenthesised) { if (i >= tokens.length) throw new Error('Missing lambda closing parenthesis'); }
        const fragment = source.slice(tokens[start]?.start ?? source.length, tokens[i]?.start ?? source.length).trim();
        if (!fragment) throw new Error('Empty lambda body');
        if (parenthesised) consume(')');
        right = () => item => evaluate(fragment, { ...scope, [parameter]: item });
      } else right = binary(precedence[op] + 1);
      const prior = left;
      if (op === 'or' || op === '||') left = () => isTruthy(prior()) || isTruthy(right());
      else if (op === 'and' || op === '&&') left = () => isTruthy(prior()) && isTruthy(right());
      else left = () => {
        const a = prior(), b = right();
        switch (op) {
          case 'to': {
            if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) throw new Error('Range endpoints must be integers');
            const count = Math.abs(b - a) + 1;
            if (count > 4096) throw new Error('Local preview range exceeds 4096 items');
            const step = a <= b ? 1 : -1;
            return Array.from({length: count}, (_, index) => a + index * step);
          }
          case 'any': { const list = toList(a); return list && typeof b === 'function' ? list.some(item => isTruthy(b(item))) : false; }
          case 'none': { const list = toList(a); return list && typeof b === 'function' ? !list.some(item => isTruthy(b(item))) : true; }
          case 'all': { const list = toList(a); return list && typeof b === 'function' ? list.every(item => isTruthy(b(item))) : true; }
          case 'count': { const list = toList(a); return list && typeof b === 'function' ? list.filter(item => isTruthy(b(item))).length : 0; }
          case 'where':
          case 'filter': { const list = toList(a); return list && typeof b === 'function' ? list.filter(item => isTruthy(b(item))) : []; }
          case 'map': { const list = toList(a); return list && typeof b === 'function' ? list.map(item => b(item)) : []; }
          case 'first': { const list = toList(a); return list && typeof b === 'function' ? list.find(item => isTruthy(b(item))) : undefined; }
          case 'limit':
          case 'take': { const list = toList(a); return list ? list.slice(0, Math.max(0, Number(b) || 0)) : []; }
          case 'skip':
          case 'offset': { const list = toList(a); return list ? list.slice(Math.max(0, Number(b) || 0)) : []; }
          case 'in': return Array.isArray(b) ? b.some(entry => bloggerEquals(entry, a)) : isPlainMap(b) ? Object.hasOwn(b, String(unwrapString(a) ?? '')) : false;
          case 'not in': return Array.isArray(b) ? !b.some(entry => bloggerEquals(entry, a)) : isPlainMap(b) ? !Object.hasOwn(b, String(unwrapString(a) ?? '')) : true;
          case 'not contains': return Array.isArray(a) ? !a.some(entry => bloggerEquals(entry, b)) : !String(a ?? '').includes(String(b ?? ''));
          case 'contains': return Array.isArray(a) ? a.some(entry => bloggerEquals(entry, b)) : String(a ?? '').includes(String(b ?? ''));
          // Blogger treats a missing value and null as the same thing, and unwraps boxed String/toString values.
          case '==':
          case 'eq': return bloggerEquals(a, b);
          case '!=':
          case 'ne':
          case 'neq': return !bloggerEquals(a, b);
          case '>': return unwrapString(a) > unwrapString(b);
          case '<': return unwrapString(a) < unwrapString(b);
          case '>=': return unwrapString(a) >= unwrapString(b);
          case '<=': return unwrapString(a) <= unwrapString(b);
          case 'lt': return unwrapString(a) < unwrapString(b);
          case 'gt': return unwrapString(a) > unwrapString(b);
          case 'le':
          case 'lte': return unwrapString(a) <= unwrapString(b);
          case 'ge':
          case 'gte': return unwrapString(a) >= unwrapString(b);
          case 'path': return FUNCTIONS.path(a, b);
          case 'params': return FUNCTIONS.params(a, b);
          case 'appendParams': return FUNCTIONS.appendParams(a, b);
          case 'snippet': return FUNCTIONS.snippet(a, b);
          case 'format': return FUNCTIONS.format(a, b);
          case 'resizeImage': return FUNCTIONS.resizeImage(a, b);
          case 'fragment': return a == null || a === '' ? '' : `${a}#${b ?? ''}`;
          case '+':
            if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
            if (typeof a === 'string' || typeof b === 'string' || a instanceof String || b instanceof String) return String(a ?? '') + String(b ?? '');
            return a + b;
          case '-': return a - b;
          case '*': return a * b;
          case '/': return a / b;
          case '%': return a % b;
        }
      };
    }
    return left;
  }
  function conditional() {
    const condition = binary(0);
    if (peek() === '?:') { i++; const fallback = conditional(); return () => { const value = condition(); return isTruthy(value) ? value : fallback(); }; }
    if (peek() !== '?') return condition;
    i++;
    const whenTrue = conditional();
    consume(':', 'Missing ternary colon');
    const whenFalse = conditional();
    return () => isTruthy(condition()) ? whenTrue() : whenFalse();
  }
  if (!tokens.length) return options.scriptString ? {value:undefined,scriptStringEscape:false} : undefined;
  try {
    const result = conditional();
    if (i !== tokens.length) throw new Error(`Unexpected expression token: ${peek()}`);
    const value = result();
    return options.scriptString ? {value,scriptStringEscape:result.scriptStringEscape === true} : value;
  } catch (error) {
    if (error instanceof ExpressionSyntaxError) throw error;
    throw new ExpressionSyntaxError(error.message, source, tokens[i]?.start ?? source.length);
  }
}
