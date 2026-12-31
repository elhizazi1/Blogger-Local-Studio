import { revisionOf } from './layout.js';
const skinRe = /<b:skin\b[^>]*>([\s\S]*?)<\/b:skin\s*>/gi;
const variableRe = /<(?:b:)?Variable\b([^>]*?)(?:\/>|>(?:[\s\S]*?<\/(?:b:)?Variable\s*>)?)/gi;
const attrRe = /([\w.-]+)\s*=\s*(["'])([\s\S]*?)\2/g;
function attributes(s) { return Object.fromEntries([...s.matchAll(attrRe)].map(m => [m[1], m[3]])); }
export function inspectTheme(xml) {
  const skins = [...xml.matchAll(new RegExp(skinRe.source, 'gi'))];
  if (!skins.length) return { revision: revisionOf(xml), variables: [], groups: [], error: 'No b:skin found' };
  const groups = [];
  const variables = [];
  for (const skin of skins) {
    const content = skin[1];
    groups.push(...[...content.matchAll(/<(?:b:)?Group\b([^>]*?)>/gi)].map(m => attributes(m[1])));
    const groupRanges = [...content.matchAll(/<(?:b:)?Group\b([^>]*?)>([\s\S]*?)<\/(?:b:)?Group\s*>/gi)]
      .map(m => ({ start: m.index, end: m.index + m[0].length, name: attributes(m[1]).description || attributes(m[1]).selector || attributes(m[1]).name || 'Group' }));
    for (const m of content.matchAll(new RegExp(variableRe.source, 'gi'))) {
      const group = groupRanges.find(g => m.index >= g.start && m.index < g.end);
      variables.push({ ...attributes(m[1]), group: group?.name || 'General' });
    }
  }
  return { revision: revisionOf(xml), variables, groups };
}
export function changeTheme(xml, revision, changes) {
  if (revisionOf(xml) !== revision) throw new Error('Template changed; reload customization first');
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error('Invalid changes');
  const skins = [...xml.matchAll(new RegExp(skinRe.source, 'gi'))];
  if (!skins.length) throw new Error('No b:skin found');
  const known = new Map(inspectTheme(xml).variables.map(v => [v.name, v]));
  for (const [name, value] of Object.entries(changes)) {
    if (!known.has(name) || typeof value !== 'string' || value.length > 512 || /[<>"\r\n]/.test(value)) throw new Error('Invalid variable: ' + name);
  }
  let count = 0;
  const updated = xml.replace(new RegExp(skinRe.source, 'gi'), (skinFull, skinBody) => {
    const nextSkin = skinBody.replace(new RegExp(variableRe.source, 'gi'), (full, raw) => {
      const attrs = attributes(raw);
      if (!Object.hasOwn(changes, attrs.name)) return full;
      const value = changes[attrs.name];
      // A saved color can be undone to an authored Blogger reference or legacy
      // static CSS color. Constrain these forms to a single color, never a style
      // declaration, URL, function nesting, or injected selector.
      if (attrs.type === 'color' && !/^(?:#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([a-z0-9+.,%/\s-]+\)|[a-z]+|\$\([a-z0-9_.-]+\)|var\(--[a-z0-9_-]+\))$/i.test(value)) throw new Error('Invalid color');
      const escaped = value.replace(/&(?!(?:amp|apos|quot|#(?:34|38|39)|#x(?:22|26|27));)/gi, '&amp;').replace(/'/g, '&apos;');
      count++;
      if (/\bvalue\s*=/.test(raw)) {
        return full.replace(/(\bvalue\s*=\s*)(["'])([\s\S]*?)\2/, (_, prefix, quote) => prefix + quote + escaped + quote);
      }
      return full.replace(/(\/\s*>|>)/, ' value="' + escaped + '"$1');
    });
    return skinFull.replace(skinBody, nextSkin);
  });
  if (count < Object.keys(changes).length) throw new Error('Variable update incomplete');
  return { xml: updated, revision: revisionOf(updated) };
}
