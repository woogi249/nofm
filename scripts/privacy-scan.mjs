import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { inventory } from './package.mjs';
const root=resolve(process.argv[2]??'.');
const patterns=[['personal-windows-path',/[A-Z]:[\\/](?:Users|Documents and Settings)[\\/][^\s"']+/gi],['personal-unix-path',/\/(?:home|Users)\/[^\s/"']+/g],['email',/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi],['private-host',/\b(?:[a-z0-9-]+\.)+(?:local|internal|lan|ts\.net)\b/gi],['telegram-bot-credential',/\b\d{7,12}:[A-Za-z0-9_-]{30,}\b/g]];
let findings=0;
for(const file of await inventory(root)){
 const text=await readFile(resolve(root,file),'utf8');
 for(const [kind,re]of patterns){for(const m of text.matchAll(re)){
  // Package metadata copyrights and official dependency contacts are public, reviewed upstream data.
  if(kind==='email'&&(file==='THIRD_PARTY_NOTICES.md'||file.endsWith('app.js')||file==='package-lock.json'))continue;
  // Reviewed vendor JavaScript property access is not a DNS hostname.
  if(kind==='private-host'&&file.endsWith('app.js')&&/\.internal$/.test(m[0])&&/^\s*(?:\(|\)|=|,|})/.test(text.slice(m.index+m[0].length)))continue;
  console.log(JSON.stringify({category:kind,file,line:text.slice(0,m.index).split('\n').length}));findings++;
 }}
}
console.log(JSON.stringify({scanner:'privacy',findings}));process.exitCode=findings?1:0;
