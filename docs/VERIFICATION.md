# Verification and release gates

Status: **developer experimental source; real-fund use blocked pending integration checks below.** Source publication was requested by the maintainer after AI-assisted security review. This is not a stable or professionally audited release.

The source was implemented independently in an empty public folder. No private project source, configuration, database, logs, signatures, skills or Git history were copied. Synthetic tests generate ephemeral random EOA keys in memory and use constructed addresses, never user wallets. No real transactions or Telegram messages have been sent.

| Check | Evidence / status |
|---|---|
| TypeScript and browser build | Passed on Windows with Node 24.20.0 |
| Signature, policy, storage, HTTP, MCP tests | 26 total tests pass, including independent chain tests and Node 24 runtime assertion |
| Receipts, reorgs, RPC and recovery tests | Independent reviewer authored test/chain.test.ts; synthetic clients |
| Independent review | Found and fixed BigInt serialization, submission hash poisoning, missing external execution discovery, token summary omission, stale RPC acceptance and async state overwrite |
| Gitleaks / TruffleHog source and ZIP | Candidate scan passed: Gitleaks 8.30.1 / TruffleHog 3.97.4, checksum-verified binaries, no online credential verification; repeat on final bytes |
| Dependency advisories | npm audit found 0 unresolved advisories after Fastify update and pinned Axios override |
| Clean Windows / Linux install | ZIP extracted outside the workspace, npm ci and build/tests passed on Windows; Linux hosted matrix NOT RUN |
| Base, BSC, Robinhood forks | NOT RUN; chain-specific trusted Safe deployment/runtime hash evidence required |
| iOS / Android / PC wallets | NOT RUN with real external wallets; injected-provider and WalletConnect end-to-end checks required |
| Setup dry-run → Telegram → signatures → external execution | NOT RUN on independently configured user infrastructure |
| Git author and public email | Public GitHub handle and GitHub noreply identity only; confirmation required before first commit |
| First push | Requested by maintainer; final source and artifact scans required before push |
| Post-upload clone / release comparison | Not applicable until authorized publication; still required |
| Security reporting / legal review | Operator must verify private reporting configuration and obtain legal review as appropriate |

Gitleaks and TruffleHog returned exit 0 on the allowlisted candidate. Privacy scanner returned 0 unresolved findings after reviewing vendor JavaScript `.internal` property accesses as false positives. Upstream license contact details remain in third-party notices intentionally; they are not user contact data. Scanner outputs with raw findings stay outside this repository. Commit metadata, full-history and post-push scans are separate publication checks.

Initial target networks are Base (8453), BSC (56), Robinhood mainnet (4663) and testnet (46630). Robinhood network numbers were checked against [official network documentation](https://docs.robinhood.com/chain/add-network-to-wallet/); that is not verification of Safe deployments. Deployment support depends on Protocol Kit's verified deployment metadata plus operator-pinned runtime code. Missing or mismatched deployments fail closed. No production compatibility matrix is marked green.

Implemented scope includes external-wallet deployment payload generation, existing Safe validation, threshold-based signing, native/ERC20 transfers and bounded approval, expert unknown single CALL, restricted MCP, owner-authenticated Telegram pairing, SQLite persistence, HTTP security headers and external execution monitoring.

Remaining product limitations: setup is an operator CLI plus manual checks, not a fully guided end-to-end activation wizard; no automatic isolated gas signer is shipped; unknown CALLs have no promised asset delta analysis; only Safe 1.4.1 with zero handler/guard/modules is accepted; list API returns the newest 500 proposals (worker processes all); recovery log scans are limited to 100,000 blocks; WalletConnect uses an operator project ID and displays a connection URI rather than a QR picker. These limits must be addressed or explicitly accepted and documented before a release is presented as fulfilling the full plan.

Do not interpret test success as a security audit. AI review can miss defects. No claim of complete privacy detection, guaranteed asset safety or universal legal immunity is made.
