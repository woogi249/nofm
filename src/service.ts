import { randomUUID } from 'node:crypto';
import { getAddress, recoverAddress, type Address, type Hex } from 'viem';
import { type Chain, typedData } from './chain.js';
import { Store } from './store.js';
import { type Config, type Proposal, intentSchema, invariant, stringify } from './model.js';
import { evaluatePolicy } from './policy.js';

export class Service {
 constructor(readonly config:Config,readonly store:Store,readonly chain:Chain) {}
 async simulate(input:unknown) { const intent=intentSchema.parse(input); const policy=evaluatePolicy(this.config,intent); invariant(policy.allowed,'POLICY_BLOCKED'); const profile=await this.chain.inspect(); return {intent,policy,profile,simulation:await this.chain.simulate(intent,profile)}; }
 async propose(input:unknown,key:string) {
  invariant(this.config.liveEnabled,'LIVE_DISABLED');invariant(/^[a-zA-Z0-9_-]{8,128}$/.test(key),'INVALID_IDEMPOTENCY_KEY');
  const intent=intentSchema.parse(input);const existing=this.store.byKey(key);
  if(existing){invariant(stringify(existing.intent)===stringify(intent),'IDEMPOTENCY_CONFLICT');return this.public(existing);}
  const result=await this.simulate(intent);const tx=await this.chain.build(intent,result.profile);
  const now=Date.now();const p:Proposal={id:randomUUID(),key,...result,...tx,createdAt:now,expiresAt:now+this.config.ttlSeconds*1000,state:'AWAITING_SIGNATURES'};
  this.store.insert(p,this.config.policy.dailyNativeValue);return this.public(p);
 }
 public(p:Proposal) { return JSON.parse(stringify({...p,signers:this.store.signatures(p.id).map(s=>s.owner),typedData:typedData(p)})); }
 get(id:string) { let p=this.store.get(id); if(p.expiresAt<=Date.now()&&['AWAITING_SIGNATURES','READY'].includes(p.state))p=this.store.state(id,'EXPIRED');return this.public(p); }
 async sign(id:string,signature:Hex,sessionOwner:Address) {
  invariant(/^0x[0-9a-fA-F]{130}$/.test(signature)&&['1b','1c'].includes(signature.slice(-2).toLowerCase()),'EOA_TYPED_SIGNATURE_ONLY');
  const p=this.get(id);invariant(['AWAITING_SIGNATURES','READY'].includes(p.state),'NOT_SIGNABLE');
  const current=await this.chain.inspect();invariant(current.fingerprint===p.profile.fingerprint&&current.nonce===p.data.nonce,'SAFE_CHANGED');
  const owner=await recoverAddress({hash:p.hash,signature});invariant(owner===sessionOwner&&current.owners.includes(owner),'INVALID_SIGNER');
  this.store.transaction(()=>{ const latest=this.store.get(id);invariant(latest.expiresAt>Date.now()&&['AWAITING_SIGNATURES','READY'].includes(latest.state),'NOT_SIGNABLE');
   this.store.db.prepare('INSERT INTO signatures VALUES(?,?,?) ON CONFLICT(proposal,owner) DO NOTHING').run(id,owner.toLowerCase(),signature);
   latest.state=this.store.signatures(id).length>=current.threshold?'READY':'AWAITING_SIGNATURES';this.store.update(latest);
  });return this.get(id);
 }
 async prepare(id:string,sender:Address) { const p=this.get(id);invariant(p.state==='READY'&&p.expiresAt>Date.now(),'NOT_READY');invariant(evaluatePolicy(this.config,p.intent).allowed,'POLICY_CHANGED'); const payload=await this.chain.prepare(p,this.store.signatures(id),sender);invariant(p.expiresAt>Date.now(),'EXPIRED');return payload; }
 async submitted(id:string,txHash:Hex) { const p=this.store.get(id);await this.chain.validateSubmission(p,txHash);invariant(!p.execution || p.execution.txHash===txHash,'EXECUTION_ALREADY_RECORDED');p.execution={txHash};p.state='SUBMITTED';this.store.update(p);return this.get(id); }
 async poll() { for(const p of this.store.all()){
  const observed=await this.chain.reconcile(p);
  // Async RPC reads must never overwrite signatures/state committed while polling.
  this.store.transaction(()=>{const latest=this.store.get(p.id);if(observed.execution || observed.state==='ABORTED')this.store.update({...latest,state:observed.state,execution:observed.execution});});
  this.get(p.id);
 } }
}
