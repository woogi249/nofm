import { hashTypedData, getAddress, stringToHex } from 'viem';
declare global {interface Window {ethereum?: {request(args:{method:string;params?:unknown[]}):Promise<any>}}}
const el=(id:string)=>document.getElementById(id)!;
const button=(id:string)=>el(id) as HTMLButtonElement;
let owner:string;let proposal:any;const id=location.hash.slice(1);
let provider=window.ethereum;
const status=(s:string)=>{el('status').textContent=s;};
async function api(path:string,body?:unknown){const response=await fetch(`/api${path}`,{method:body?'POST':'GET',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined});if(!response.ok)throw new Error('Request rejected. Reconnect or ask your operator to inspect status.');return response.json();}
async function wallet(method:string,params?:unknown[]){if(!provider)throw new Error('Open this address in the Rabby or MetaMask wallet browser, or connect using WalletConnect.');return provider.request({method,params});}
async function refresh(){if(!/^[a-f0-9-]{36}$/.test(id))throw new Error('Open a proposal link from your own nofm Telegram bot.');proposal=await api(`/proposals/${id}`);el('details').textContent=JSON.stringify(proposal,null,2);button('sign').disabled=!['AWAITING_SIGNATURES','READY'].includes(proposal.state);button('execute').disabled=proposal.state!=='READY';}
function on(id:string,fn:()=>Promise<void>){button(id).onclick=()=>{button(id).disabled=true;fn().catch(e=>status(e.message)).finally(()=>{button(id).disabled=false;});};}
async function check(){if(!(el('reviewed') as HTMLInputElement).checked)throw new Error('Review and tick the confirmation first.');const accounts=await wallet('eth_accounts');if(getAddress(accounts[0])!==owner)throw new Error('Wallet changed. Reconnect.');const chain=await wallet('eth_chainId');if(BigInt(chain)!==BigInt(proposal.profile.chainId))throw new Error('Switch your wallet to the displayed chain.');if(hashTypedData(proposal.typedData)!==proposal.hash)throw new Error('Typed data hash mismatch. Stop.');}
on('connect',async()=>{const accounts=await wallet('eth_requestAccounts');owner=getAddress(accounts[0]);const challenge=await api('/challenge',{owner});const signature=await wallet('personal_sign',[stringToHex(challenge.message),owner]);await api('/auth',{nonce:challenge.nonce,signature});button('refresh').disabled=false;button('telegram').disabled=false;status(`Connected: ${owner}`);if(id)await refresh();});
on('refresh',refresh);
on('sign',async()=>{await refresh();await check();const signature=await wallet('eth_signTypedData_v4',[owner,JSON.stringify(proposal.typedData)]);await api(`/proposals/${id}/sign`,{signature});status('Signature accepted.');await refresh();});
on('execute',async()=>{await refresh();await check();const payload=await api(`/proposals/${id}/prepare`,{});const txHash=await wallet('eth_sendTransaction',[{from:owner,to:payload.to,data:payload.data,value:'0x0',chainId:`0x${payload.chainId.toString(16)}`}]);status(`Submitted ${txHash}. Save this hash for recovery.`);await api(`/proposals/${id}/submitted`,{txHash});await refresh();});
on('telegram',async()=>{const link=await api('/telegram-link',{});status(`Send to YOUR bot within 5 minutes: /start ${link.code}`);});
on('walletconnect',async()=>{
 const config=await api('/connection');if(!config.walletConnectProjectId)throw new Error('WalletConnect is not configured by your operator. Use the wallet browser.');
 status('WalletConnect shares connection metadata with its relay. Only continue if you accept this external connection.');
 const {EthereumProvider}=await import('@walletconnect/ethereum-provider');
 const wc=await EthereumProvider.init({projectId:config.walletConnectProjectId,optionalChains:[config.chainId],optionalMethods:['personal_sign','eth_signTypedData_v4','eth_sendTransaction'],showQrModal:false,metadata:{name:'nofm',description:'User-operated Safe approvals',url:location.origin,icons:[]},disableProviderPing:true,telemetryEnabled:false});
 wc.on('display_uri',(uri:string)=>{status(`Paste this one-time connection URI into your wallet's WalletConnect flow: ${uri}`);});
 await wc.connect();provider=wc as typeof provider;status('WalletConnect connected. Click Connect to authenticate.');
});
