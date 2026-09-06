import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeAbiParameters, encodeEventTopics, encodeFunctionData, zeroAddress, type Hex } from 'viem';
import { RpcChain, safeAbi } from '../src/chain.js';
import { configSchema, type Proposal } from '../src/model.js';
import { Service } from '../src/service.js';
import { type Store } from '../src/store.js';

const addr=(n:number)=>`0x${n.toString(16).padStart(40,'0')}` as const;
const hash=(n:number)=>`0x${n.toString(16).padStart(64,'0')}` as Hex;
function fixture() {
 const config=configSchema.parse({origin:'https://nofm.example',chainId:8453,rpcUrls:['https://rpc-a.example','https://rpc-b.example'],safe:addr(100),owners:[addr(101)],threshold:1,expectedSingleton:addr(102),expectedSingletonCodeHash:hash(1),expectedProxyCodeHash:hash(2),confirmations:3,policy:{recipients:[addr(103)],contracts:[],tokens:[],maxNativeValue:'10',dailyNativeValue:'20',maxTokenAmount:'10'}});
 const intent={to:addr(103),value:'1',data:'0x' as Hex,operation:0 as const};
 const p:Proposal={id:'synthetic',key:'synthetic-key',intent,data:{...intent,nonce:'7',safeTxGas:'0',baseGas:'0',gasPrice:'0',gasToken:zeroAddress,refundReceiver:zeroAddress},hash:hash(3),profile:{chainId:8453,safe:config.safe,nonce:'7',owners:config.owners,threshold:1,fingerprint:hash(4),blockNumber:'90',blockHash:hash(5)},createdAt:Date.now(),expiresAt:Date.now()+60000,state:'READY',policy:{allowed:true,kind:'native',warnings:[],decoded:null},simulation:{blockNumber:'90',result:'synthetic'},execution:{txHash:hash(6)}};
 const event=(name:'ExecutionSuccess'|'ExecutionFailure',txHash=p.hash,address=config.safe)=>({address,data:encodeAbiParameters([{type:'bytes32'},{type:'uint256'}],[txHash,0n]),topics:encodeEventTopics({abi:safeAbi,eventName:name}),transactionHash:hash(6)});
 const receipt:any={transactionHash:hash(6),status:'success',blockNumber:100n,blockHash:hash(7),logs:[event('ExecutionSuccess')]};
 const input=encodeFunctionData({abi:safeAbi,functionName:'execTransaction',args:[intent.to,1n,'0x',0,0n,0n,0n,zeroAddress,zeroAddress,'0x']});
 const clients=[0,1].map(()=>({getChainId:async()=>8453,getTransactionReceipt:async()=>structuredClone(receipt),getBlock:async()=>({hash:hash(7),timestamp:BigInt(Math.floor(Date.now()/1000))}),getBlockNumber:async()=>102n,readContract:async()=>8n,getLogs:async()=>receipt.logs,getTransaction:async()=>({to:config.safe,value:0n,input})}));
 const chain=new RpcChain(config);chain.clients=clients as any;return {chain,p,clients,receipt,event};
}

