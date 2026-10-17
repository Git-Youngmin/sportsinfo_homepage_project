# 데이터 출처 조사 (2026-10-17)

법률 자문이 아니라 공개 문서를 읽은 결과다. 사이트를 수익화하기 전에 전문가 확인이 필요하다.

## 결론
- MLB 공식 데이터(Stats API, Baseball Savant/Statcast)는 MLB Advanced Media(MLBAM) 소유이며, 고지문상 **개인·비상업·대량 아님**만 허용된다. 광고 수익을 붙이는 공개 사이트에 쓰기에는 위험하다.
- 구종(Statcast) 데이터를 합법적으로 상업 이용할 수 있는 공개 경로는 이번 조사에서 찾지 못했다.

## 출처별 정리
| 출처 | 상업 이용 | 구종/Statcast | 근거 |
|---|---|---|---|
| MLB Stats API, Savant (MLBAM) | 사전 서면 허가 없으면 금지 | 있음 | gdx.mlb.com/components/copyright.txt: "Only individual, non-commercial, non-bulk use of the Materials is permitted" |
| MLB.com 이용약관 | 복제·2차 저작물 금지, 자동 스크립트 수집 금지 | - | mlb.com/official-information/terms-of-use 1조(xi)항 (문서 일부는 읽지 못함) |
| Retrosheet | 허용, 출처 문구 표시 필수 | 없음 (경기 기록 중심) | retrosheet.org/notice.txt |
| Lahman (SABR) | 페이지에 라이선스 명시 없음. 문의 필요 | 없음, 1871~2025 시즌 | sabr.org/lahman-database |
| MySportsFeeds | 상업용 MLB 월 $35부터 (CORE, 비실시간) | 확인 안 됨 | mysportsfeeds.com/feed-pricing |
| SportsDataIO | 무료 플랜은 상업 재배포 불가 | 확인 안 됨 | 검색 결과(비공식 비교글 포함) |
| Sportradar | 공식 라이선스, 가격은 계약별 | 확인 안 됨 | 검색 결과 |

## 확인하지 못한 것
- Baseball Savant 자체의 이용약관 (MLB.com 약관이 적용되는지)
- FanGraphs, Baseball Reference의 이용약관
- MLB Stats API가 현재 인증 없이 호출되는지
- 상업 허가를 요청할 경우의 절차와 비용
- MySportsFeeds 등 유료 API가 구종 데이터를 제공하는지

## 선택지
1. 수익화 전까지는 수익 없이 운영하고, 그 사이 허가를 문의한다.
2. 유료 API(MySportsFeeds 등)로 기본 스탯만 제공하고 구종은 제외한다.
3. 상업 이용이 가능한 데이터(Retrosheet 등)로 먼저 시작한다. 현재 시즌의 구종 순위는 불가.
4. MLBAM에 서면 허가를 요청한다.
