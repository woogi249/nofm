# nofm

**AI proposes a transaction. Owners approve it with their own wallets.**

Self-hosted Safe n-of-m approvals for Codex and Telegram. MIT, version 0.1.0 experimental. No public operator service, custody, telemetry, owner keys or automatic gas signer. [한국어](README.ko.md)

**Release status: developer experimental source, not validated for real funds.** See [verification and remaining gates](docs/VERIFICATION.md). No chain deployment, mobile wallet or clean Linux install is claimed verified by this repository's unit tests.

## Install a fixed release

Use Node.js 24. Check out an explicitly selected commit from `woogi249/nofm` and review its files. A stable release is not available; do not assume a `v0.1.0` tag exists. Locally built ZIP candidates include SHA256SUMS. Do not execute a floating latest URL or use unpinned npx installers.

```sh
npm ci --ignore-scripts
npm run check
node dist/src/cli.js setup /absolute/private/config.json
node dist/src/cli.js doctor /absolute/private/config.json
```

Windows accepts a complete absolute Windows configuration path. Keep the config, SQLite DB and credentials outside the checkout and plugin cache under a separate service account. `NOFM_DATA_DIR` must be an absolute directory outside the source. Never paste RPC secrets, bot tokens, wallet seeds or keys into Codex. `setup` prompts only for public configuration: add credential-bearing RPC URLs later in your operator-only editor. The wizard defaults to 2-of-3 when you supply three distinct owners; 1-of-m is supported with a warning.

Two independent HTTPS RPCs, a fixed HTTPS origin and verified Safe 1.4.1 runtime hashes are required. Default recipient and token allowances are empty, limits zero, expert mode off and live proposals disabled. `doctor` checks chain ID, agreed block, owners, threshold, singleton, bytecode, no modules, zero guard, zero fallback handler and EOA-only owners. Standard Safes with nonzero fallback handlers are currently rejected. Do not change their configuration through nofm; use an external Safe administration tool.

For a new Safe, `deployment-plan INPUT_JSON OUTPUT_JSON` uses Protocol Kit to produce an external-wallet deployment transaction. Input fields: `rpcUrl`, `chainId`, `owners`, `threshold`, `saltNonce` (decimal string). It neither signs nor submits. The deployer pays gas and is only an owner if listed explicitly. After deployment, set the resulting Safe address and independently verified code hashes in the private configuration and run `doctor`. **Do not fund an unverified deployment.**

Run `dry-run CONFIG` for a zero-value simulated call, review the signing screen and Telegram pairing, then explicitly set allowances/limits and `liveEnabled` in the operator configuration. This activation is a manual operator decision outside MCP. Real-fund activation still requires the integration checks listed in the verification document.

## Run separately from Codex

Set `NOFM_DATA_DIR`, a random `NOFM_MCP_TOKEN` of at least 32 characters and optionally `NOFM_TELEGRAM_BOT_TOKEN` in the service account's protected environment. Then run `node dist/src/cli.js serve CONFIG`. Port defaults to 8787, bound only to loopback. Terminate TLS at your own reverse proxy; preserve the fixed Host, reject other virtual hosts and keep the backend inaccessible. Forwarded headers are ignored. Use VPN/Tailscale and separate OS accounts where possible. The proxy must rate limit clients too because the backend deliberately does not trust forwarded IPs.

The operator must register/manage any local development listener in their own tooling. Installation/import performs no startup, environment discovery, or network activity.

## Codex plugin

The plugin is under `plugins/nofm`; the repository marketplace is `.agents/plugins/marketplace.json`. Install this marketplace from an explicitly selected release checkout. The plugin skill provides the transaction review workflow; configure the HTTP MCP endpoint for your own server:

```sh
codex mcp add nofm --url https://YOUR-ORIGIN/mcp --bearer-token-env-var NOFM_MCP_TOKEN
```

Replace the origin yourself. The plugin `.mcp.json` deliberately contains no vendor endpoint or credential: each installation connects to its own server through the supported Codex configuration command. See [official Codex MCP documentation](https://learn.chatgpt.com/docs/extend/mcp?surface=cli). Only the restricted MCP token belongs in the Codex environment. No OpenAI API key is required. Never launch the server as an MCP child with the service environment.

MCP exposes only `inspect_safe`, `simulate_transaction`, `propose_transaction`, `list_proposals`, `get_proposal`. A proposal writes state; it cannot sign, change policy, export raw signatures or execute. Telegram links also cannot authorize spending.

## Review and operate

Open your HTTPS origin in the Rabby or MetaMask wallet browser. Explicitly connect and sign the domain-bound authentication message. Generate a five-minute pairing code and send `/start CODE` to **your own** bot. Only a wallet-authenticated owner can obtain that code. Keep it private until consumed. The bot has no transaction approval commands.

Optional WalletConnect requires the operator's `walletConnectProjectId`. Click its explicit connection button and paste the displayed pairing URI into a compatible wallet's WalletConnect flow, then authenticate. Relay metadata is disclosed in the privacy notice; SDK telemetry is disabled. Real mobile compatibility is still unverified. No connection or signing is initiated automatically.

Proposal links use opaque IDs in the fragment; data requires a wallet-authenticated session. Review chain, Safe, nonce, exact calldata/value, decoded token recipient/spender, raw units, warnings and simulation limits. Sign EIP-712 only after checking details in the external wallet. Once n different current owners have signed, a connected external wallet can pay gas to submit. No isolated automatic signer is shipped in this experimental version.

`status CONFIG` lists proposal state. `export CONFIG PROPOSAL_ID` prints an **executable sensitive recovery package** only to the operator terminal; never send it to Codex or public issue trackers. See [recovery](docs/RECOVERY.md), [security](docs/SECURITY_MODEL.md), [privacy](docs/PRIVACY.md) and [risk notice](docs/RISK.md).

## Development

`npm run check` builds and runs synthetic offline tests. `npm audit` checks dependency advisories. `npm run scan:privacy` emits finding classes and locations. `npm run package:release` creates an allowlisted release candidate under `release/`; unpack and scan it with both Gitleaks and TruffleHog (`scripts/scan.ps1`, no credential verification). None of these commands publishes. Source maps are not distributed. Publishing source for review does not satisfy the real-fund release gates. See the [AI-assisted security review](docs/SECURITY_REVIEW.md).
