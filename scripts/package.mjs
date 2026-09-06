import { readdir, readFile, mkdir, lstat, copyFile, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const roots=['src','web','public','test','scripts','docs','plugins','.agents','.github'];
export const files=['package.json','package-lock.json','tsconfig.json','README.md','README.ko.md','LICENSE','SECURITY.md','THIRD_PARTY_NOTICES.md','.gitignore'];
export async function inventory(root=process.cwd()) {
 const result=[];
 async function walk(dir){for(const e of await readdir(join(root,dir),{withFileTypes:true})){if(e.isSymbolicLink())throw Error('SYMLINK_BLOCKED');const p=join(dir,e.name);if(e.isDirectory())await walk(p);else result.push(p);}}
 for(const f of files){if(!(await lstat(join(root,f))).isFile())throw Error('REGULAR_FILE_REQUIRED');}
 for(const dir of roots){if(!(await lstat(join(root,dir))).isDirectory())throw Error('REGULAR_DIRECTORY_REQUIRED');await walk(dir);}return [...files,...result].sort();
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const target=resolve('release/nofm-0.1.0');await mkdir(target,{recursive:true});const list=await inventory();
 const hashes=[];for(const f of list){await mkdir(dirname(join(target,f)),{recursive:true});await copyFile(f,join(target,f));hashes.push(`${createHash('sha256').update(await readFile(f)).digest('hex')}  ${f.replaceAll('\\','/')}`);}
 await writeFile(join(target,'SHA256SUMS'),hashes.join('\n')+'\n');
 execFileSync(process.platform==='win32'?'python':'python3',['-c','import json,sys,zipfile,pathlib; root=pathlib.Path(sys.argv[1]); entries=json.load(sys.stdin); z=zipfile.ZipFile(sys.argv[2],"w",zipfile.ZIP_DEFLATED); [z.write(root / f, root.name + "/" + f) for f in entries]; z.close()',target,resolve('release/nofm-0.1.0.zip')],{input:JSON.stringify([...list.map(f=>f.replaceAll('\\','/')),'SHA256SUMS'])});
 console.log(`Release candidate: ${list.length} allowlisted files. Publication still requires all release gates.`);
}
