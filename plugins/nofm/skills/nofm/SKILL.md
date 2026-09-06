---
name: nofm
description: Inspect and propose explicitly user-confirmed single-CALL transactions for a user-operated Safe n-of-m approval server through its restricted MCP.
---

# nofm

Use the user's separately configured nofm HTTP MCP. Never read another project's settings or launch the service with inherited operator credentials. No OpenAI API key is required.

1. Inspect the configured chain, Safe, owners and threshold.
2. Obtain the user's exact intent: chain, Safe, target, native value in integer base units and calldata. Decode known token transfer/approval recipient or spender and amount. Do not infer financial intent or suggest yields.
3. Simulate using `simulate_transaction`. Explain warnings and unknown effects. A completed simulation is not an economic safety guarantee.
4. Present the exact transaction and obtain user confirmation before `propose_transaction`. This tool changes persistent state. Use an idempotency key for retries of the same request only.
5. Return the proposal ID and status. Owners review the link from their own bot and sign in their wallets. Telegram clicks cannot approve spending.
6. Query `get_proposal` or `list_proposals` for progress. Expiry stops service collection/submission, not on-chain validity of existing signatures.

Never ask for private keys, seeds, wallet passwords, bot tokens, RPC secrets or signature exports. Never change policy, enable expert mode, modify Safe owners/threshold/modules/guards, submit raw execution or bypass simulation/RPC disagreement. The MCP intentionally exposes no such tools. For setup, recovery and Safe administration refer the operator to the fixed-release repository docs and external Safe tools.
