# Recovery / 복구

Your Safe remains controlled by its on-chain owners without nofm, Telegram or its author. Record chain ID, Safe address and owner/threshold configuration privately. Keep a protected SQLite backup using an SQLite-aware backup tool; copying a live DB without its WAL is not a consistent backup.

1. Stop accepting new service requests during an incident. Do not repeatedly click submission after a wallet response is lost.
2. Check both independent RPCs and the external wallet transaction history. Reconciliation checks exact Safe success/failure events against the proposal digest, receipt block hash, nonce and configured confirmations. A successful outer receipt alone is insufficient.
3. The worker discovers externally executed matching Safe events from the proposal creation block in bounded chunks, up to 100,000 blocks. Beyond that window it preserves the reservation and requires operator recovery. Pending submission hints are not persisted until a matching mined Safe event is verified; automatic event discovery handles the gap. `UNKNOWN` is uncertainty, never a success indication.
4. Use `export CONFIG PROPOSAL_ID` in the isolated operator shell to obtain an offline recovery package. It contains executable signatures: do not put it in Codex, Telegram, logs, issues or public storage. Verify every field and owner signature independently in an external Safe-compatible tool. nofm cannot export keys it never possessed.
5. To cancel existing signatures, create a different Safe transaction consuming that nonce through an external Safe administration tool. Service expiry does not revoke an on-chain signature. Never unlock an expired nonce in the database.
6. For Safe owners/threshold/modules/guards/handler changes use external administration tools. Stop nofm and independently re-verify its configuration afterward. Existing signed proposals are immutable and should not be silently reused.

봇이나 서버가 꺼져도 Safe 소유권은 그대로입니다. 지갑 제출 결과를 못 받았다고 맹목적으로 재전송하지 마세요. 체인·Safe·nonce·정확한 거래 해시를 확인해야 합니다. `CONFIRMED`는 지정된 확인수에 따른 관측이며 깊은 재조직까지 불가능하다는 뜻이 아닙니다.

만료된 링크는 서비스 접수만 막습니다. 이미 만든 서명을 취소하려면 외부 Safe 도구에서 해당 nonce를 소비해야 합니다. 복구용 내보내기 파일은 실제 실행 가능한 서명을 담으므로 공개하지 마세요. 제작자는 복구 키나 자금 회수 권한을 보유하지 않습니다.
