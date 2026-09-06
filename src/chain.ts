import Safe, { EthSafeSignature, generateTypedData } from '@safe-global/protocol-kit';
import { createPublicClient, http, parseAbi, getAddress, keccak256, stringToHex, zeroAddress, decodeEventLog, decodeFunctionData, decodeFunctionResult, recoverAddress, type Address, type Hex } from 'viem';
import { type Config, type SafeProfile, type SafeData, type Proposal, type TransactionIntent, invariant, stringify } from './model.js';

export const safeAbi = parseAbi([
 'function getOwners() view returns (address[])','function getThreshold() view returns (uint256)','function nonce() view returns (uint256)',
 'function VERSION() view returns (string)','function getModulesPaginated(address start,uint256 pageSize) view returns (address[],address)',
 'function getStorageAt(uint256 offset,uint256 length) view returns (bytes)',
 'function execTransaction(address to,uint256 value,bytes data,uint8 operation,uint256 safeTxGas,uint256 baseGas,uint256 gasPrice,address gasToken,address refundReceiver,bytes signatures) payable returns (bool success)',
 'event ExecutionSuccess(bytes32 txHash,uint256 payment)','event ExecutionFailure(bytes32 txHash,uint256 payment)'
]);
const sentinel = '0x0000000000000000000000000000000000000001' as Address;
const slot = (s:string) => BigInt(keccak256(stringToHex(s)));
export interface Chain {
 inspect(): Promise<SafeProfile>;
 build(t:TransactionIntent,p:SafeProfile):Promise<{data:SafeData;hash:Hex}>;
 simulate(t:TransactionIntent,p:SafeProfile):Promise<{blockNumber:string;result:string}>;
 prepare(p:Proposal,s:{owner:string;signature:Hex}[],sender:Address):Promise<{to:Address;data:Hex;value:string;chainId:number}>;
 reconcile(p:Proposal):Promise<Proposal>;
 validateSubmission(p:Proposal,hash:Hex):Promise<void>;
}
export class RpcChain implements Chain {
 clients;
 constructor(readonly config:Config) { this.clients=config.rpcUrls.map(url=>createPublicClient({transport:http(url,{timeout:15000,retryCount:0})})); }
 async inspect():Promise<SafeProfile> {
  const c=this.config;
  const ids=await Promise.all(this.clients.map(x=>x.getChainId()));
  invariant(ids.every(id=>id===c.chainId),'RPC_CHAIN_MISMATCH');
  const heights=await Promise.all(this.clients.map(x=>x.getBlockNumber()));
  const blockNumber=heights.reduce((a,b)=>a<b?a:b);
  invariant(heights.every(h=>h-blockNumber<=20n),'STALE_RPC_HEIGHT');
  const snapshots=await Promise.all(this.clients.map(async client=>{
   const read=(functionName:any,args?:any)=>client.readContract({address:c.safe,abi:safeAbi,functionName,args,blockNumber} as any) as Promise<any>;
   const [block,owners,threshold,nonce,version,modules,master,guard,handler,proxyCode]=await Promise.all([
    client.getBlock({blockNumber}),read('getOwners'),read('getThreshold'),read('nonce'),read('VERSION'),read('getModulesPaginated',[sentinel,21n]),
    client.getStorageAt({address:c.safe,slot:'0x0',blockNumber}),read('getStorageAt',[slot('guard_manager.guard.address'),1n]),read('getStorageAt',[slot('fallback_manager.handler.address'),1n]),client.getCode({address:c.safe,blockNumber})
   ]);
   invariant(Number(block.timestamp)*1000>Date.now()-180000 && Number(block.timestamp)*1000<Date.now()+60000,'STALE_RPC_BLOCK');
   invariant(master && getAddress(`0x${master.slice(-40)}`)===c.expectedSingleton,'SINGLETON_MISMATCH');
   const code=await client.getCode({address:c.expectedSingleton,blockNumber});
   invariant(code && keccak256(code)===c.expectedSingletonCodeHash && proxyCode && keccak256(proxyCode)===c.expectedProxyCodeHash,'CODE_HASH_MISMATCH');
   invariant(version==='1.4.1','UNVERIFIED_SAFE_VERSION');
   invariant(modules[0].length===0 && getAddress(modules[1])===sentinel,'MODULES_UNSUPPORTED');
   invariant(BigInt(guard)===0n && BigInt(handler)===0n,'GUARD_OR_HANDLER_UNSUPPORTED');
   const normalized=(owners as string[]).map(getAddress).sort();
   invariant(stringify(normalized)===stringify([...c.owners].sort()) && threshold===BigInt(c.threshold),'SAFE_CONFIG_CHANGED');
   const ownerCodes=await Promise.all(normalized.map(address=>client.getCode({address,blockNumber})));
   invariant(ownerCodes.every(code=>!code || code==='0x'),'CONTRACT_OR_DELEGATED_OWNER_UNSUPPORTED');
   const fingerprint=keccak256(stringToHex(stringify({owners:normalized,threshold,master,guard,handler,modules,proxyCode,code,version})));
   return {chainId:c.chainId,safe:c.safe,nonce:nonce.toString(),owners:normalized,threshold:Number(threshold),fingerprint,blockNumber:blockNumber.toString(),blockHash:block.hash!};
  }));
  invariant(stringify(snapshots[0])===stringify(snapshots[1]),'RPC_DISAGREEMENT');
  return snapshots[0];
 }
 async kit(url:string) { return Safe.init({provider:url,safeAddress:this.config.safe}); }
 async transaction(data:SafeData,url:string) {
  invariant(BigInt(data.nonce)<=BigInt(Number.MAX_SAFE_INTEGER),'SDK_NONCE_RANGE');
  const kit=await this.kit(url);
  const tx=await kit.createTransaction({transactions:[{to:data.to,value:data.value,data:data.data,operation:0}],options:{...data,nonce:Number(data.nonce)}});
  invariant(stringify({...tx.data,nonce:tx.data.nonce.toString()})===stringify({...tx.data,...data}),'SDK_TRANSACTION_MISMATCH');
  return {kit,tx};
 }
 async build(t:TransactionIntent,p:SafeProfile) {
  const data:SafeData={...t,nonce:p.nonce,safeTxGas:'0',baseGas:'0',gasPrice:'0',gasToken:zeroAddress,refundReceiver:zeroAddress};
  const hashes=await Promise.all(this.config.rpcUrls.map(async url=>{const {kit,tx}=await this.transaction(data,url);return await kit.getTransactionHash(tx) as Hex;}));
  invariant(hashes[0]===hashes[1],'RPC_HASH_DISAGREEMENT');return {data,hash:hashes[0]};
 }
 async simulate(t:TransactionIntent,p:SafeProfile) {
  const results=await Promise.all(this.clients.map(client=>client.call({account:p.safe,to:t.to,data:t.data,value:BigInt(t.value),blockNumber:BigInt(p.blockNumber)})));
  invariant(stringify(results[0])===stringify(results[1]),'RPC_SIMULATION_DISAGREEMENT');
  return {blockNumber:p.blockNumber,result:'CALL completed; no asset delta guarantee. Full Safe execution is simulated after signatures.'};
 }
 async prepare(p:Proposal,s:{owner:string;signature:Hex}[],sender:Address) {
  const now=await this.inspect();
  invariant(now.nonce===p.data.nonce && now.fingerprint===p.profile.fingerprint,'SAFE_CHANGED');
  invariant(s.length>=now.threshold,'INSUFFICIENT_SIGNATURES');
  const owners=new Set<string>();
  for(const sig of s){const owner=await recoverAddress({hash:p.hash,signature:sig.signature});invariant(now.owners.includes(owner)&&owner===getAddress(sig.owner)&&!owners.has(owner),'INVALID_OWNER_SIGNATURE');owners.add(owner);}
  const payloads=await Promise.all(this.config.rpcUrls.map(async (url,i)=>{
   const {kit,tx}=await this.transaction(p.data,url);
   invariant(await kit.getTransactionHash(tx)===p.hash,'HASH_MISMATCH');
   for(const sig of s)tx.addSignature(new EthSafeSignature(sig.owner,sig.signature));
   const data=await kit.getEncodedTransaction(tx) as Hex;
   const result=await this.clients[i].call({account:sender,to:now.safe,data,blockNumber:BigInt(now.blockNumber)});
   invariant(result.data && decodeFunctionResult({abi:safeAbi,functionName:'execTransaction',data:result.data})===true,'EXECUTION_SIMULATION_FAILED');
   return data;
  }));
  invariant(payloads[0]===payloads[1],'EXECUTION_DATA_DISAGREEMENT');
  return {to:now.safe,data:payloads[0],value:'0',chainId:now.chainId};
 }
 async validateSubmission(p:Proposal,hash:Hex) {
  const transactions=await Promise.all(this.clients.map(c=>c.getTransaction({hash})));
  for(const tx of transactions){
   invariant(tx.to?.toLowerCase()===p.profile.safe.toLowerCase()&&tx.value===0n,'WRONG_SUBMISSION_TARGET');
   const decoded=decodeFunctionData({abi:safeAbi,data:tx.input});invariant(decoded.functionName==='execTransaction','NOT_SAFE_EXECUTION');
   const a=decoded.args;const d=p.data;
   invariant(getAddress(a[0])===d.to&&a[1]===BigInt(d.value)&&a[2]===d.data&&a[3]===0&&a[4]===0n&&a[5]===0n&&a[6]===0n&&a[7]===zeroAddress&&a[8]===zeroAddress,'WRONG_SUBMISSION_DATA');
   // Only accept mined execution with the exact Safe hash; pending hints are not persisted.
   const candidate=await this.reconcile({...p,execution:{txHash:hash}},false);
   invariant(['SUBMITTED','CONFIRMED','EXECUTION_FAILED'].includes(candidate.state),'UNVERIFIED_SUBMISSION');
  }
 }
 async reconcile(p:Proposal,rediscover=true):Promise<Proposal> {
  if(!p.execution){
   try{
    const tips=await Promise.all(this.clients.map(c=>c.getBlockNumber()));const end=tips.reduce((a,b)=>a<b?a:b);
    // Bounded RPC queries; scan from creation so response loss and externally executed txs recover.
    const start=BigInt(p.profile.blockNumber);invariant(end-start<=100000n,'RECOVERY_RANGE_REQUIRES_OPERATOR');
    for(let from=start;from<=end;from+=2000n){
     const to=from+1999n<end?from+1999n:end;
     const logs=await this.clients[0].getLogs({address:p.profile.safe,events:[safeAbi.find(x=>x.type==='event'&&x.name==='ExecutionSuccess')!,safeAbi.find(x=>x.type==='event'&&x.name==='ExecutionFailure')!] as any,fromBlock:from,toBlock:to});
     for(const log of logs){try{const e=decodeEventLog({abi:safeAbi,data:log.data,topics:log.topics});if((e.eventName==='ExecutionSuccess'||e.eventName==='ExecutionFailure')&&e.args.txHash===p.hash&&log.transactionHash)return this.reconcile({...p,execution:{txHash:log.transactionHash}},false);}catch{}}
    }
    const finalized=end>=BigInt(this.config.confirmations)?end-BigInt(this.config.confirmations)+1n:0n;
    const nonces=await Promise.all(this.clients.map(c=>c.readContract({address:p.profile.safe,abi:safeAbi,functionName:'nonce',blockNumber:finalized})));
    if(nonces.every(n=>n>BigInt(p.data.nonce)))return {...p,state:'ABORTED'};
    return p;
   }catch{return {...p,state:'UNKNOWN'};}
  }
  try {
   const receipts=await Promise.all(this.clients.map(c=>c.getTransactionReceipt({hash:p.execution!.txHash})));
   invariant(stringify(receipts[0])===stringify(receipts[1]),'RECEIPT_DISAGREEMENT');
   const r=receipts[0];
   const blocks=await Promise.all(this.clients.map(c=>c.getBlock({blockNumber:r.blockNumber})));
   invariant(blocks.every(b=>b.hash===r.blockHash),'REORG');
   const events=r.logs.filter(l=>l.address.toLowerCase()===p.profile.safe.toLowerCase()).flatMap(l=>{try{return [decodeEventLog({abi:safeAbi,data:l.data,topics:l.topics})];}catch{return [];}});
   const success=events.some(e=>e.eventName==='ExecutionSuccess' && e.args.txHash===p.hash);
   const failure=events.some(e=>e.eventName==='ExecutionFailure' && e.args.txHash===p.hash);
   invariant(r.status==='success'&&(success!==failure),'NO_UNAMBIGUOUS_SAFE_RESULT');
   const nonces=await Promise.all(this.clients.map(c=>c.readContract({address:p.profile.safe,abi:safeAbi,functionName:'nonce',blockNumber:r.blockNumber})));
   invariant(nonces.every(n=>n>BigInt(p.data.nonce)),'NONCE_NOT_CONSUMED');
   const tips=await Promise.all(this.clients.map(c=>c.getBlockNumber()));
   const confirmed=tips.every(t=>t>=r.blockNumber+BigInt(this.config.confirmations)-1n);
   return {...p,state:confirmed?(failure?'EXECUTION_FAILED':'CONFIRMED'):'SUBMITTED',execution:{txHash:p.execution.txHash,blockNumber:r.blockNumber.toString(),blockHash:r.blockHash}};
  } catch {
   if(rediscover){const recovered=await this.reconcile({...p,execution:undefined},false);if(recovered.execution && recovered.state!=='UNKNOWN')return recovered;}
   return {...p,state:'UNKNOWN'};
  }
 }
}
export function typedData(p:Proposal) { return generateTypedData({safeAddress:p.profile.safe,safeVersion:'1.4.1',chainId:BigInt(p.profile.chainId),data:{...p.data,nonce:Number(p.data.nonce)}}); }
