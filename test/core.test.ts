import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { privateKeyToAccount } from 'viem/accounts';
import { generatePrivateKey } from 'viem/accounts';
import { hashTypedData, zeroAddress, encodeFunctionData, erc20Abi, maxUint256, type Hex } from 'viem';
import { configSchema, intentSchema, type Proposal, type SafeProfile, type SafeData } from '../src/model.js';
import { type Chain, typedData } from '../src/chain.js';
import { Store } from '../src/store.js';
import { Service } from '../src/service.js';
import { evaluatePolicy } from '../src/policy.js';
import { createServer } from '../src/server.js';

const accounts=Array.from({length:6},()=>privateKeyToAccount(generatePrivateKey()));
const addr=(n:number)=>`0x${n.toString(16).padStart(40,'0')}` as const;
const h=`0x${'ab'.repeat(32)}` as Hex;
test('test runtime uses supported Node 24',()=>assert.equal(process.versions.node.split('.')[0],'24'));
function fixture(threshold=2,count=3,path=':memory:') {
 const config=configSchema.parse({origin:'https://nofm.example',chainId:8453,rpcUrls:['https://rpc-a.example','https://rpc-b.example'],safe:addr(100),owners:accounts.slice(0,count).map(a=>a.address),threshold,expectedSingleton:addr(101),expectedSingletonCodeHash:h,expectedProxyCodeHash:h,liveEnabled:true,policy:{expert:false,recipients:[addr(102)],contracts:[],tokens:[addr(103)],maxNativeValue:'100',dailyNativeValue:'200',maxTokenAmount:'1000'}});
 const profile:SafeProfile={chainId:8453,safe:config.safe,nonce:'0',owners:config.owners,threshold,fingerprint:h,blockNumber:'1',blockHash:h};
 const chain:Chain={inspect:async()=>profile,build:async(intent,p)=>{const data:SafeData={...intent,nonce:p.nonce,safeTxGas:'0',baseGas:'0',gasPrice:'0',gasToken:zeroAddress,refundReceiver:zeroAddress};return {data,hash:hashTypedData(typedData({data,profile:p} as Proposal) as any)};},simulate:async()=>({blockNumber:'1',result:'synthetic simulation'}),prepare:async()=>({to:config.safe,data:'0x',value:'0',chainId:8453}),validateSubmission:async()=>{},reconcile:async p=>p};
 const store=new Store(path);const service=new Service(config,store,chain);return {config,profile,chain,store,service};
}
const intent={to:addr(102),value:'1',data:'0x',operation:0};
for(const [n,m] of [[1,1],[1,3],[2,3],[3,5],[5,5]])test(`${n}-of-${m}: distinct EOA signatures control READY`,async()=>{
 const f=fixture(n,m);try{const p=await f.service.propose(intent,'threshold-test');
 for(let i=0;i<n;i++){const signature=await accounts[i].signTypedData(p.typedData as any);const result=await f.service.sign(p.id,signature,accounts[i].address);assert.equal(result.state,i+1===n?'READY':'AWAITING_SIGNATURES');}
 assert.equal(f.store.signatures(p.id).length,n);
 }finally{f.store.close();}
});
test('duplicates never increase threshold; outsider and altered payload are rejected',async()=>{
 const f=fixture();try{const p=await f.service.propose(intent,'dedupe-test');const signature=await accounts[0].signTypedData(p.typedData as any);
 await Promise.all([f.service.sign(p.id,signature,accounts[0].address),f.service.sign(p.id,signature,accounts[0].address)]);assert.equal(f.store.signatures(p.id).length,1);
 await assert.rejects(f.service.sign(p.id,await accounts[5].signTypedData(p.typedData as any),accounts[5].address));
 const mutated=structuredClone(p.typedData) as any;mutated.message.value='2';await assert.rejects(f.service.sign(p.id,await accounts[0].signTypedData(mutated),accounts[0].address));
 await assert.rejects(f.service.prepare(p.id,accounts[0].address),/NOT_READY/);
 }finally{f.store.close();}
});
test('every Safe transaction field and domain changes digest',async()=>{
 const f=fixture();try{const p=await f.service.propose(intent,'tamper-test');for(const [field,value] of Object.entries({to:addr(104),value:'2',data:'0x1234',operation:1,nonce:'1',safeTxGas:'1',baseGas:'1',gasPrice:'1',gasToken:addr(104),refundReceiver:addr(104)})){const t=structuredClone(p.typedData) as any;t.message[field]=value;assert.notEqual(hashTypedData(t),p.hash,field);}for(const [field,value]of Object.entries({chainId:56,verifyingContract:addr(105)})){const t=structuredClone(p.typedData) as any;t.domain[field]=value;assert.notEqual(hashTypedData(t),p.hash,field);}}finally{f.store.close();}
});
test('nonce reservations, idempotency, expiry and restart',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'nofm-test-'));const path=join(dir,'state.db');const f=fixture(2,3,path);let id:string;
 try {const p=await f.service.propose(intent,'restart-test');id=p.id;assert.equal((await f.service.propose(intent,'restart-test')).id,p.id);
 await assert.rejects(f.service.propose({...intent,value:'2'},'restart-test'),/IDEMPOTENCY_CONFLICT/);
 await assert.rejects(f.service.propose(intent,'other-key'));
 const expired=f.store.get(id);expired.expiresAt=0;f.store.update(expired);assert.equal(f.service.get(id).state,'EXPIRED');
 await assert.rejects(f.service.sign(id,await accounts[0].signTypedData(p.typedData as any),accounts[0].address),/NOT_SIGNABLE/);
 await assert.rejects(f.service.propose(intent,'after-expiry'));
 }finally{f.store.close();}
 const reopened=new Store(path);try{assert.equal(reopened.get(id!).state,'EXPIRED');}finally{reopened.close();rmSync(dir,{recursive:true});}
});
test('expert mode never permits administration, batch, delegatecall, unlimited token approval',()=>{
 const f=fixture();try{f.config.policy.expert=true;assert.equal(evaluatePolicy(f.config,intentSchema.parse({...intent,data:'0x12345678'})).allowed,true);
 assert.equal(evaluatePolicy(f.config,{...intent,to:f.config.safe} as any).allowed,false);
 assert.equal(evaluatePolicy(f.config,{...intent,operation:1} as any).allowed,false);
 assert.equal(evaluatePolicy(f.config,{...intent,data:'0x8d80ff0a'} as any).allowed,false);
 const data=encodeFunctionData({abi:erc20Abi,functionName:'approve',args:[addr(102),maxUint256]});assert.equal(evaluatePolicy(f.config,{...intent,to:addr(103),data} as any).allowed,false);
 assert.throws(()=>intentSchema.parse({...intent,value:1}));assert.throws(()=>intentSchema.parse({...intent,privateKey:'forbidden'}));
 }finally{f.store.close();}
});
test('owner mutation and simulation failures fail closed',async()=>{
 const f=fixture();try{const p=await f.service.propose(intent,'config-test');f.profile.fingerprint=`0x${'cd'.repeat(32)}`; // clone original persisted profile is immutable
 await assert.rejects(f.service.sign(p.id,await accounts[0].signTypedData(p.typedData as any),accounts[0].address),/SAFE_CHANGED/);
 f.chain.simulate=async()=>{throw new Error('SIMULATION_FAILED');};await assert.rejects(f.service.propose(intent,'simulation-test'));
 }finally{f.store.close();}
});
test('web authentication, host, CSRF, MCP capability boundary, no signature disclosure',async()=>{
 const f=fixture();const app=createServer(f.service,'x'.repeat(32));const headers={host:'nofm.example',origin:'https://nofm.example'};
 try {
 assert.equal((await app.inject({url:'/',headers})).statusCode,200);
 assert.equal((await app.inject({url:'/app.js',headers})).statusCode,200);
 assert.equal((await app.inject({method:'POST',url:'/api/challenge',headers:{host:'evil.example',origin:headers.origin},payload:{owner:accounts[0].address}})).statusCode,400);
 assert.equal((await app.inject({method:'POST',url:'/api/challenge',headers:{host:headers.host},payload:{owner:accounts[0].address}})).statusCode,403);
 const ch=(await app.inject({method:'POST',url:'/api/challenge',headers,payload:{owner:accounts[0].address}})).json();const signature=await accounts[0].signMessage({message:ch.message});
 const auth=await app.inject({method:'POST',url:'/api/auth',headers,payload:{nonce:ch.nonce,signature}});assert.equal(auth.statusCode,200);const cookie=String(auth.headers['set-cookie']).split(';')[0];assert.match(cookie,/__Host-nofm=/);
 const p=await f.service.propose(intent,'web-proposal');
 assert.equal((await app.inject({url:`/api/proposals/${p.id}`,headers:{...headers,cookie}})).statusCode,200);
 assert.equal((await app.inject({url:`/api/proposals/${p.id}`,headers})).statusCode,400);
 assert.equal((await app.inject({method:'POST',url:'/api/auth',headers,payload:{nonce:ch.nonce,signature}})).statusCode,400);
 const mcp=await app.inject({method:'POST',url:'/mcp',headers:{host:headers.host,authorization:`Bearer ${'x'.repeat(32)}`,accept:'application/json, text/event-stream'},payload:{jsonrpc:'2.0',id:1,method:'tools/list',params:{}}});
 assert.equal(mcp.statusCode,200);const names=mcp.json().result.tools.map((t:any)=>t.name);assert.deepEqual(names.sort(),['get_proposal','inspect_safe','list_proposals','propose_transaction','simulate_transaction']);
 assert.equal(stringContainsSignatures(f.service.get(p.id)),false);
 }finally{await app.close();f.store.close();}
});
function stringContainsSignatures(value:unknown){return JSON.stringify(value).includes('"signature":');}


