import { createHash } from 'node:crypto';
import { Service } from './service.js';
import { stringify, invariant } from './model.js';

export class Telegram {
 constructor(readonly service:Service,private readonly botToken:string) { invariant(/^\d+:[A-Za-z0-9_-]+$/.test(botToken),'INVALID_BOT_TOKEN'); }
 private async call(method:string,body:unknown):Promise<any> {
  const response=await fetch(`https://api.telegram.org/bot${this.botToken}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:stringify(body),signal:AbortSignal.timeout(15000)});
  const result=await response.json() as any;invariant(response.ok&&result.ok,'TELEGRAM_REQUEST_FAILED');return result.result;
 }
 async tick() {
  const db=this.service.store.db;const row=db.prepare("SELECT value FROM meta WHERE key='telegram_offset'").get();
  const updates=await this.call('getUpdates',{offset:row?Number(row.value):0,timeout:0,allowed_updates:['message']});
  for(const update of updates) {
   const message=update.message;
   if(message?.chat?.type==='private' && /^\/start [a-f0-9]{64}$/.test(message.text??'')) {
    try {const code=message.text.slice(7);const who=this.service.store.authGet(createHash('sha256').update(code).digest('hex'),'telegram',true);
     const c=this.service.config;invariant(stringify(who.scope)===stringify({origin:c.origin,chainId:c.chainId,safe:c.safe}),'AUTH_SCOPE_CHANGED');
     invariant((await this.service.chain.inspect()).owners.includes(who.owner),'NOT_OWNER');
     db.prepare('INSERT INTO telegram(owner,chat) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET chat=excluded.chat').run(who.owner,String(message.chat.id));
    }catch { /* Invalid/expired codes reveal no owner details to Telegram. */ }
   }
   db.prepare("INSERT INTO meta VALUES('telegram_offset',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(update.update_id+1));
  }
  for(const p of this.service.store.all())for(const target of db.prepare('SELECT owner,chat FROM telegram').all()) {
   if(!p.profile.owners.includes(target.owner as any))continue;
   const text=`nofm · ${p.policy.kind}\nChain ${p.profile.chainId}\nSafe ${p.profile.safe}\nTo ${p.intent.to}\nValue ${p.intent.value} (native base units)\n${stringify(p.policy.decoded)}\n${p.state} · ${this.service.store.signatures(p.id).length}/${p.profile.threshold}\n${p.policy.warnings.join('\n')}\nExpiry stops service acceptance, not on-chain signature validity.`;
   const url=`${this.service.config.origin}/#${p.id}`;
   const body={chat_id:target.chat,text,reply_markup:{inline_keyboard:[[{text:'거래 확인·서명 / Review',url},{text:'상태 확인 / Status',url}]]}};
   const old=db.prepare('SELECT message,body FROM messages WHERE proposal=? AND chat=?').get(p.id,target.chat);
   if(old?.body===text)continue;
   const sent=await this.call(old?'editMessageText':'sendMessage',old?{...body,message_id:old.message}:body);
   db.prepare('INSERT INTO messages VALUES(?,?,?,?) ON CONFLICT(proposal,chat) DO UPDATE SET body=excluded.body').run(p.id,target.chat,old?.message??sent.message_id,text);
  }
 }
}
