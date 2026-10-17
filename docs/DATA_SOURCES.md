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

## 추가 조사 (무료 운영 가정, 2026-10-17)

### 직접 호출 테스트 (키 없이)
| 대상 | 결과 |
|---|---|
| `statsapi.mlb.com/api/v1/teams` | 응답 성공. 응답 본문에 "Use of any content on this page acknowledges agreement to the terms posted here http://gdx.mlb.com/components/copyright.txt" 가 포함되어 있다. |
| `statsapi.mlb.com/api/v1/people/{id}/stats?stats=pitchArsenal` | 구종별 사용 비율, 평균 구속 등 응답 성공 |
| `baseballsavant.mlb.com/leaderboard/pitch-arsenal-stats?...&csv=true` | CSV 응답 성공 (run_value_per_100, whiff_percent, pitch_usage 등 열 확인) |

### Savant의 약관
- 푸터가 MLB.com Terms of Use, Legal Notices로 연결되고 "© MLB Advanced Media, LP" 를 표시한다. 즉 Stats API와 같은 MLBAM 소유 데이터이며 별도의 완화된 약관은 확인하지 못했다.
- `robots.txt`는 `Disallow:` 가 비어 있어 제한 경로가 없다. 다만 robots.txt는 약관과 별개다.
- MLB.com 약관 1조(xi)항은 자동 스크립트로 정보를 수집하는 것을 금지한다 (약관 후반 18,000자는 읽지 못함).

### 이력 (2차 자료)
- SI 2016 기사에 따르면 Baseball Savant는 Daren Willman이 MLB 서버의 Statcast 수치를 수집해 공개하던 팬 사이트였고, MLB가 중지 요청서(cease and desist)를 보냈지만 폐쇄 대신 그를 채용했다. 소송 사례는 아니며 일반화할 수 없다.
- 이 조사에서 Savant/Statcast 데이터에 대한 소송이나 판례는 찾지 못했다.
- 일반적인 스크래핑 판례(Craigslist v. 3Taps)는 중지 요청서와 차단을 받은 뒤 계속 접근하면 위험할 수 있음을 보여 준다. 야구와 무관한 사례다.

### API 후보
| 후보 | 무료 | 구종/Statcast | 비고 |
|---|---|---|---|
| MLB Stats API | 키 없이 호출 가능 | pitchArsenal 확인 | 약관은 MLBAM 고지문 |
| Savant CSV | 키 없이 호출 가능 | 있음 | 약관은 MLB.com |
| pybaseball | 코드는 MIT | Savant 경유 | 데이터 권리는 Savant 쪽 |
| BallDontLie | MLB는 팀·선수·경기만, 분당 5회 | 구종 통계 엔드포인트 있음(유료 추정) | 가격은 비교글 기준 |
| Highlightly | 일 100회 | 확인 안 됨 | 비교글이 자사 홍보글이라 신뢰도 낮음 |
| API-Baseball | 일 100회 | 확인 안 됨 | |
| stat-api.com | 샘플 프리뷰 | Statcast 지표 있음(구종 불명) | 유료 월 $49부터 |

### 무료 운영 시 완화책 (제안, 아직 확정 아님)
1. 광고·후원·유료 기능을 붙이지 않는다.
2. 하루 1회 소량 수집해 저장한 뒤 정적 파일로 제공한다. 방문자 요청마다 MLB 서버를 호출하지 않는다.
3. 원본 덤프를 그대로 재배포하지 않고 가공한 순위와 한국어 해설을 제공한다.
4. 출처(MLB Advanced Media, Baseball Savant)를 표기하고 비제휴를 밝힌다.
5. 중지 요청을 받으면 즉시 중단한다.
6. 수익화 전에 MLB에 허가를 문의하거나 라이선스 API로 교체한다. 이를 위해 데이터 수집 코드는 한 곳(`scripts/`)에 두어 출처를 바꾸기 쉽게 한다.
