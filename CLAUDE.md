# StatsLab

한국어 MLB 스탯 사이트. 순위, 팀, 타자, 투수, 구종 기록을 사용자가 원하는 기준으로 골라 보게 한다. 이후 NBA로 확장 예정.
개발자는 비개발자이며 대화로 페이지를 만들고 고친다. 설명은 쉬운 한국어로, 한 번에 한 단계씩 진행하고 끝에 다음 단계를 한 줄로 제안한다.

## 확정된 결정
- 구축 방식: 순수 HTML + CSS + JS(ES 모듈) + JSON. 빌드 단계 없음 (`docs/DECISIONS.md` 참고)
- 호스팅: Cloudflare Pages. 배포 폴더는 `public/`, 빌드 명령 없음. 테스트 주소 `https://sportsinfo-homepage-project.pages.dev`
- 데이터 갱신: **GitHub Actions가 매일 UTC 09:07(미국 서부 새벽 2:07, 동부 새벽 5:07, 한국 18:07)에 자동 실행**한다. 미국 경기가 모두 끝난 뒤의 시각이다 (`.github/workflows/update-data.yml`). 수집 성공 시에만 `public/data`를 커밋·푸시하고, Cloudflare Pages가 자동 배포한다. 실패하면 기존 데이터를 그대로 두고 Actions가 실패로 표시한다. 수동 실행은 저장소 Actions 탭의 "데이터 갱신" > Run workflow. 실시간 기능은 초기 범위 밖
- 이름: StatsLab. 도메인은 미정 (`.io` 또는 `.net` 후보)
- 운영: **무료·비수익**으로 시작한다. 데이터는 MLB Stats API와 Baseball Savant를 쓴다. 이 데이터는 MLB Advanced Media 소유이며 고지문상 개인·비상업 이용만 허용되므로, 수익화 전에는 허가를 받거나 라이선스 API로 교체해야 한다 (`docs/DATA_SOURCES.md`)
- 이미지: 공식 팀 로고와 선수 사진을 MLB 이미지 서버(mlbstatic.com)에서 **직접 불러와** 쓴다. 저장소에 복사하지 않는다. `common.js`의 `OFFICIAL_IMAGES = false`로 바꾸면 자체 배지·머리글자로 돌아간다 (`docs/IMAGES.md`)

## 구조
- `public/*.html` : 페이지. `<body data-page="...">` 값으로 `pages.js`가 화면을 그린다
  - `index`(home), `standings`, `schedule`(경기 일정·결과 / 포스트시즌 대진표), `teams`, `team`(?id=팀ID), `player`(?id=선수ID), `hitters`·`pitchers`·`pitches`(table), `about`
  - `players.html`, `power.html` 은 예전 주소를 새 페이지로 보내는 이동용 페이지
- `public/assets/css/style.css` : 디자인. 맨 위 색 토큰이 야구장 색(내야 흙빛 바탕과 고운 입자감, 상아색 카드, 잔디 초록, 전광판 남색)이며 밝은 화면은 낮 경기, 어두운 화면은 야간 경기 느낌이다. 새 색은 토큰으로만 추가하고 본문 글자 대비 4.5:1 이상을 지킨다
- `public/assets/js/common.js` : 데이터 불러오기, 값 표시, 팀 배지, 백분위 색 등 공통 도구
- `public/assets/js/table.js` : 정렬·검색·필터·보기(열 묶음)·열 선택이 되는 표 (`createTable`)
- `public/assets/js/pages.js` : 페이지별 화면. 홈은 `seasonState()`가 데이터(포스트시즌 경기 유무·결과)를 보고 시기(정규시즌/포스트시즌/월드시리즈 종료/비시즌)를 정해, 큰 칸의 기본 탭을 자동으로 바꾼다(포스트시즌 중 = 트리, 그 밖 = 지구 순위. 와일드카드·득실 산점도 탭도 있다). 사람이 손댈 필요 없다. 홈 리더보드는 타자/투수 탭과 지표 버튼 한 칸(`leaderTabs`)이고, 구종 목록은 접이식이다. 좁은 화면(≤640px)에서는 순서(전광판→다가오는 경기→큰 칸→파워랭킹→리더보드)와 표·카드 밀도가 따로 조정된다(`style.css` 맨 아래 모바일 구간)
- `public/data/` : `teams.json`(팀·순위), `team-stats.json`, `hitters.json`, `pitchers.json`, `arsenal.json`(구종), `schedule.json`(지난 7일~다음 14일 경기), `postseason.json`(포스트시즌 시리즈별 전적·경기, 팀 전체 포스트시즌 타격·투구 합계 `team_stats`), `meta.json`
  - 일정은 표가 아니라 `schedule.json`(games)과 `postseason.json`(series)을 `pages.js`의 `schedulePage`가 그린다. 시각은 한국 시간(KST)으로 바꿔 표시한다. 점수는 하루 1회 갱신 기준이라 오늘 경기는 다음 갱신 때 반영된다고 화면에 밝힌다. 예정 경기 카드 아래에는 접이식 "매치업 비교·키 플레이어"(팀 타율·OPS·평균자책점, 선발투수, 정규시즌 기록 기준 키 플레이어)가 붙는다
  - 표 JSON은 `columns`, `rows`, `filters`, `presets`, `defaultSort`, `note`로 구성된다
  - 열 `type`: text, number, rate(.316 형식), ip(이닝), signed, player, team. `heat`: high/low면 백분위 색을 칠한다
