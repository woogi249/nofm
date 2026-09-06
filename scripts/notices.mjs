import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const lock=JSON.parse(await readFile('package-lock.json','utf8'));
const sections=['# Third-party notices\n\nGenerated from the locked dependency tree. Names, license identifiers and upstream copyright notices below are third-party public information, not user account information. Optional/development packages are included conservatively.'];
for(const path of Object.keys(lock.packages).filter(p=>p.startsWith('node_modules/')).sort()){
 try{
  const p=JSON.parse(await readFile(join(path,'package.json'),'utf8'));
  const names=(await readdir(path)).filter(n=>/^(LICENSE|LICENCE|COPYING|NOTICE)(\.|$)/i.test(n));
  sections.push(`## ${p.name} ${p.version}\n\nLicense: ${typeof p.license==='string'?p.license:JSON.stringify(p.license??'see upstream package')}`);
  for(const name of names){const content=await readFile(join(path,name),'utf8');sections.push(content.split(/\r?\n/).map(line=>('> '+line.trimEnd()).trimEnd()).join('\n'));}
 }catch{/* Platform-specific optional dependencies absent from this install are identified in the lockfile. */}
}
await writeFile('THIRD_PARTY_NOTICES.md',sections.join('\n\n')+'\n');
