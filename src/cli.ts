import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, isAbsolute, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import Safe from '@safe-global/protocol-kit';
import { zeroAddress } from 'viem';
import { configSchema, address, invariant, stringify } from './model.js';
import { Store } from './store.js';
import { RpcChain } from './chain.js';
import { Service } from './service.js';
import { createServer } from './server.js';
import { Telegram } from './telegram.js';

export async function main(args=process.argv.slice(2)) {
 invariant(Number(process.versions.node.split('.')[0])===24,'NODE_24_REQUIRED');
 const [command,configPath,extra]=args;
 if(command==='setup') {
  invariant(configPath && isAbsolute(configPath),'ABSOLUTE_CONFIG_PATH_REQUIRED');
  const rl=createInterface({input:stdin,output:stdout});
  try {
   const chainId=Number(await rl.question('Chain ID: Base 8453 / BSC 56 / Robinhood 4663 or testnet 46630: '));
   const origin=await rl.question('Your fixed HTTPS origin (no trailing slash): ');
   const rpcUrls=[await rl.question('Primary HTTPS RPC URL (no secret in this prompt): '),await rl.question('Independent secondary HTTPS RPC URL: ')];
   const safe=await rl.question('Existing Safe address (new Safe: run deployment-plan first): ');
   const owners=(await rl.question('EOA owners, comma separated (default arrangement: 3 owners): ')).split(',').map(v=>v.trim());
   const threshold=Number(await rl.question('Threshold (default 2): ')||'2');
   const expectedSingleton=await rl.question('Independently verified Safe 1.4.1 singleton address: ');
   const expectedSingletonCodeHash=await rl.question('Verified singleton runtime keccak256: ');
   const expectedProxyCodeHash=await rl.question('Verified proxy runtime keccak256: ');
   const c=configSchema.parse({chainId,origin,rpcUrls,safe,owners,threshold,expectedSingleton,expectedSingletonCodeHash,expectedProxyCodeHash,policy:{expert:false,recipients:[],contracts:[],tokens:[],maxNativeValue:'0',dailyNativeValue:'0',maxTokenAmount:'0'},liveEnabled:false});
   await mkdir(dirname(configPath),{recursive:true,mode:0o700});await writeFile(configPath,stringify(c)+'\n',{flag:'wx',mode:0o600});
   console.log('Configuration created with live proposals disabled. Complete doctor, dry-run and independent deployment checks before operator activation. Enter credentials outside AI and shell history.');
  } finally {rl.close();}return;
 }
 if(command==='deployment-plan') {
  invariant(configPath && extra,'USAGE: deployment-plan INPUT_JSON OUTPUT_JSON');
  const input=JSON.parse(await readFile(configPath,'utf8'));
  const owners=(input.owners as unknown[]).map(v=>address.parse(v));invariant(new Set(owners).size===owners.length&&owners.length>0,'OWNERS');
  invariant(Number.isInteger(input.threshold)&&input.threshold>0&&input.threshold<=owners.length,'THRESHOLD');
  const kit=await Safe.init({provider:input.rpcUrl,predictedSafe:{safeAccountConfig:{owners,threshold:input.threshold,to:zeroAddress,data:'0x',fallbackHandler:zeroAddress,paymentToken:zeroAddress,payment:0,paymentReceiver:zeroAddress},safeDeploymentConfig:{safeVersion:'1.4.1',saltNonce:input.saltNonce}}});
  invariant(String(await kit.getChainId())===String(input.chainId),'CHAIN_MISMATCH');
  await writeFile(extra,stringify({chainId:input.chainId,predictedSafe:await kit.getAddress(),owners,threshold:input.threshold,transaction:await kit.createSafeDeploymentTransaction(),warning:'External wallet pays deployment gas only. Deployer is not added as owner. Verify on-chain code, owners, threshold, modules, guard and handler using doctor before funding.'})+'\n',{flag:'wx',mode:0o600});return;
 }
 invariant(configPath&&isAbsolute(configPath),'ABSOLUTE_CONFIG_PATH_REQUIRED');
 const c=configSchema.parse(JSON.parse((await readFile(configPath,'utf8')).replace(/^\uFEFF/,'')));const chain=new RpcChain(c);
 if(command==='validate-config'){console.log('Configuration valid; chain deployments and live operation not verified.');return;}
 if(command==='doctor'){console.log(stringify(await chain.inspect()));return;}
 const dataDir=process.env.NOFM_DATA_DIR;invariant(dataDir&&isAbsolute(dataDir),'ABSOLUTE_NOFM_DATA_DIR_REQUIRED');
 const root=fileURLToPath(new URL('../../',import.meta.url));const rel=relative(root,resolve(dataDir));invariant(rel.startsWith('..')||isAbsolute(rel),'DATA_MUST_BE_OUTSIDE_SOURCE_AND_CACHE');
 await mkdir(dataDir,{recursive:true,mode:0o700});const store=new Store(resolve(dataDir,'nofm.db'));const service=new Service(c,store,chain);
 if(command==='status'){console.log(stringify(store.list().map(p=>service.get(p.id))));store.close();return;}
 if(command==='export'){invariant(extra,'PROPOSAL_ID_REQUIRED');const p=store.get(extra);console.log(stringify({...p,signatures:store.signatures(extra),warning:'Sensitive executable signatures. Offline recovery only. Expiry does not revoke signatures.'}));store.close();return;}
 if(command==='dry-run'){const profile=await chain.inspect();const intent={to:c.owners[0],value:'0',data:'0x' as const,operation:0 as const};console.log(stringify({profile,simulation:await chain.simulate(intent,profile),transaction:await chain.build(intent,profile),liveEnabled:c.liveEnabled}));store.close();return;}
 if(command!=='serve'){store.close();throw new Error('Commands: setup, deployment-plan, validate-config, doctor, dry-run, status, export, serve');}
 invariant(process.env.NOFM_MCP_TOKEN,'MCP_TOKEN_REQUIRED');await chain.inspect();const app=createServer(service,process.env.NOFM_MCP_TOKEN);
 const telegram=process.env.NOFM_TELEGRAM_BOT_TOKEN?new Telegram(service,process.env.NOFM_TELEGRAM_BOT_TOKEN):undefined;
 // One loop prevents overlapping workers; no automatic transaction submission exists.
 let stopped=false;let timer:ReturnType<typeof setTimeout>;
 const tick=async()=>{try{await service.poll();if(telegram)await telegram.tick();}catch{console.error('Background reconciliation/notification failed; retry scheduled.');}finally{if(!stopped)timer=setTimeout(tick,15000);}};
 const port=Number(process.env.NOFM_PORT??'8787');invariant(Number.isInteger(port)&&port>0&&port<65536,'INVALID_PORT');
 await app.listen({host:'127.0.0.1',port});void tick();
 const stop=async()=>{stopped=true;clearTimeout(timer);await app.close();store.close();};process.once('SIGINT',()=>void stop());process.once('SIGTERM',()=>void stop());
 console.log('nofm listening behind your HTTPS proxy; no owner keys loaded.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(()=>{console.error('Operation failed. Check command, configuration and independent RPC availability. Credential-bearing details are suppressed.');process.exitCode=1;});
