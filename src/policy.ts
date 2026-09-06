import { decodeFunctionData, erc20Abi, maxUint256, toFunctionSelector } from 'viem';
import { type Config, type TransactionIntent, type PolicyResult } from './model.js';

const forbidden = ['multiSend(bytes)','addOwnerWithThreshold(address,uint256)','removeOwner(address,address,uint256)','swapOwner(address,address,address)','changeThreshold(uint256)','enableModule(address)','disableModule(address,address)','setGuard(address)','setModuleGuard(address)','setFallbackHandler(address)','setup(address[],uint256,address,bytes,address,address,uint256,address)'].map(toFunctionSelector);
export function evaluatePolicy(c: Config, t: TransactionIntent): PolicyResult {
  const warnings: string[] = [];
  const deny = (reason: string): PolicyResult => ({allowed:false, kind:'blocked', warnings:[reason], decoded:null});
  if (t.operation !== 0 || t.to === c.safe || forbidden.includes(t.data.slice(0,10) as `0x${string}`)) return deny('SAFE_ADMIN_DELEGATECALL_OR_BATCH_BLOCKED');
  if (BigInt(t.value) > BigInt(c.policy.maxNativeValue)) return deny('NATIVE_LIMIT');
  if (c.threshold === 1) warnings.push('1-of-m does not require multiple approvals.');
  if (t.data === '0x') {
    if (!c.policy.recipients.includes(t.to) && !c.policy.expert) return deny('RECIPIENT_NOT_ALLOWED');
    if (!c.policy.recipients.includes(t.to)) warnings.push('Unregistered recipient; contract receive/fallback effects are unknown.');
    return {allowed:true,kind:'native',warnings,decoded:{recipient:t.to,amount:t.value}};
  }
  if (c.policy.tokens.includes(t.to)) {
    try {
      const decoded = decodeFunctionData({abi:erc20Abi,data:t.data});
      if (decoded.functionName !== 'transfer' && decoded.functionName !== 'approve') return deny('TOKEN_FUNCTION_NOT_SUPPORTED');
      const [recipient, amount] = decoded.args;
      if (amount === maxUint256 || amount > BigInt(c.policy.maxTokenAmount)) return deny('TOKEN_AMOUNT_LIMIT');
      if (!c.policy.recipients.includes(recipient) && !c.policy.contracts.includes(recipient)) return deny('TOKEN_TARGET_NOT_ALLOWED');
      return {allowed:true,kind:decoded.functionName,warnings,decoded:{token:t.to,recipient,amount:amount.toString(),unit:'raw token units'}};
    } catch { return deny('INVALID_TOKEN_CALL'); }
  }
  // A selector alone never establishes the semantics of an arbitrary contract.
  if (!c.policy.expert) return deny('UNKNOWN_CALL_REQUIRES_OPERATOR_EXPERT_MODE');
  warnings.push('Expert mode: unknown CALL; internal effects and economic outcome are not established.');
  return {allowed:true,kind:'unknown-call',warnings,decoded:null};
}
