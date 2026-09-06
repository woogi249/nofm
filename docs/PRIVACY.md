# Privacy / 개인정보

No analytics, anonymous telemetry, vendor service or automatic environment import is used. All deployment-specific settings remain with the operator outside the source/cache.

| Recipient | Data |
|---|---|
| Operator server / SQLite | Safe configuration, proposals, owner signatures, temporary authentication challenges/sessions, Telegram owner-to-chat mapping, message IDs, execution receipts |
| RPC operators | Chain requests, Safe/owner/target addresses, calldata, transaction hashes, operator IP and RPC credentials |
| Telegram | Bot credential, paired chat identifier, transaction summary, opaque signing link, status updates |
| Wallet | Domain-bound authentication text, exact EIP-712 transaction and external gas transaction |
| Codex | User-confirmed intent, Safe/proposal summaries and restricted MCP credential; no raw owner signatures from MCP |
| WalletConnect/Reown (if enabled) | Connection metadata and relay traffic, project ID and network metadata; wallet receives requested signatures |

운영 DB에는 주소·서명·Telegram 연결 정보가 저장됩니다. 운영자가 보관 기간과 삭제·백업 정책을 정하고 알림 대상을 해제해야 합니다. 서버를 정지한 뒤 operator DB의 해당 telegram 행을 제거하면 향후 알림이 중단됩니다. Telegram 쪽 기존 메시지는 별도로 삭제해야 하며 외부 RPC·블록체인 기록은 서비스 삭제로 사라지지 않습니다.

Opaque proposal URLs alone do not reveal transaction details without wallet authentication. Telegram itself receives a summary, so use your own bot/private chat and choose recipients carefully. Challenge/session expiry triggers cleanup on subsequent challenge creation. Proposal/signature history is retained for recovery and must be protected with operator file permissions.

지갑 주소와 거래 내용은 체인에서 공개될 수 있습니다. Telegram·RPC·지갑 연결 서비스·Codex 각각의 데이터 처리 정책도 적용됩니다. 서비스 운영과 Codex를 같은 계정으로 실행하면 AI의 로컬 파일 접근을 완전히 막을 수 없습니다.
