# 결정 기록

## 2026-10-17

| 항목 | 결정 | 이유 |
|---|---|---|
| 구축 방식 | 순수 HTML + JS + JSON | 빌드가 없어 AI로 관리하기 쉽고, 대화로 수정하기 좋다. |
| 호스팅 | Cloudflare Pages | GitHub 푸시 시 자동 배포, 전 세계 CDN, 무료 플랜(한도는 가입 전 확인 필요) |
| 카페24 제외 | 자동 배포가 불확실 | GitHub Actions는 해외 IP인데 카페24는 기본값이 국내 접속만 허용이다. 무제한 광호스팅은 FTP만 제공한다. 직접 테스트하지는 못했다. |
| 데이터 갱신 | 하루 1~수 회 | 구종 순위, 파워랭킹, 시즌 스탯은 실시간이 필요 없다고 판단했다. |
| 확장 순서 | MLB, 이후 NBA | 윤호 님 의견. NBA 시장이 크다. |
| 이름 | StatsLab | `.com`, `.app`, `.org`는 이미 등록되어 있고 `.io`, `.net`, `.co`는 등록 기록이 없었다(구매 전 재확인 필요). |

## 근거 자료
- 카페24 FTP 해외 접속 기본 제한: https://help.cafe24.com/faq/best-questions/ftp_connection_or_upload_failed/
- 카페24 상품별 SFTP 지원: https://help.cafe24.com/faq/web-hosting/introduce/setup-management/ftp_sftp_connection_filezilla/
