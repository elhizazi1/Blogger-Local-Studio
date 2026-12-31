import { revisionOf } from './layout.js';
const skinRe = /<b:skin\b[^>]*>([\s\S]*?)<\/b:skin\s*>/gi;
const variableRe = /<(?:b:)?Variable\b((?:"[^"]*"|'[^']*'|[^'"<>])*?)(?:\/>|>(?:[\s\S]*?<\/(?:b:)?Variable\s*>)?)/gi;
const groupOpenRe=/<(?:b:)?Group\b((?:"[^"]*"|'[^']*'|[^'"<>])*?)>/gi;
const groupTokenRe=/<(\/?)(?:b:)?Group\b((?:"[^"]*"|'[^']*'|[^'"<>])*?)>/gi;
const cssStart='/* BLS additional CSS start */',cssEnd='/* BLS additional CSS end */';
function managedCss(content){
  const start=content.indexOf(cssStart),end=content.indexOf(cssEnd);
  if(start<0&&end<0)return {value:'',start:-1,end:-1};
  if(start<0||end<start||content.indexOf(cssStart,start+cssStart.length)>=0||content.indexOf(cssEnd,end+cssEnd.length)>=0)return null;
  return {value:content.slice(start+cssStart.length,end).replace(/^\r?\n/,'').replace(/\r?\n$/,''),start:start>0&&content[start-1]==='\n'?start-1:start,end:end+cssEnd.length+(content[end+cssEnd.length]==='\n'?1:0)};
}
const attrRe = /([\w.-]+)\s*=\s*(["'])([\s\S]*?)\2/g;
function attributes(s) { return Object.fromEntries([...s.matchAll(attrRe)].map(m => [m[1], m[3]])); }
export function inspectTheme(xml) {
  const skins = [...xml.matchAll(new RegExp(skinRe.source, 'gi'))];
  if (!skins.length) return { revision: revisionOf(xml), variables: [], groups: [], error: 'No b:skin found' };
  const groups = [];
  const variables = [];
  for (const [skinIndex, skin] of skins.entries()) {
    const content = skin[1];
    groups.push(...[...content.matchAll(groupOpenRe)].map(m => attributes(m[1])));
    const groupRanges=[],stack=[];let groupIndex=0;
    for(const token of content.matchAll(groupTokenRe)){
      if(token[1]){const group=stack.pop();if(group)groupRanges.push({...group,end:token.index});continue;}
      const attrs=attributes(token[2]),key=skinIndex+':'+groupIndex++;
      if(/\/\s*$/.test(token[2]))continue;
      stack.push({start:token.index,key,name:attrs.description||attrs.selector||attrs.name||'Group',hidden:stack.some(g=>g.hidden)||/^true$/i.test(attrs.hideEditor||'')});
    }
    // Do not treat malformed, unmatched groups as valid declarations.
    groupRanges.sort((a,b)=>b.start-a.start);
    for (const m of content.matchAll(new RegExp(variableRe.source, 'gi'))) {
      const group = groupRanges.find(g => m.index >= g.start && m.index < g.end);
      const attrs=attributes(m[1]);
      variables.push({ ...attrs, group: group?.name || 'General', groupKey: group?.key || 'general', editorHidden: !!group?.hidden || /^true$/i.test(attrs.hideEditor || '') });
    }
  }
  const css=managedCss(skins[0][1]);
  const additionalCssAvailable=!!css&&/<!\[CDATA\[[\s\S]*\]\]>\s*$/.test(skins[0][1]);
  return { revision: revisionOf(xml), variables, groups, additionalCssAvailable, additionalCss:additionalCssAvailable?css.value:'' };
}
export function changeTheme(xml, revision, changes, additionalCss) {
  if (revisionOf(xml) !== revision) throw new Error('Template changed; reload customization first');
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error('Invalid changes');
  const skins = [...xml.matchAll(new RegExp(skinRe.source, 'gi'))];
  if (!skins.length) throw new Error('No b:skin found');
  const known = new Map(inspectTheme(xml).variables.map(v => [v.name, v]));
  for (const [name, value] of Object.entries(changes)) {
    if (!known.has(name) || typeof value !== 'string' || value.length > 512 || /[<>"\r\n]/.test(value)) throw new Error('Invalid variable: ' + name);
  }
  let count = 0;
  let updated = xml.replace(new RegExp(skinRe.source, 'gi'), (skinFull, skinBody) => {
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
  if (additionalCss!==undefined){
    const info=inspectTheme(updated);
    if(!info.additionalCssAvailable||typeof additionalCss!=='string'||additionalCss.length>64000||/\]\]>|<\/\s*(?:style|b:skin)\b|<\/?(?:b:)?(?:Variable|Group)\b|\/\* BLS additional CSS (?:start|end) \*\//i.test(additionalCss))throw new Error('Invalid additional CSS');
    if(additionalCss!==info.additionalCss){
      updated=updated.replace(new RegExp(skinRe.source,'i'),(full,body)=>{
        const managed=managedCss(body);
        if(managed.start>=0)body=body.slice(0,managed.start)+body.slice(managed.end);
        if(additionalCss)body=body.replace(/\]\]>\s*$/,(tail)=>'\n'+cssStart+'\n'+additionalCss+'\n'+cssEnd+'\n'+tail);
        return full.replace(/^(<b:skin\b[^>]*>)[\s\S]*?(<\/b:skin\s*>)$/i,(_,head,foot)=>head+body+foot);
      });
    }
  }

  return { xml: updated, revision: revisionOf(updated) };
}
