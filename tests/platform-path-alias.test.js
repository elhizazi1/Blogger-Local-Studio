import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,realpath,readFile,writeFile,symlink,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {startServer} from '../packages/dev-server/src/index.js';
const engineRoot=resolve(import.meta.dirname,'..');

test('a trusted project root reached through an OS path alias keeps recovery functional without trusting child links',async()=>{
  const temp=await mkdtemp(join(await realpath(tmpdir()),'bls-platform-alias-'));
  const real=join(temp,'real'),alias=join(temp,'alias'),project=join(real,'project'),aliased=join(alias,'project');
  let studio;
  try{
    await mkdir(project,{recursive:true});
    await symlink(real,alias,process.platform==='win32'?'junction':'dir');
    const root=join(aliased,'.bls'),theme=join(aliased,'theme.xml');
    await mkdir(root);await writeFile(theme,await readFile(join(engineRoot,'fixtures/defaults/theme.xml')));
    studio=await startServer({root,projectDirectory:aliased,templateFile:theme,engineRoot,authDirectory:null,offline:true,warmAssets:false,port:0});
    const base='http://127.0.0.1:'+studio.server.address().port+'/__studio/api/';
    const call=(path,method='GET',data)=>fetch(base+path,{method,...(data===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})});
    const files=await call('project-files').then(r=>r.json());assert.equal(files.enabled,true);assert.equal(files.theme,'theme.xml');
    const created=await call('workspaces','POST',{id:'alias-test',name:'Alias test'});assert.equal(created.status,201,await created.clone().text());
    const t=await call('template').then(r=>r.json());const next=t.xml.replace('</body>','<!-- alias edit --></body>');
    const saved=await call('template/raw','PUT',{xml:next,revision:t.revision});assert.equal(saved.status,200,await saved.clone().text());
    assert.equal(await readFile(join(project,'theme.xml'),'utf8'),next);
    const listed=await call('history').then(r=>r.json());assert.ok(listed.snapshots.length);
    // A managed child link is different from an explicitly selected root alias.
    await mkdir(join(temp,'outside'));await writeFile(join(temp,'outside','secret.xml'),'<secret/>');
    await mkdir(join(project,'imports'));await symlink(join(temp,'outside','secret.xml'),join(project,'imports','linked.xml'),'file');
    const visible=await call('project-files').then(r=>r.json());assert.ok(!visible.files.some(f=>f.path.endsWith('linked.xml')));
  }finally{await studio?.close();await rm(temp,{recursive:true,force:true});}
});
