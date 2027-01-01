// Enumerate the test files explicitly: Windows cmd does not expand globs,
// and Node 20 does not expand an unquoted *.test.js positional argument.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
const files=readdirSync(join(root,'tests'),{withFileTypes:true})
  .filter(entry=>entry.isFile()&&entry.name.endsWith('.test.js'))
  .map(entry=>join('tests',entry.name)).sort();
if(!files.length)throw Error('No Studio test files found.');
const child=spawnSync(process.execPath,['--test','--test-concurrency=1',...files],{cwd:root,stdio:'inherit'});
if(child.error)throw child.error;
process.exitCode=child.status??1;
