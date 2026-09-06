import { DatabaseSync } from 'node:sqlite';
import { type Proposal, type State, stringify, invariant } from './model.js';

export class Store {
  readonly db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS proposals(id TEXT PRIMARY KEY, request_key TEXT UNIQUE NOT NULL, chain INTEGER NOT NULL, safe TEXT NOT NULL, nonce TEXT NOT NULL, state TEXT NOT NULL, body TEXT NOT NULL);
      CREATE UNIQUE INDEX IF NOT EXISTS nonce_reservation ON proposals(chain,safe,nonce);
      CREATE TABLE IF NOT EXISTS signatures(proposal TEXT REFERENCES proposals(id), owner TEXT NOT NULL, signature TEXT NOT NULL, PRIMARY KEY(proposal,owner));
      CREATE TABLE IF NOT EXISTS auth(token TEXT PRIMARY KEY, kind TEXT NOT NULL, body TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS telegram(owner TEXT PRIMARY KEY, chat TEXT NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS messages(proposal TEXT, chat TEXT, message INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(proposal,chat));
      CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
  }
  transaction<T>(f: () => T): T { this.db.exec('BEGIN IMMEDIATE'); try { const v=f(); this.db.exec('COMMIT'); return v; } catch(e) { this.db.exec('ROLLBACK'); throw e; } }
  get(id: string): Proposal { const r=this.db.prepare('SELECT body FROM proposals WHERE id=?').get(id); invariant(r,'NOT_FOUND'); return JSON.parse(r.body as string); }
  byKey(key: string): Proposal|undefined { const r=this.db.prepare('SELECT body FROM proposals WHERE request_key=?').get(key); return r ? JSON.parse(r.body as string) : undefined; }
  list(): Proposal[] { return this.db.prepare('SELECT body FROM proposals ORDER BY rowid DESC LIMIT 500').all().map(r=>JSON.parse(r.body as string)); }
  all(): Proposal[] { return this.db.prepare('SELECT body FROM proposals ORDER BY rowid').all().map(r=>JSON.parse(r.body as string)); }
  insert(p: Proposal, dailyLimit: string) {
    this.transaction(()=>{
      const rows=this.db.prepare('SELECT body FROM proposals').all().map(r=>JSON.parse(r.body as string) as Proposal);
      // Reserve all proposals, including expired signatures: off-chain expiry cannot revoke them.
      const spent=rows.filter(r=>r.createdAt >= Date.now()-86400000).reduce((s,r)=>s+BigInt(r.intent.value),0n);
      invariant(spent+BigInt(p.intent.value)<=BigInt(dailyLimit),'DAILY_NATIVE_LIMIT');
      this.db.prepare('INSERT INTO proposals VALUES(?,?,?,?,?,?,?)').run(p.id,p.key,p.profile.chainId,p.profile.safe,p.data.nonce,p.state,stringify(p));
    });
  }
  update(p: Proposal) { this.db.prepare('UPDATE proposals SET state=?,body=? WHERE id=?').run(p.state,stringify(p),p.id); }
  state(id:string,state:State) { const p=this.get(id); p.state=state; this.update(p); return p; }
  signatures(id:string): {owner:string;signature:`0x${string}`}[] { return this.db.prepare('SELECT owner,signature FROM signatures WHERE proposal=? ORDER BY owner').all(id) as never; }
  authPut(token:string,kind:string,body:unknown,expires:number) { this.db.prepare('DELETE FROM auth WHERE expires<?').run(Date.now()); this.db.prepare('INSERT INTO auth VALUES(?,?,?,?)').run(token,kind,stringify(body),expires); }
  authGet(token:string,kind:string,consume=false): any { return this.transaction(()=>{ const r=this.db.prepare('SELECT body,expires FROM auth WHERE token=? AND kind=?').get(token,kind); invariant(r && Number(r.expires)>Date.now(),'AUTH_REQUIRED'); if(consume)this.db.prepare('DELETE FROM auth WHERE token=?').run(token); return JSON.parse(r.body as string); }); }
  close() { this.db.close(); }
}
