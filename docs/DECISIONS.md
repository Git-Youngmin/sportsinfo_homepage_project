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
| 운영 방식 | 무료·비수익으로 시작 | MLB 데이터는 개인·비상업 이용만 허용된다. 수익화(광고 등) 전에 허가를 받거나 라이선스 API로 바꾼다. 변호사 확인 권장. |
| 데이터 출처 | MLB Stats API, Baseball Savant | 구종 순위를 만들 수 있는 공개 경로가 이 둘뿐이다. 하루 1회 수집, 상위 일부만 가공해 저장, 출처 표기, 중지 요청 시 즉시 중단. |
| 파워랭킹 | StatsLab 자체 산출 | 승률과 피타고리안 승률의 평균. MLB 공식 파워랭킹이 아니다. |

## 근거 자료
- 카페24 FTP 해외 접속 기본 제한: https://help.cafe24.com/faq/best-questions/ftp_connection_or_upload_failed/
- 카페24 상품별 SFTP 지원: https://help.cafe24.com/faq/web-hosting/introduce/setup-management/ftp_sftp_connection_filezilla/