test('wallet sessions and challenges reject changed owners and Safe scope',async()=>{
 const f=fixture();const app=createServer(f.service,'x'.repeat(32));const headers={host:'nofm.example',origin:'https://nofm.example'};
 try {
 const challenge=async()=> (await app.inject({method:'POST',url:'/api/challenge',headers,payload:{owner:accounts[0].address}})).json();
 const ch=await challenge();const sig=await accounts[0].signMessage({message:ch.message});
 const auth=await app.inject({method:'POST',url:'/api/auth',headers,payload:{nonce:ch.nonce,signature:sig}});
 const cookie=String(auth.headers['set-cookie']).split(';')[0];const p=await f.service.propose(intent,'session-scope-test');
 const pending=await challenge();const pendingSig=await accounts[0].signMessage({message:pending.message});
 f.profile.owners=f.profile.owners.filter(o=>o!==accounts[0].address);
 assert.equal((await app.inject({url:`/api/proposals/${p.id}`,headers:{...headers,cookie}})).statusCode,400);
 assert.equal((await app.inject({method:'POST',url:'/api/telegram-link',headers:{...headers,cookie},payload:{}})).statusCode,400);
 assert.equal((await app.inject({method:'POST',url:'/api/auth',headers,payload:{nonce:pending.nonce,signature:pendingSig}})).statusCode,400);
 f.profile.owners=f.config.owners;f.config.safe=addr(999);
 assert.equal((await app.inject({url:`/api/proposals/${p.id}`,headers:{...headers,cookie}})).statusCode,400);
 }finally{await app.close();f.store.close();}
});
