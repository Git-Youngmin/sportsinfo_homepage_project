# StatsLab

한국어 MLB 스탯 사이트. 순위, 팀, 타자, 투수, 구종 기록을 원하는 기준으로 골라 본다.

테스트 주소: https://sportsinfo-homepage-project.pages.dev

## 미리보기

```
python3 -m http.server -d public 8000
```

브라우저에서 `http://localhost:8000` 을 연다.

## 데이터 갱신

매일 미국 서부 새벽 2시 7분경(한국 시간 18:07) GitHub Actions(`.github/workflows/update-data.yml`)가 자동으로 갱신하고, 푸시되면 Cloudflare Pages가 배포한다.

- 지금 바로 갱신: 저장소 Actions 탭 > 데이터 갱신 > Run workflow
- 내 컴퓨터에서: 

```
python3 scripts/fetch_data.py
```

갱신이 멈추면 사이트 위쪽에 안내가 뜨고, Actions 탭에서 실패한 실행의 로그를 볼 수 있다.

## 배포 (Cloudflare Pages)

- 프로덕션 브랜치: `claude/sweet-rubin-0wwa82` (현재 기본 브랜치)
- 빌드 명령: 없음
- 출력 디렉터리: `public`

## 구조

자세한 규칙은 `CLAUDE.md`, 결정 기록은 `docs/DECISIONS.md` 에 있다.
