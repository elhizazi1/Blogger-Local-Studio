// Modular Blogger theme builder: compiles split XML/CSS/JS partials into one Blogger-ready XML file.
// Directives:
//   <!-- @include relative/path.xml -->
//   /* @include relative/path.css */
//   // @include relative/path.js
import { readFile, writeFile, mkdir, realpath, stat, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { watch } from 'node:fs';
import { resolve, dirname, relative, isAbsolute, sep } from 'node:path';

const DIRECTIVE = /(?:<!--\s*@include\s+([^\s>]+?)\s*-->|\/\*\s*@include\s+([^\s*]+?)\s*\*\/|^[ \t]*\/\/\s*@include\s+([^\s\r\n]+)[ \t]*$)/gm;
const MAX_DEPTH = 16;
const MAX_FILES = 200;
const MAX_XML_BYTES = 5*1024*1024;
const inside=(root,file)=>{const rel=relative(root,file);return rel!==''&&rel!=='..'&&!rel.startsWith('..'+sep)&&!isAbsolute(rel);};

function resolveSafe(rootDir, baseFile, target) {
  if (!target || isAbsolute(target)) throw new Error(`Include path must be relative: ${target}`);
  const full = resolve(dirname(baseFile), target);
  if (!inside(rootDir, full)) {
    throw new Error(`Include path escapes theme root: ${target}`);
  }
  return full;
}

export async function buildTheme({ entry, outFile, rootDir } = {}) {
  if (!entry) throw new Error('Theme builder requires an entry XML file');
  const requestedEntry=resolve(entry);
  const root=await realpath(resolve(rootDir||dirname(requestedEntry)));
  const entryPath=await realpath(requestedEntry);
  if(!inside(root,entryPath))throw new Error('Entry path escapes theme root');
  const includedFiles = new Set();
  const chunks=[];let bytes=0,expansions=0;
  const append=value=>{
    bytes+=Buffer.byteLength(value,'utf8');
    if(bytes>MAX_XML_BYTES)throw new Error('Theme expansion exceeds the 5 MiB size limit');
    if(value)chunks.push(value);
  };

  async function expand(filePath, stack) {
    const actual=await realpath(filePath);
    if(!inside(root,actual))throw new Error(`Include path escapes theme root: ${relative(root,filePath)}`);
    if (stack.includes(actual)) throw new Error(`Circular @include detected: ${relative(root, actual)}`);
    if (stack.length >= MAX_DEPTH) throw new Error(`@include nesting limit exceeded (${MAX_DEPTH})`);
    if (!includedFiles.has(actual)&&includedFiles.size >= MAX_FILES || ++expansions>10000) throw new Error(`@include file or expansion limit exceeded`);
    const info=await stat(actual);
    if(!info.isFile()||info.size>MAX_XML_BYTES)throw new Error('Include must be a regular file not exceeding 5 MiB');
    includedFiles.add(actual);
    const content = await readFile(actual, 'utf8');
    if(Buffer.byteLength(content,'utf8')>MAX_XML_BYTES)throw new Error('Include exceeds the 5 MiB size limit');
    let cursor=0;
    for(const match of content.matchAll(new RegExp(DIRECTIVE.source,'gm'))){
      append(content.slice(cursor,match.index));
      const target=(match[1]||match[2]||match[3]||'').trim();
      const targetPath=resolveSafe(root,actual,target);
      await expand(targetPath,[...stack,actual]);
      cursor=match.index+match[0].length;
    }
    append(content.slice(cursor));
  }
  await expand(entryPath,[]);
  const xml=chunks.join('');
  if (outFile) {
    const outputPath = resolve(outFile);
    if(includedFiles.has(outputPath)||includedFiles.has(await realpath(outputPath).catch(()=>'')))throw new Error('Output must not overwrite the source or an included part');
    await mkdir(dirname(outputPath), { recursive: true });
    const temp=outputPath+'.'+randomUUID()+'.tmp';
    try{await writeFile(temp,xml,{flag:'wx',mode:0o600});await rename(temp,outputPath);}
    finally{await rm(temp,{force:true}).catch(()=>{});}
  }
  return { xml, files: [...includedFiles].map(f => relative(root, f) || f), bytes: Buffer.byteLength(xml, 'utf8') };
}

export async function watchTheme({ entry, outFile, rootDir, onBuild = () => {}, onError = () => {} }) {
  const root = resolve(rootDir || dirname(resolve(entry)));
  const run = async () => {
    try {
      const result = await buildTheme({ entry, outFile, rootDir: root });
      onBuild(result);
    } catch (error) {
      onError(error);
    }
  };
  await run();
  let timer = null;
  const watcher = watch(root, { recursive: true, persistent: true }, (_event, filename) => {
    if (filename && outFile && resolve(root, filename) === resolve(outFile)) return;
    clearTimeout(timer);
    timer = setTimeout(run, 100);
  });
  return { close: () => { clearTimeout(timer); watcher.close(); } };
}
