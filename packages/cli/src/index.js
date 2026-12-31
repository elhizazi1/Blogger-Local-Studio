#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { relative, resolve } from 'node:path';
import { resolveProject, parseProjectFlags } from './project.js';
import { ensureWorkingFiles } from '../../dev-server/src/index.js';
import { startServer } from '../../dev-server/src/index.js';
import { STARTUP_PATH, PREVIEW_HOME } from '../../dev-server/src/startup-page.js';

const { version } = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
const command = process.argv[2] || 'help';
const args = process.argv.slice(3);
const engineRoot = fileURLToPath(new URL('../../../', import.meta.url));

function localLanAddresses() {
  const out = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal) out.push(info.address);
    }
  }
  return out;
}

if (command === '--version' || command === '-v') {
  console.log(version);
} else if(command === 'init'){
  try{const {options}=parseProjectFlags(args);const project=await resolveProject({engineRoot,...options,initialize:true,allowNoAuth:true});
    console.log('Project: '+project.projectDir+'\nTheme: '+relative(project.projectDir,project.templateFile)+'\nRun bls start to open Studio.');
  }catch(error){console.error('Could not initialize project: '+error.message);process.exitCode=1;}
} else if (command === 'start') {
  const input = process.env.PORT || '4173';
  const port = Number(input);
  if (!/^\d{1,5}$/.test(input) || port > 65535) {
    console.error('Invalid PORT. Use a number from 0 to 65535 (for example: PORT=4180 npm start).');
    process.exitCode = 1;
  } else {
    try {
      const {options,flags}=parseProjectFlags(args);
      const onlineFlag = flags.has('--online') || process.env.BLS_OFFLINE === '0';
      const offline = flags.has('--offline') || !onlineFlag;
      const project=await resolveProject({engineRoot,...options,allowNoAuth:offline});
      if(project.authDirectory===null)console.log('Private account storage is unavailable; offline Studio is available without Google account settings. Set a writable private HOME before using online account features.');
      if(project.hasLegacyAuth)console.log('Legacy .bls-auth was left untouched. Studio now uses private home account settings; sign in again if necessary.');
      const started = performance.now();
      const welcomeAtRoot = process.env.BLS_WELCOME !== '0';
      const lanMode = flags.has('--lan') || process.env.BLS_NETWORK === '1' || process.env.HOST === '0.0.0.0';
      const host = process.env.HOST || (lanMode ? '0.0.0.0' : '127.0.0.1');
      const allowCdnScripts = flags.has('--cdn-scripts') || process.env.BLS_ALLOW_CDN_SCRIPTS === '1';
      const allowLanApi = flags.has('--allow-lan-api') || process.env.BLS_ALLOW_LAN_API === '1';
      const { server } = await startServer({ ...project, port, host, offline, allowCdnScripts, allowLanApi, startupVersion: version, welcomeAtRoot });
      const active = server.address().port;
      const origin = `http://127.0.0.1:${active}`;
      const elapsed = Math.round(performance.now() - started);
      console.log(`\n  Blogger Local Studio ${version} · Ready in ${elapsed} ms`);
      if(!project.legacy){console.log(`  Project : ${project.projectDir}`);console.log(`  Theme   : ${relative(project.projectDir,project.templateFile)}`);}
      console.log(`  Mode    : ${offline ? 'Offline' : 'Online'}${allowCdnScripts && !offline ? ' (+CDN scripts)' : ''}`);
      console.log(`  Welcome : ${origin}${welcomeAtRoot ? '/' : STARTUP_PATH}`);
      console.log(`  Preview : ${origin}${welcomeAtRoot ? PREVIEW_HOME : '/'}`);
      console.log(`  Studio  : ${origin}/__studio`);
      if (host === '0.0.0.0' || host === '::') {
        const ips = localLanAddresses();
        if (ips.length) {
          for (const ip of ips) console.log(`  Network : http://${ip}:${active}${welcomeAtRoot ? PREVIEW_HOME : '/'}`);
        } else {
          console.log(`  Network : Listening on ${host}:${active}`);
        }
        console.log(`  LAN API : ${allowLanApi ? 'Enabled (BLS_ALLOW_LAN_API=1)' : 'Preview only (admin API stays localhost-only)'}`);
      }
      console.log('');
    } catch (error) {
      if (error.code === 'EADDRINUSE') {
        const alternative = port === 4180 ? 4181 : 4180;
        console.error(`Port ${port} is already in use. Stop the other server or try PORT=${alternative} npm start.`);
        console.error(`Then open http://127.0.0.1:${alternative}/ (if the command starts successfully).`);
      } else {
        console.error(`Could not start Blogger Local Studio: ${error.message}`);
      }
      process.exitCode = 1;
    }
  }
} else if (command === 'import') {
  const { importBlog } = await import('../../importer/src/index.js');
  const { access, readFile, writeFile, rename, rm } = await import('node:fs/promises');
  const { randomUUID } = await import('node:crypto');
  const { backupLocalContent } = await import('../../dev-server/src/project-files.js');
  const blog = process.argv[3];
  if (!blog || blog.startsWith('--')) { console.log('Usage: npm run import -- https://yourblog.blogspot.com [--no-images]'); process.exit(1); }
  try {
    const {options}=parseProjectFlags(args.slice(1).filter(a=>a!=='--no-images'));
    const project=await resolveProject({engineRoot,...options,allowNoAuth:true});
    await ensureWorkingFiles(project.root,project);
    const outFile=resolve(project.root,'fixtures/data/blog.json');
    const backup=resolve(project.root,'fixtures/data/blog.before-import.json');
    // Keep a dated unique backup before overwriting content. A failed backup
    // must stop the import, not silently risk the previous working database.
    try {
      await access(outFile);
      const raw=await readFile(outFile,'utf8'),previous=JSON.parse(raw);
      const name=await backupLocalContent(resolve(project.root,'fixtures/data'),previous);
      const tmp=backup+'.'+randomUUID()+'.tmp';
      try{await writeFile(tmp,raw,{flag:'wx',mode:0o600});await rename(tmp,backup);}
      finally{await rm(tmp,{force:true}).catch(()=>{});}
      console.log('Previous data saved to '+backup+' and '+name);
    } catch(error) { if(error.code!=='ENOENT')throw error; }
    const { database, images } = await importBlog({ blog, outFile, assetsDir:resolve(project.root,'fixtures/data/assets'), images: !process.argv.includes('--no-images'), log: line => console.log(' ', line) });
    console.log(`Done: ${database.posts.length} posts, ${database.pages.length} pages, ${database.comments.length} comments, ${images.downloaded}/${images.attempted} images.`);
    console.log('Now run: npm start   (everything works offline from here)');
  } catch (error) { console.error('Import failed:', error.message); process.exitCode = 1; }
} else if (command === 'build' || command === 'watch') {
  const { buildTheme, watchTheme } = await import('../../theme-builder/src/index.js');
  const entry = process.argv[3];
  const outFile = process.argv[4] || (resolve(process.cwd())===resolve(engineRoot)?'fixtures/templates/example.xml':'theme.xml');
  if (!entry) {
    console.log(`Usage: npm run ${command === 'build' ? 'build:theme' : 'watch:theme'} -- path/to/theme.src.xml [output.xml]`);
    process.exit(1);
  }
  if (command === 'build') {
    try {
      const res = await buildTheme({ entry, outFile });
      console.log(`Built ${outFile} (${(res.bytes / 1024).toFixed(1)} KB from ${res.files.length} file(s)).`);
    } catch (error) { console.error('Build failed:', error.message); process.exitCode = 1; }
  } else {
    console.log(`Watching ${entry} -> ${outFile} (Ctrl+C to stop)`);
    await watchTheme({
      entry, outFile,
      onBuild: res => console.log(`[built] ${outFile} (${(res.bytes / 1024).toFixed(1)} KB, ${res.files.length} files)`),
      onError: err => console.error('[build error]', err.message)
    });
  }
} else {
  console.log('Usage:\n  bls init\n  bls start [--online] [--project DIR] [--theme FILE] [--lan] [--cdn-scripts]\n  bls import https://yourblog.blogspot.com [--no-images]\n  bls build theme.src.xml [output.xml]\n  bls --version\n\nLegacy project copy:\n  npm start [-- --lan] [--online] [--cdn-scripts]\n  npm run import -- https://yourblog.blogspot.com\n  npm run build:theme -- path/to/theme.src.xml [output.xml]\n  npm run watch:theme -- path/to/theme.src.xml [output.xml]');
  if (!['help','--help','-h'].includes(command)) process.exitCode = 1;
}
