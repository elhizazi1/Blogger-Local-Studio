// CLI project discovery. Only files inside the explicitly selected working directory are edited.
import { access, lstat, mkdir, readFile, readdir, realpath, writeFile, rename, rm } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const inside=(root,child)=>{const rel=relative(root,child);return rel!==''&&!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep);};
const exists=path=>lstat(path).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
async function assertDirectory(path){
  const stat=await lstat(path);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw new Error('Expected a real directory: '+path);
}
async function ensureDirectory(path){
  await mkdir(path,{recursive:true,mode:0o700});
  await assertDirectory(path);
}
async function assertFile(path){
  const stat=await lstat(path);
  if(!stat.isFile()||stat.isSymbolicLink())throw new Error('Theme must be a regular XML file (not a symbolic link): '+path);
  if(stat.size>5*1024*1024)throw new Error('Theme exceeds the 5 MiB XML limit.');
}
async function verifyStateTree(path){
  // A downloaded project must not redirect local state writes through symlinks.
  // The project tree itself is never traversed; only CLI-managed state folders.
  const stat=await exists(path);if(!stat)return;
  if(stat.isSymbolicLink())throw new Error('Symbolic links are not allowed in Studio state: '+path);
  if(stat.isDirectory())for(const entry of await readdir(path,{withFileTypes:true})){
    if(entry.isSymbolicLink())throw new Error('Symbolic links are not allowed in Studio state: '+join(path,entry.name));
    if(entry.isDirectory())await verifyStateTree(join(path,entry.name));
    else if(!entry.isFile())throw new Error('Unsupported file in Studio state: '+join(path,entry.name));
  }else if(!stat.isFile())throw new Error('Unsupported file in Studio state: '+path);
}
async function privateAuthDirectory(allowNoAuth=false){
  try {
    const home=await realpath(homedir()),userConfig=join(home,'.bls-studio'),authDirectory=join(userConfig,'auth');
    await ensureDirectory(userConfig);await verifyStateTree(authDirectory);await ensureDirectory(authDirectory);
    await access(authDirectory,constants.W_OK);
    return authDirectory;
  } catch(error) {
    if(allowNoAuth)return null;
    throw new Error('Studio requires a writable private home for account settings. Check HOME or the .bls-studio/auth directory: '+error.message);
  }
}
export function parseProjectFlags(args){
  const options={},flags=new Set();
  for(let i=0;i<args.length;i++){
    const arg=args[i],match=/^--(theme|project)(?:=(.*))?$/.exec(arg);
    if(match){const value=match[2]??args[++i];if(!value||value.startsWith('--'))throw new Error('Missing path for --'+match[1]);options[match[1]]=value;}
    else if(['--lan','--online','--offline','--cdn-scripts','--allow-lan-api'].includes(arg))flags.add(arg);
    else throw new Error('Unknown option: '+arg);
  }
  return {options,flags};
}
export async function resolveProject({engineRoot,cwd=process.cwd(),project,theme,initialize=false,allowNoAuth=false}){
  const projectDir=await realpath(resolve(cwd,project??'.'));
  await assertDirectory(projectDir);
  const installed=await realpath(engineRoot);
  // Recognize older unpacked copies as well as the actual installation directory.
  // This preserves direct node/npx invocation against an existing legacy project.
  const oldLayout=Boolean((await exists(join(projectDir,'apps/dashboard/index.html')))?.isFile()&&(await exists(join(projectDir,'fixtures/templates/example.xml')))?.isFile()&&(await exists(join(projectDir,'fixtures/data/blog.json')))?.isFile());
  if(!project&&!theme&&!initialize&&(projectDir===installed||oldLayout)){
    for(const folder of ['fixtures/templates','fixtures/data','.bls-history','.bls-workspaces','.bls-cache','plugins','plugin-library'])await verifyStateTree(join(projectDir,folder));
    const authDirectory=await privateAuthDirectory(allowNoAuth);
    // Legacy project directories may be in shared phone storage. Never migrate
    // or delete credentials without the user's action; new sessions stay private.
    const hasLegacyAuth=Boolean(await exists(join(projectDir,'.bls-auth')));
    return {legacy:true,projectDir,root:projectDir,engineRoot:installed,templateFile:join(projectDir,'fixtures/templates/example.xml'),authDirectory,hasLegacyAuth};
  }
  const root=join(projectDir,'.bls');
  await verifyStateTree(root);
  let remembered;try{remembered=JSON.parse(await readFile(join(root,'project.json'),'utf8')).theme;}catch{}
  let templateFile;
  if(theme){
    templateFile=resolve(projectDir,theme);
    if(!inside(projectDir,templateFile)||extname(templateFile).toLowerCase()!=='.xml')throw new Error('Choose an XML file inside the project folder with --theme.');
  }else{
    const desired=join(projectDir,'theme.xml');
    const last=typeof remembered==='string'?resolve(projectDir,remembered):null;
    if(last&&inside(projectDir,last)&&extname(last).toLowerCase()==='.xml'&&(await exists(last))?.isFile())templateFile=last;
    else if(await exists(desired))templateFile=desired;
    else{
      const xmls=(await readdir(projectDir,{withFileTypes:true})).filter(e=>!e.name.startsWith('.')&&extname(e.name).toLowerCase()==='.xml'&&e.isFile()).map(e=>e.name).sort();
      if(xmls.length>1)throw new Error('Multiple XML files found. Choose one with bls start --theme "file.xml": '+xmls.join(', '));
      if(xmls.length===1)templateFile=join(projectDir,xmls[0]);
      else if(initialize)templateFile=desired;
      else throw new Error('No theme XML found. Put a Blogger XML file in this folder or run bls init first.');
    }
  }
  const current=await exists(templateFile);
  if(!current){
    if(!initialize)throw new Error('Theme XML was not found: '+templateFile);
    if(dirname(templateFile)!==projectDir)throw new Error('Initialize a theme in the current project folder.');
    await writeFile(templateFile,await readFile(join(installed,'fixtures/defaults/theme.xml')),{flag:'wx',mode:0o600});
  }
  await assertFile(templateFile);
  // No symlink ancestors within the selected project.
  if(await realpath(templateFile)!==templateFile)throw new Error('Theme path must not traverse a symbolic link.');
  const xml=await readFile(templateFile,'utf8');
  if(!/<html(?:\s|>)/i.test(xml)||!/<b:section(?:\s|>)/i.test(xml))throw new Error('Selected XML does not look like a complete Blogger theme.');
  await ensureDirectory(root);
  await writeFile(join(root,'.gitignore'),'*\n',{flag:'wx',mode:0o600}).catch(e=>{if(e.code!=='EEXIST')throw e;});
  const metadata=join(root,'project.json'),temp=metadata+'-'+randomUUID()+'.tmp';
  try{await writeFile(temp,JSON.stringify({version:1,theme:relative(projectDir,templateFile)},null,2)+'\n',{flag:'wx',mode:0o600});await rename(temp,metadata);}finally{await rm(temp,{force:true});}
  for(const dir of ['fixtures','fixtures/data','fixtures/data/assets','fixtures/templates','.bls-cache','.bls-history','.bls-workspaces','plugins','plugin-library']){
    await ensureDirectory(join(root,dir));
  }
  // A private Termux/user home holds account credentials, never the project's shared-storage directory.
  const authDirectory=await privateAuthDirectory(allowNoAuth);
  await access(projectDir,constants.W_OK);
  return {legacy:false,projectDir,projectDirectory:projectDir,root,engineRoot:installed,templateFile,authDirectory,libraryPath:'.bls/plugin-library/'};
}
