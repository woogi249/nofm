# Reporting security issues / 보안 제보

Do not disclose exploit details, wallet signatures, keys, bot tokens or RPC credentials in public issues. Once GitHub private vulnerability reporting is enabled, use the repository's Security → Report a vulnerability form. That setting must be checked before publication; no monitored private endpoint is currently promised. Until a private channel is available, withhold sensitive details.

공개 이슈에 비밀정보나 실제 서명을 올리지 마세요. 공개 전 GitHub 비공개 취약점 제보 설정을 확인해야 합니다. 비공개 경로가 준비되지 않았다면 민감한 상세 내용의 공개를 보류하세요.

If a credential was already exposed, deleting a file is not rotation. Coordinate revocation/replacement through the credential owner; never rotate automatically without authorization. [GitHub's sensitive-data guidance](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository) explains history and copy limitations.
