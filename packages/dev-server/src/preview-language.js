// A view of the working data, never a write. Only fields still identical to
// the bundled demo are translated; imported/edited content stays as written.
import { isDeepStrictEqual } from 'node:util';

const blogFields=['title','description','authorName','jumpLinkMessage'];
const contentFields=['title','summary','snippet','body','labels','author','imageAlt'];
export const previewLanguage=value=>value==='en'||value==='ar'?value:null;

function translatedFields(current, original, english, fields) {
  if (!original || !english) return current;
  const result={...current};
  for (const field of fields) {
    if (Object.hasOwn(english,field) && isDeepStrictEqual(current[field],original[field])) result[field]=english[field];
  }
  return result;
}

export function localizePreview(database, language, original, english) {
  const explicit=previewLanguage(language);
  const blog={...(database.blog||{}), language, studioPreviewLanguage:language, languageDirection:language==='ar'?'rtl':'ltr'};
  delete blog.locale; // rebuild the Blogger locale object from the preview language
  const labelAliases=new Map();
  if ((language==='ar'||(!explicit&&/^ar(?:$|[-_])/i.test(database.blog?.language||''))) && original && english) {
    for (const base of original.posts || []) {
      const current=(database.posts||[]).find(item=>item.id===base.id&&item.url===base.url);
      const alt=(english.posts||[]).find(item=>item.id===base.id&&item.url===base.url);
      if (Array.isArray(alt?.labels) && isDeepStrictEqual(current?.labels,base.labels)) {
        alt.labels.forEach((label,i)=>{ if(base.labels?.[i]) labelAliases.set(label,base.labels[i]); });
      }
    }
  }
  if (!explicit) return {database,labelAliases};
  if (language!=='en'||!original||!english) return {database:{...database,blog},labelAliases};
  const localize=(key,fields)=>Array.isArray(database[key])?database[key].map(current=>{
    const match=item=>item.id===current.id && item.url===current.url && item.postId===current.postId;
    const base=original[key]?.find(match), alt=english[key]?.find(match);
    if (key==='posts'&&Array.isArray(alt?.labels)&&isDeepStrictEqual(current.labels,base?.labels)) {
      base.labels.forEach((label,i)=>{if(alt.labels[i]) labelAliases.set(label,alt.labels[i]);});
    }
    return translatedFields(current,base,alt,fields);
  }):database[key];
  const posts=localize('posts',contentFields);
  return {database:{...database,blog:translatedFields(blog,original.blog,english.blog,blogFields),posts,
    pages:localize('pages',contentFields),comments:localize('comments',['author','body'])},labelAliases};
}
