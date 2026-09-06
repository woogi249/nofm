import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

test('release ZIP contains exactly the current manifest, excluding stale staging files',()=>{
 const root=mkdtempSync(join(tmpdir(),'nofm-package-test-'));
 try {
 for(const dir of ['src','web','public','test','scripts','docs','plugins','.agents','.github'])mkdirSync(join(root,dir));
 const files=['package.json','package-lock.json','tsconfig.json','README.md','README.ko.md','LICENSE','SECURITY.md','THIRD_PARTY_NOTICES.md','.gitignore'];
 for(const file of files)writeFileSync(join(root,file),'synthetic fixture');
 mkdirSync(join(root,'release','nofm-0.1.0','src'),{recursive:true});
 writeFileSync(join(root,'release','nofm-0.1.0','DO_NOT_PUBLISH.txt'),'synthetic stale file');
 writeFileSync(join(root,'release','nofm-0.1.0','src','removed.ts'),'synthetic removed source');
 execFileSync(process.execPath,[resolve('scripts/package.mjs')],{cwd:root});
 const names=JSON.parse(execFileSync(process.platform==='win32'?'python':'python3',['-c','import json,sys,zipfile; print(json.dumps(zipfile.ZipFile(sys.argv[1]).namelist()))',join(root,'release','nofm-0.1.0.zip')],{encoding:'utf8'}));
 assert.deepEqual(names.sort(),[...files,'SHA256SUMS'].map(f=>'nofm-0.1.0/'+f).sort());
 }finally{rmSync(root,{recursive:true});}
});
