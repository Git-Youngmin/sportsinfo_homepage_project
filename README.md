# StatsLab

한국어 MLB 스탯 사이트. 순위, 팀, 타자, 투수, 구종 기록을 원하는 기준으로 골라 본다.

테스트 주소: https://sportsinfo-homepage-project.pages.dev

## 미리보기

```
python3 -m http.server -d public 8000
```

브라우저에서 `http://localhost:8000` 을 연다.

## 데이터 갱신

```
python3 scripts/fetch_data.py
```

## 배포 (Cloudflare Pages)

- 프로덕션 브랜치: `claude/sweet-rubin-0wwa82` (현재 기본 브랜치)
- 빌드 명령: 없음
- 출력 디렉터리: `public`

## 구조

자세한 규칙은 `CLAUDE.md`, 결정 기록은 `docs/DECISIONS.md` 에 있다.
