# Security model / 보안 모델

## Authority

An AI can inspect, simulate and create proposals using the MCP token. It cannot obtain owner keys, change policy, collect raw signatures through MCP, change Safe management settings or submit transactions. Telegram is notification transport only. An EOA signs the exact Safe EIP-712 digest. Protocol Kit produces typed data, Safe hashes and execution calldata; viem recovers signer addresses. Unique `(proposal, owner)` rows prevent duplicate approvals. Safe itself enforces n-of-m on chain.

AI는 MCP 토큰으로 제안·조회만 합니다. 최종 권한은 온체인 소유자의 서명에 있습니다. 지갑 인증 메시지는 서비스 로그인용이며 거래 서명과 구분됩니다. Telegram 연결 코드는 지갑 인증 후 생성되며 한 번만 사용됩니다.

## Transaction flow

Input validation → policy → two-RPC Safe inspection → CALL simulation → Protocol Kit hash → atomic SQLite nonce reservation → wallet-authenticated signatures → current owners/configuration/nonce → full execTransaction simulation on both RPCs → external wallet submission → exact Safe event/receipt/nonce reconciliation.

Amounts remain integer strings/BigInt. Protocol Kit's nonce API uses a JavaScript number, so nonces above MAX_SAFE_INTEGER are rejected before conversion. Hashes bind chain, Safe, nonce, target, calldata, operation and all refund fields. Refund fields are fixed to zero. Mutating a proposal is unsupported. SQLite transactions reserve native value against a rolling 24-hour service budget. Token limits are per call in raw units; no token-decimal or token-price claim is made. Unknown expert calls can transfer assets internally and their token effects are not enforceable by this service.

서명 중 구성이나 nonce가 바뀌면 중단합니다. 동일 nonce 예약은 만료 뒤에도 해제하지 않습니다. 이미 생성한 서명을 재사용할 수 있기 때문입니다. 서비스의 한도는 온체인 guard가 아니므로 Safe 전체의 강제 한도라고 볼 수 없습니다. 만료·중단된 제안도 24시간 native 한도 예약에 포함합니다.

Only Safe 1.4.1 EOA owners, no modules, zero guard and zero fallback handler are currently accepted. Runtime code hashes are operator-pinned after independent verification, never learned and trusted from a single RPC automatically. Base 8453, BSC 56, Robinhood 4663 and 46630 are selectable, but selection is not deployment certification. Fresh agreed blocks are required; a height gap over 20 or timestamp age over 180 seconds fails closed. RPC agreement is not proof against two colluding RPCs.

Safe management selectors, calls directly to the registered Safe, delegatecall and MultiSend are blocked. Unknown contracts require operator expert mode; calldata selector guessing is never treated as verified semantics. Even recognized ERC20 selectors on a configured token do not prove honest token implementation. Economic outcomes, indirect administration through arbitrary contracts and internal effects cannot be completely inferred.

## Web and host

The service uses a fixed HTTPS origin, Host checks, exact Origin checks on browser writes, Secure/HttpOnly/SameSite cookies, one-time domain/chain/Safe-bound wallet challenges, a 15-minute session, body/rate limits, CSP, no-store and no-referrer. It ignores proxy forwarding headers and binds only loopback. The TLS proxy must preserve Host and reject direct external backend access. Do not embed links from Host or X-Forwarded-Host.

서비스·Codex 계정과 파일 권한을 분리하세요. 동일 OS 사용자나 관리자 권한의 AI로부터 파일을 절대 보호할 수 있다고 주장하지 않습니다. DB의 서명은 민감하며 암호화 보관 매체와 접근 제한이 필요합니다. 정상 로그는 자격증명 포함 RPC 오류를 출력하지 않습니다. 장애 진단 시에도 비밀정보를 공개하지 마세요.

No automatic signer is included. Adding one requires separate OS/host isolation, independent gas budgets, nonce/retry limits and completed-signature checks. Never grant it an owner/module role by default.

## Limits

Tests and AI review are not a professional security audit. Phishing, compromised frontends, wallet compromise, software defects, chain reorganization, colluding RPCs and malicious contracts remain risks. There are no vendor recovery keys or hidden administrators.

AI 코드 검사는 누락할 수 있으며 전문 보안 감사를 대체하지 않습니다. 감사 완료·해킹 불가·원금 안전을 보장하지 않습니다.
