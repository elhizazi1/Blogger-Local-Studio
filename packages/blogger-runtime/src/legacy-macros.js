import { isTruthy } from '../../expression-engine/src/index.js';
// Blogger v2 stores layout macros separately from the visitor document.
// Expand only its declarative subset using the existing expression evaluator.
const definitions = new Set(['macro:includable', 'b:section-contents']);
const structural = new Set([...definitions,'macro:include','macro:param','macro:if','macro:else']);
export const legacyMacroTags = structural;

export function expandLegacyLayout(tree, evaluate, report) {
  const macros = new Map(), contents = new Map();
  function visit(node) {
    if (node.name === 'macro:includable' && node.attributes.id) {
      macros.set(node.attributes.id,node);
      return;
    }
    if (node.name === 'b:section-contents' && node.attributes.id) {
      const id=node.attributes.id;
      const widgets=node.children.filter(child=>child.name==='b:widget');
      contents.set(id,[...(contents.get(id)||[]),...widgets]);
      return;
    }
    for(const child of node.children||[])visit(child);
  }
  visit(tree);
  let expanded=0;
  const literal = raw => /^(?:true|false|null)$/.test(raw) ? JSON.parse(raw) : /^-?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : raw;
  function list(nodes,scope,stack,sections=[]){
    const result=[];
    for(const node of nodes) {
      try { for(const entry of expand(node,scope,stack,sections)) result.push(entry); }
      catch(error) { if(!report)throw error;report(error,node); }
    }
    return result;
  }
  function expand(node,scope,stack,sections){
    if(node.type==='element' && (stack.length||sections.length) && ++expanded>20000) throw Error('Legacy Blogger macro expansion limit exceeded');
    if(definitions.has(node.name))return [];
    if(node.name==='macro:include'){
      const {name}=node.attributes;
      const macro=macros.get(name);
      if(!macro)throw Error('Missing Blogger layout macro: '+name);
      if(stack.includes(name)||stack.length>=24)throw Error('Recursive Blogger layout macro: '+name);
      const args=Object.create(null);
      for(const param of node.children.filter(child=>child.name==='macro:param')){
        const {name, value, default:fallback}=param.attributes;
        if(!name||!/^[\w.-]+$/.test(name))continue;
        const expression=param.attributes['mexpr:value'];
        args[name]=expression===undefined?literal(value??fallback??''):evaluate(expression,scope);
      }
      const variable=macro.attributes.var||'data';
      return list(macro.children,{...scope,[variable]:args},[...stack,name],sections);
    }
    if(node.name==='macro:if'){
      const index=node.children.findIndex(child=>child.name==='macro:else');
      const yes=index<0?node.children:node.children.slice(0,index);
      const no=index<0?[]:[...(node.children[index].children||[]),...node.children.slice(index+1)];
      return list(isTruthy(evaluate(node.attributes.cond||'',scope))?yes:no,scope,stack,sections);
    }
    if(node.name==='macro:else'||node.name==='macro:param')return [];
    if(node.name?.startsWith('macro:'))throw Error('Unsupported Blogger layout macro: '+node.name);
    if(node.type!=='element')return [node];
    let attributes=node.attributes;
    if(Object.keys(attributes).some(key=>key.startsWith('mexpr:'))){
      attributes=Object.assign(Object.create(null),attributes);
      for(const [key,expression] of Object.entries(node.attributes)){
        if(!key.startsWith('mexpr:'))continue;
        delete attributes[key];
        const name=key.slice(6);
        if(!/^[a-z][\w-]*$/i.test(name)||/^on/i.test(name))continue;
        const value=evaluate(expression,scope);
        if(typeof value==='string'||typeof value==='number'||value===true) attributes[name]=String(value);
      }
    }
    const id=node.name==='b:section' ? attributes.id : undefined;
    const injected=id&&!sections.includes(id) ? contents.get(id)||[] : [];
    const children=list(node.children,scope,stack,sections);
    if(injected.length && sections.length<24) children.push(...list(injected,scope,stack,[...sections,id]));
    return [{...node,attributes,children}];
  }
  return {...tree,children:list(tree.children,{},[])};
}
