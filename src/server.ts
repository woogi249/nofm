import Fastify from 'fastify';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { verifyMessage } from 'viem';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { address, hex, intentSchema, invariant, stringify } from './model.js';
import { Service } from './service.js';

const token=()=>randomBytes(32).toString('hex');
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
export function createServer(service:Service,mcpToken:string) {
 invariant(mcpToken.length>=32,'MCP_TOKEN_TOO_SHORT');
 const app=Fastify({logger:false,trustProxy:false,bodyLimit:65536});
 const c=service.config;const store=service.store;const limits=new Map<string,{count:number;until:number}>();
 const publicRoot=new URL(import.meta.url.includes('/dist/')?'../../public/':'../public/',import.meta.url);
 app.addHook('onRequest',async(req,reply)=>{
  const now=Date.now();for(const [key,v] of limits)if(v.until<now)limits.delete(key);
  const rate=limits.get(req.ip)??{count:0,until:now+60000};rate.count++;limits.set(req.ip,rate);
  if(rate.count>120 || limits.size>10000)return reply.code(429).send({error:'RATE_LIMIT'});
  const walletConnect=c.walletConnectProjectId?' https://*.walletconnect.com wss://*.walletconnect.com https://*.walletconnect.org wss://*.walletconnect.org https://*.reown.com':'';
  reply.headers({'cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','content-security-policy':`default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'${walletConnect}; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,'strict-transport-security':'max-age=31536000'});
  if(req.headers.host!==new URL(c.origin).host)return reply.code(400).send({error:'HOST_MISMATCH'});
  if(req.headers.origin && req.headers.origin!==c.origin)return reply.code(403).send({error:'ORIGIN_MISMATCH'});
  if(req.method==='POST' && req.url!=='/mcp' && req.headers.origin!==c.origin)return reply.code(403).send({error:'CSRF'});
 });
 app.setErrorHandler((_e,_req,reply)=>reply.code(400).send({error:'REQUEST_REJECTED'}));
 const scope=()=>({origin:c.origin,chainId:c.chainId,safe:c.safe});
 const checkOwner=async(who:any)=>{invariant(stringify(who.scope)===stringify(scope()),'AUTH_SCOPE_CHANGED');const profile=await service.chain.inspect();invariant(profile.owners.includes(who.owner),'NOT_OWNER');return who;};
 const session=async(req:any)=>{ const raw=req.headers.cookie?.split(';').map((s:string)=>s.trim()).find((s:string)=>s.startsWith('__Host-nofm='))?.slice(12);invariant(raw,'AUTH_REQUIRED');return checkOwner(store.authGet(digest(raw),'session')); };
 app.get('/',async(_req,reply)=>reply.type('text/html').send(await readFile(new URL('index.html',publicRoot),'utf8')));
 app.get('/app.js',async(_req,reply)=>reply.type('text/javascript').send(await readFile(new URL('app.js',publicRoot),'utf8')));
 app.get('/style.css',async(_req,reply)=>reply.type('text/css').send(await readFile(new URL('style.css',publicRoot),'utf8')));
 app.get('/api/connection',async()=>({chainId:c.chainId,walletConnectProjectId:c.walletConnectProjectId}));
 app.post('/api/challenge',async req=>{
  const {owner}=z.object({owner:address}).strict().parse(req.body);const profile=await service.chain.inspect();invariant(profile.owners.includes(owner),'NOT_OWNER');
  const nonce=token();const expires=Date.now()+300000;const message=`nofm wallet authentication\nOrigin: ${c.origin}\nChain: ${c.chainId}\nSafe: ${c.safe}\nOwner: ${owner}\nNonce: ${nonce}\nExpires: ${new Date(expires).toISOString()}\nThis authenticates a session only; it does not approve a transaction.`;
  store.authPut(digest(nonce),'challenge',{owner,message,scope:scope()},expires);return {nonce,message};
 });
 app.post('/api/auth',async(req,reply)=>{
  const {nonce,signature}=z.object({nonce:z.string().length(64),signature:hex}).strict().parse(req.body);const challenge=store.authGet(digest(nonce),'challenge',true);
  await checkOwner(challenge);
  invariant(await verifyMessage({address:challenge.owner,message:challenge.message,signature}),'BAD_AUTH_SIGNATURE');
  const raw=token();store.authPut(digest(raw),'session',{owner:challenge.owner,scope:scope()},Date.now()+900000);
  reply.header('set-cookie',`__Host-nofm=${raw}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=900`);return {owner:challenge.owner};
 });
 app.get('/api/proposals/:id',async req=>{await session(req);return service.get((req.params as {id:string}).id);});
 app.post('/api/proposals/:id/sign',async req=>{const who=await session(req);const body=z.object({signature:hex}).strict().parse(req.body);return service.sign((req.params as {id:string}).id,body.signature,who.owner);});
 app.post('/api/proposals/:id/prepare',async req=>{const who=await session(req);return service.prepare((req.params as {id:string}).id,who.owner);});
 app.post('/api/proposals/:id/submitted',async req=>{await session(req);const body=z.object({txHash:hex.refine(v=>v.length===66)}).strict().parse(req.body);return service.submitted((req.params as {id:string}).id,body.txHash);});
 app.post('/api/telegram-link',async req=>{const who=await session(req);const code=token();store.authPut(digest(code),'telegram',{owner:who.owner,scope:scope()},Date.now()+300000);return {code,expiresIn:300};});
 app.post('/mcp',async(req,reply)=>{
  const supplied=req.headers.authorization??'';const expected=`Bearer ${mcpToken}`;
  if(supplied.length!==expected.length || !timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))return reply.code(401).send({error:'UNAUTHORIZED'});
  const mcp=new McpServer({name:'nofm',version:'0.1.0'});
  const wrap=(fn:()=>Promise<unknown>|unknown)=>async()=>{try{return {content:[{type:'text' as const,text:stringify(await fn())}]};}catch{return {isError:true,content:[{type:'text' as const,text:'Request rejected; inspect operator diagnostics without exposing credentials.'}]};}};
  const read={readOnlyHint:true,destructiveHint:false,openWorldHint:true};
  mcp.registerTool('inspect_safe',{description:'Inspect the configured Safe and RPC agreement.',annotations:read},wrap(()=>service.chain.inspect()));
  mcp.registerTool('list_proposals',{description:'List proposals without raw owner signatures.',annotations:read},wrap(()=>store.list().map(p=>service.get(p.id))));
  mcp.registerTool('get_proposal',{inputSchema:{id:z.string().uuid()},annotations:read},async({id})=>wrap(()=>service.get(id))());
  mcp.registerTool('simulate_transaction',{inputSchema:{transaction:intentSchema},annotations:read},async({transaction})=>wrap(()=>service.simulate(transaction))());
  mcp.registerTool('propose_transaction',{description:'Create a persistent proposal only after explicit user confirmation of exact transaction details.',inputSchema:{transaction:intentSchema,key:z.string().min(8).max(128)},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:true}},async({transaction,key})=>wrap(()=>service.propose(transaction,key))());
  const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
  await mcp.connect(transport);reply.hijack();reply.raw.on('close',()=>{void transport.close();void mcp.close();});
  await transport.handleRequest(req.raw,reply.raw,req.body);
 });
 return app;
}
