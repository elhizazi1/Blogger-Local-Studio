// Convert only the extracted release tarball to the repository-owned GitHub npm scope.
import {readFile,writeFile,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const input=process.argv[2];if(!input)throw Error('Usage: node scripts/prepare-github-package.mjs <extracted package directory>');
const directory=resolve(input),filename=join(directory,'package.json');
const pkg=JSON.parse(await readFile(filename,'utf8'));
if(pkg.name!=='blogger-local-studio'||pkg.private!==true||!/^\d+\.\d+\.\d+$/.test(pkg.version)||pkg.bin?.bls!=='packages/cli/src/index.js')throw Error('Expected an unmodified stable Blogger Local Studio tarball');
if(!(await stat(join(directory,pkg.bin.bls))).isFile())throw Error('CLI not present in package');
pkg.name='@elhizazi1/blogger-local-studio';pkg.private=false;
pkg.repository={type:'git',url:'git+https://github.com/elhizazi1/Blogger-Local-Studio.git'};
pkg.homepage='https://studio.siwane.xyz/';pkg.bugs={url:'https://github.com/elhizazi1/Blogger-Local-Studio/issues'};
pkg.publishConfig={registry:'https://npm.pkg.github.com'};
await writeFile(filename,JSON.stringify(pkg,null,2)+'\n');
console.log(`${pkg.name}@${pkg.version} ready for GitHub Packages`);