test('confirmation requires exact Safe event, consumed nonce and both RPCs',async()=>{
 const f=fixture();assert.equal((await f.chain.reconcile(f.p)).state,'CONFIRMED');
 f.receipt.logs=[f.event('ExecutionSuccess',hash(99))];assert.equal((await f.chain.reconcile(f.p)).state,'UNKNOWN');
 f.receipt.logs=[f.event('ExecutionSuccess',f.p.hash,addr(999))];assert.equal((await f.chain.reconcile(f.p)).state,'UNKNOWN');
 f.receipt.logs=[f.event('ExecutionSuccess')];f.clients[1].readContract=async()=>7n;assert.equal((await f.chain.reconcile(f.p)).state,'UNKNOWN');
});
test('receipt disagreement and canonical block changes invalidate confirmation',async()=>{
 const f=fixture();f.clients[1].getTransactionReceipt=async()=>({...f.receipt,blockHash:hash(99)});assert.equal((await f.chain.reconcile(f.p)).state,'UNKNOWN');
 const g=fixture();g.clients[1].getBlock=async()=>({hash:hash(99),timestamp:BigInt(Math.floor(Date.now()/1000))});assert.equal((await g.chain.reconcile({...g.p,state:'CONFIRMED'})).state,'UNKNOWN');
});
test('success remains submitted before configured confirmations',async()=>{
 const f=fixture();f.clients[1].getBlockNumber=async()=>101n;assert.equal((await f.chain.reconcile(f.p)).state,'SUBMITTED');
});
test('Safe failure inside a successful receipt requires confirmations too',async()=>{
 const f=fixture();f.receipt.logs=[f.event('ExecutionFailure')];f.clients[1].getBlockNumber=async()=>100n;
 assert.equal((await f.chain.reconcile(f.p)).state,'SUBMITTED');
 f.clients[1].getBlockNumber=async()=>102n;const failed=await f.chain.reconcile(f.p);assert.equal(failed.state,'EXECUTION_FAILED');assert.equal(failed.execution?.blockHash,hash(7));
});
test('reverted receipts cannot establish a matching Safe failure',async()=>{
 const f=fixture();f.receipt.status='reverted';f.receipt.logs=[f.event('ExecutionFailure')];assert.equal((await f.chain.reconcile(f.p)).state,'UNKNOWN');
});
test('response loss recovers execution from matching logs and verifies both receipts',async()=>{
 const f=fixture();delete f.p.execution;const recovered=await f.chain.reconcile(f.p);assert.equal(recovered.state,'CONFIRMED');assert.equal(recovered.execution?.txHash,hash(6));
 f.clients[1].getTransactionReceipt=async()=>{throw new Error('synthetic unavailable receipt');};assert.equal((await f.chain.reconcile(f.p)).state,'UNKNOWN');
});
test('temporary recovery RPC failure does not permanently discard signature readiness',async()=>{
 const f=fixture();delete f.p.execution;f.clients[0].getLogs=async()=>{throw new Error('synthetic outage');};
 let saved=structuredClone(f.p);
 const store={all:()=>[structuredClone(saved)],get:()=>structuredClone(saved),transaction:(fn:()=>void)=>fn(),update:(p:Proposal)=>{saved=structuredClone(p);},signatures:()=>[]} as unknown as Store;
 const service=new Service(f.chain.config,store,f.chain);await service.poll();assert.equal(saved.state,'READY');
});
test('poll does not overwrite readiness committed during recovery RPC reads',async()=>{
 const f=fixture();delete f.p.execution;f.p.state='AWAITING_SIGNATURES';let saved=structuredClone(f.p);
 let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
 f.chain.reconcile=async p=>{await gate;return p;};
 const store={all:()=>[structuredClone(saved)],get:()=>structuredClone(saved),transaction:(fn:()=>void)=>fn(),update:(p:Proposal)=>{saved=structuredClone(p);},signatures:()=>[]} as unknown as Store;
 const service=new Service(f.chain.config,store,f.chain);const polling=service.poll();saved.state='READY';release();await polling;assert.equal(saved.state,'READY');
});
test('a different execution consuming the reserved nonce retires the proposal',async()=>{
 const f=fixture();delete f.p.execution;for(const c of f.clients)c.getLogs=async()=>[];
 assert.equal((await f.chain.reconcile(f.p)).state,'ABORTED');
});
test('submission hints reject wrong targets, changed calldata and unmined hashes',async()=>{
 const f=fixture();await f.chain.validateSubmission(f.p,hash(6));
 f.clients[0].getTransaction=async()=>({to:addr(999),value:0n,input:'0x' as Hex});await assert.rejects(f.chain.validateSubmission(f.p,hash(6)),/WRONG_SUBMISSION_TARGET/);
 const g=fixture();g.clients[0].getTransaction=async()=>({to:g.p.profile.safe,value:0n,input:encodeFunctionData({abi:safeAbi,functionName:'execTransaction',args:[g.p.intent.to,2n,'0x',0,0n,0n,0n,zeroAddress,zeroAddress,'0x']})});await assert.rejects(g.chain.validateSubmission(g.p,hash(6)),/WRONG_SUBMISSION_DATA/);
 const h=fixture();h.clients[1].getTransactionReceipt=async()=>{throw new Error('synthetic pending');};await assert.rejects(h.chain.validateSubmission(h.p,hash(6)),/UNVERIFIED_SUBMISSION/);
});
test('inspect rejects wrong networks and stale RPC heights before trusting Safe reads',async()=>{
 const f=fixture();f.clients[1].getChainId=async()=>56;await assert.rejects(f.chain.inspect(),/RPC_CHAIN_MISMATCH/);
 const g=fixture();g.clients[1].getBlockNumber=async()=>200n;await assert.rejects(g.chain.inspect(),/STALE_RPC_HEIGHT/);
});


test('orphaned execution is recovered under a new envelope hash after reorg',async()=>{
 const f=fixture();const replacement=hash(88);
 f.receipt.transactionHash=replacement;f.receipt.logs=[{...f.event('ExecutionSuccess'),transactionHash:replacement}];
 for(const c of f.clients)c.getTransactionReceipt=async(args?:any)=>{if(args.hash!==replacement)throw Error('orphaned');return structuredClone(f.receipt);};
 const recovered=await f.chain.reconcile(f.p);assert.equal(recovered.state,'CONFIRMED');assert.equal(recovered.execution?.txHash,replacement);
 await assert.rejects(f.chain.validateSubmission(f.p,hash(6)),/UNVERIFIED_SUBMISSION/);
});
