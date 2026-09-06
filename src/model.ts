import { z } from 'zod';
import { getAddress, zeroAddress, type Address, type Hex } from 'viem';

export const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/).transform(v => getAddress(v));
export const uint = z.string().regex(/^(0|[1-9][0-9]*)$/).refine(v => BigInt(v) < 2n ** 256n);
export const hex = z.string().regex(/^0x([0-9a-fA-F]{2})*$/).max(32770).transform(v => v.toLowerCase() as Hex);
export const intentSchema = z.object({ to: address, value: uint, data: hex.default('0x'), operation: z.literal(0).default(0) }).strict();
export type TransactionIntent = z.infer<typeof intentSchema>;
export const configSchema = z.object({
  origin: z.string().url().refine(v => { const u = new URL(v); return u.protocol === 'https:' && u.origin === v; }),
  chainId: z.union([z.literal(8453), z.literal(56), z.literal(4663), z.literal(46630)]),
  rpcUrls: z.array(z.string().url().refine(v => new URL(v).protocol === 'https:')).length(2).refine(v => v[0] !== v[1]),
  safe: address,
  expectedSingleton: address,
  expectedSingletonCodeHash: hex.refine(v => v.length === 66),
  expectedProxyCodeHash: hex.refine(v => v.length === 66),
  owners: z.array(address).min(1).max(20).refine(v => new Set(v).size === v.length),
  threshold: z.number().int().min(1),
  policy: z.object({ expert: z.boolean().default(false), recipients: z.array(address), contracts: z.array(address), tokens: z.array(address), maxNativeValue: uint, dailyNativeValue: uint, maxTokenAmount: uint }),
  ttlSeconds: z.number().int().min(60).max(86400).default(3600),
  confirmations: z.number().int().min(2).max(100).default(12),
  liveEnabled: z.boolean().default(false),
  language: z.enum(['ko','en']).default('ko'),
  walletConnectProjectId: z.string().regex(/^[a-f0-9]{32}$/).optional()
}).strict().refine(c => c.threshold <= c.owners.length && !c.owners.includes(zeroAddress));
export type Config = z.infer<typeof configSchema>;
export type SafeProfile = { chainId: number; safe: Address; nonce: string; owners: Address[]; threshold: number; fingerprint: Hex; blockNumber: string; blockHash: Hex };
export type PolicyResult = { allowed: boolean; kind: string; warnings: string[]; decoded: unknown };
export type State = 'DRAFT'|'SIMULATED'|'AWAITING_SIGNATURES'|'READY'|'SUBMITTED'|'CONFIRMED'|'EXPIRED'|'ABORTED'|'SIMULATION_FAILED'|'UNKNOWN'|'EXECUTION_FAILED';
export type SafeData = TransactionIntent & { nonce: string; safeTxGas: string; baseGas: string; gasPrice: string; gasToken: Address; refundReceiver: Address };
export type ExecutionRecord = { txHash: Hex; blockHash?: Hex; blockNumber?: string };
export type Proposal = { id: string; key: string; intent: TransactionIntent; profile: SafeProfile; data: SafeData; hash: Hex; policy: PolicyResult; createdAt: number; expiresAt: number; state: State; execution?: ExecutionRecord; simulation: { blockNumber: string; result: string } };
export const stringify = (v: unknown) => JSON.stringify(v, (_, x) => typeof x === 'bigint' ? x.toString() : x);
export function invariant(ok: unknown, code: string): asserts ok { if (!ok) throw new Error(code); }