- `scripts/fetch_data.py` : 데이터를 받아 `public/data/*.json`을 만든다. 표준 라이브러리만 사용한다. 시즌은 자동 선택(올해 경기가 없으면 지난 시즌), 집계 기준(타석·이닝)은 시즌 초반에 경기 수에 맞춰 낮춘다. 모든 JSON에 `updated_at`(UTC)을 넣는다
- `.github/workflows/update-data.yml` : 매일 갱신. 갱신 시각은 `common.js`의 `stampPage()`가 모든 페이지 바닥글에 한국 시간으로 쓰고, 36시간 넘게 갱신이 없으면 화면 위에 지연 안내를 띄운다
- `docs/` : 결정 기록과 조사 메모

## 규칙
- 새 표 페이지는 `data/`에 표 JSON을 만들고 HTML에 `<div data-table="data/파일.json"></div>`를 둔다. 주소의 `?team=147&sort=hr&view=파워` 같은 값으로 처음 상태를 정할 수 있다.
- 확인하지 못한 통계나 사실은 지어내지 않는다. 모르면 추정이라고 적는다.
- 지표 이름은 **한국어 용어가 있으면 한국어를 표시 이름(`label`)으로** 쓰고, 영문 약어는 `en`에 넣는다(툴팁·열 선택·백분위·카드에 작게 보인다). 예: 배럴 타구 비율(Barrel%), 기대 가중출루율(xwOBA), 구종가치(Run Value). OPS처럼 한국에서도 영문 그대로 쓰는 것은 그대로 둔다. 새 지표를 추가하면 `about.html` 용어 설명에도 같은 이름으로 풀이를 쓴다.
- 모든 페이지 하단에 "참고용이며 베팅을 권유하지 않음", "MLB와 제휴 없음", 데이터 출처, 로고·사진 권리 귀속 문구를 유지한다.
- 사이트 이름이나 도메인에 MLB, Savant 같은 상표를 직접 쓰지 않는다.
- **광고, 후원, 유료 기능을 붙이지 않는다.** 데이터 권리를 정리하기 전까지 유지한다.
- MLB 서버 호출은 `scripts/fetch_data.py`를 하루 1회 실행할 때만 한다(요청 사이 1초 이상). 방문자 요청마다 호출하지 않는다.
- 원본 전체를 올리지 않는다. 200타석 이상 타자, 40이닝 이상 투수(시즌 초반에는 기준을 낮춤), 그 투수의 50구 이상 구종의 시즌 합계만 가공해 싣는다. 중지 요청을 받으면 즉시 수집을 멈추고 사용자에게 알린다.
- 파워랭킹과 백분위는 자체 계산이며 화면에 그렇게 밝힌다.
- 로고·사진은 팀·선수 옆에 알아보는 용도로만 작게 쓰고, 고치거나 StatsLab 브랜드로 쓰지 않는다. 이미지 파일을 저장소에 넣지 않는다. 권리자가 요청하면 `OFFICIAL_IMAGES`를 끄고 사용자에게 알린다.
- 구조나 규칙을 바꾸기 전에는 사용자 동의를 받는다.
- 헤더·푸터는 각 HTML에 복사되어 있다. 메뉴나 푸터 문구를 바꾸면 모든 HTML(이동용 페이지 제외)을 함께 고친다.
- 모바일(≤640px)에서는 위쪽 메뉴를 숨기고 **하단 탭바**(홈·순위·일정·팀·더보기)를 쓴다. 탭바는 HTML이 아니라 `common.js`의 `mountTabBar()`가 만든다. **메뉴 항목을 바꾸면 각 HTML의 위쪽 메뉴와 `common.js`의 `TAB_ITEMS`·`MORE_ITEMS`를 함께 고친다.**
- 작업 후에는 커밋하고 지정된 브랜치로 푸시한다. 세션이 끝나면 푸시하지 않은 작업은 사라진다.
- 큰 변경 후에는 로컬 서버(`python3 -m http.server -d public`)를 띄우고 데스크톱·모바일 스크린샷으로 확인한다.

## 아직 정해지지 않은 것
- 도메인
- 갱신 실패 알림 방식 (지금은 GitHub 기본 이메일 알림에 의존)
- 한국어 선수 이름 표기 (현재는 영문 이름)
- 권리자 삭제 요청을 받을 연락 창구
- 카드 시세(PSA 등) 연동 여부. PSA 공식 API는 일 100회 제한이라 결과를 저장해 재사용해야 한다.
- 수익화 시점의 데이터 라이선스 방식
- 수익 배분과 명의
