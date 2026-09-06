# AI-assisted security review

Scope: developer experimental source version 0.1.0. This review includes code tracing, an independent AI reviewer, synthetic regression tests, dependency advisories, source/package secret scans and release file inventory. It is not a professional external security audit, penetration test or proof of asset safety. Real-chain forks, real wallets and user-operated infrastructure were not exercised.

## Verified findings and remediation

| Finding | Severity / confidence | Mechanism and fix | Verification |
|---|---|---|---|
| Existing wallet session survives owner/configuration change | Medium / 9 of 10 | An old authenticated owner could read proposals and request Telegram pairing until session expiry. Challenges, sessions and pairing codes now bind origin, chain and Safe; use and redemption recheck current owners through both RPCs. Old unscoped sessions fail closed. | Removed-owner, pending-challenge and changed-Safe regression tests |
| Stale staging files included in ZIP | High / 10 of 10 | Rebuilding previously archived the whole reused staging directory, including removed files absent from the manifest. ZIP creation now writes only the explicit inventory and SHA256SUMS. Inventory rejects symlinks in fixed files and roots as well as nested entries. | Build in a synthetic workspace with stale root and source files; assert exact ZIP membership |
| Reorg hides re-execution under a new envelope hash | Medium / 9 of 10 | Receipt polling stayed on the orphaned external transaction forever. Failed receipt verification now triggers one bounded discovery pass for the exact Safe transaction hash and verifies the replacement receipt on both RPCs. Caller-supplied submission hashes cannot use fallback discovery to validate a different hash. | Orphaned envelope recovery and invalid submission-hint regression |

Independent review confirmed these issues and rechecked the fixes. No unresolved confirmed high/critical finding remains in this review scope. This statement does not cover undiscovered vulnerabilities or untested chain/wallet combinations.

## Attack surface and trust boundaries

- HTTP: six unauthenticated routes (static assets, connection metadata, challenge, authentication); five wallet-session routes; one bearer-authenticated MCP endpoint. No upload, webhook, server WebSocket, hosted operator service or automatic transaction sender.
- MCP: five tools limited to inspection, simulation and proposal state. Strict schemas reject unknown transaction fields. There is no signing, policy-change, private-key or execution tool. Prompt instructions alone are not the enforcement boundary.
- Wallet: EIP-712 hashes and signatures use official Protocol Kit/viem. Duplicate and outsider signatures cannot increase approval count. Execution preparation repeats current Safe configuration, nonce, hash, signature and full-call simulation checks.
- Persistence: parameterized SQLite statements and transactional nonce/signature uniqueness. Recovery exports contain executable signatures and are operator-only. Expiry cannot revoke signatures on-chain.
- Web: fixed HTTPS origin/Host, POST origin checks, Secure HttpOnly SameSite cookies, CSP, no-store/no-referrer, generic errors, bounded bodies and rate limits. DOM renders proposal data with textContent. RPC endpoints and Telegram bot credentials come from operator configuration, never MCP input.
- Supply chain: lockfile pinned; npm audit reports no advisories in the audited lockfile. Install scripts are present in Reown AppKit, esbuild and optional fsevents; documented/CI installation disables lifecycle scripts. This does not prove dependencies harmless. GitHub Actions are SHA-pinned with read-only contents permission, no PR secrets and no pull_request_target. CODEOWNERS requests maintainer review; actual branch protection is a separate repository setting.
- Data: wallet addresses, proposed calldata, signatures and Telegram chat associations are private operator data. Bot/MCP/RPC credentials must stay outside source and Codex service-child environments. Published fixtures use synthetic addresses and ephemeral keys. No private keys are accepted by the application.

## Residual limitations

Recovery RPC outages without a known submission preserve signature-readiness state; readiness is not proof of current chain status. Execution preparation still fails closed on unavailable/disagreeing RPCs. Historical proposal notifications may continue to owners who participated in those proposals. Same-user/admin access to the host remains trusted. There is no on-chain service policy guard, and expert unknown CALL effects are not fully decoded. See VERIFICATION.md for remaining real-chain, mobile and installation gates.

Local tests: Node 24, 26 tests. Release verification uses Gitleaks and TruffleHog without online credential verification, plus a privacy scan and exact ZIP/manifest comparison. Hosted CI and post-upload evidence should be read from the repository's actual workflow runs; local success must not be represented as hosted success.

???: ?? ???? ?? ???? ?? ??, ZIP? ?? ?? ??, ??? ? ?? ?? ?? ??? ??????. AI ??? ?? ???? ?? ?? ??? ???? ????. ?? ??? ???? ?? ???????? ??? ?? ?? ??? ?????.
