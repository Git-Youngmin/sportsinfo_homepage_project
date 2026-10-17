# 공식 로고·선수 사진 사용 검토 (2026-10-17)

법률 자문이 아니라 공개 자료를 읽고 정리한 내용이다. 수익화 전에는 전문가 확인이 필요하다.

## 결론
- 사용자 결정에 따라 공식 팀 로고와 선수 사진을 **넣는다**.
- 방식은 MLB가 공개 제공하는 이미지 서버(`mlbstatic.com`)에서 **직접 불러오기**다. 저장소와 Cloudflare에는 복사하지 않는다.
- `public/assets/js/common.js`의 `OFFICIAL_IMAGES`를 `false`로 바꾸면 모든 화면이 자체 배지·머리글자로 즉시 돌아간다.

## 사용 위치
| 위치 | 이미지 |
|---|---|
| 표, 순위, 팀 카드, 리더 카드 | 팀 로고 (22~36px) |
| 팀 상세 머리글 | 팀 로고 (흰 바탕 칸 안, 76px) |
| 리더 카드 | 선수 사진 (28px) |
| 선수 상세 머리글 | 선수 사진 (84px) |

- 로고 주소: `https://www.mlbstatic.com/team-logos/team-cap-on-light/{팀ID}.svg`, 어두운 화면은 `team-cap-on-dark`
- 사진 주소: `https://img.mlbstatic.com/mlb-photos/image/upload/d_people:generic:headshot:67:current.png/w_{폭},q_auto:good/v1/people/{선수ID}/headshot/67/current`

## 검토 1. 상표 (팀 로고)
- 이름을 팀을 가리키는 용도로만 쓰는 것은 "지명적 공정 사용"으로 볼 여지가 있다는 변호사 답변이 여러 건 있다. 요건은 ① 상표 없이는 대상을 알아보기 어렵고 ② 필요한 만큼만 쓰며 ③ 후원·제휴를 암시하지 않는 것이다.
- 로고는 이름보다 위험하다는 답변이 많다. 필요한 정도를 넘는 사용으로 볼 수 있기 때문이다.
- MLB는 상표를 적극적으로 관리한다(2014년 팟캐스트 제목·썸네일의 상표 삭제 요청 사례).
- 완화: 팀 이름 옆에 작게, 팀을 알아보는 용도로만 쓴다. 로고를 고치지 않는다. StatsLab 자체 브랜드로 쓰지 않는다. 모든 페이지에 제휴 없음과 권리 귀속을 밝힌다.

## 검토 2. 저작권 (로고 도안, 사진)
- 남의 서버에 있는 이미지를 직접 불러와 보여 주는 것이 "전시"인지 미국 판례가 갈린다.
  - 9차 순회법원 Perfect 10 v. Amazon(2007): 이미지가 저장된 서버를 기준으로 판단하는 "서버 테스트". 직접 불러오기만 하면 직접 침해가 아니라고 봤다.
  - 뉴욕 남부지법 Goldman v. Breitbart(2018): 서버 테스트를 받아들이지 않았다. 항소심 판단 없이 합의로 끝났다.
- 그래서 "복사하지 않으면 안전하다"고 단정할 수 없다. 복사하는 것보다는 낫고, 즉시 끌 수 있다는 점이 장점이다.

## 검토 3. 선수 초상
- 선수 사진에는 사진 저작권 외에 선수 본인의 초상(퍼블리시티) 권리도 걸린다.
- 2021년 직장폐쇄 때 MLB가 자사 사이트에서 선수 사진을 내린 사례가 있다(Washington Post). MLB 자신도 선수 초상을 쓰려면 별도의 권리 관계가 필요하다는 뜻으로 읽힌다.
- 한국의 부정경쟁방지법에도 유명인의 이름·초상을 영업에 무단 사용하는 행위를 막는 조항이 있는 것으로 알고 있다. 이번 조사에서 원문을 확인하지는 못했다. 비수익 운영이 위험을 낮추는 이유 중 하나다.

## 검토 4. 기술
- 두 서버 모두 외부 사이트에서 불러오는 것을 막지 않는다(`access-control-allow-origin: *`). 직접 요청해 응답을 확인했다.
- 30개 팀 로고가 모두 정상으로 열렸다. 기본 로고는 다크 모드에서 일부가 안 보여서 밝은 화면과 어두운 화면용 버전을 나눠 쓴다.
- 사진이 없는 선수는 MLB 서버가 기본 실루엣을 준다. 불러오기에 실패하면 자체 배지·머리글자로 바뀐다.
- 캐시 시간: 로고 약 2주, 사진 3시간(응답 헤더 기준).

## 검토 5. 운영 위험
- MLB가 외부 표시를 막거나 주소를 바꾸면 이미지가 사라진다. 이 경우 자동으로 자체 표시로 바뀐다.
- 방문자의 브라우저가 MLB 서버에 직접 접속하므로 방문자 IP가 MLB에 전달된다. 소개 페이지에 밝혔다.

## 남은 할 일
- 권리자가 삭제를 요청할 연락 창구(이메일 등)를 사이트에 둔다.
- 수익화(광고 등) 전에는 반드시 다시 검토하고 허가를 받는다.

## 근거 자료
- 변호사 Q&A(로고 사용): https://www.avvo.com/legal-answers/am-i-allowed-to-use-mlb-team-logos-on-my-website--656911.html
- MLB 팟캐스트 상표 삭제 요청: https://www.lizerbramlaw.com/blog/major-league-baseball-goes-fan-podcasts/
- Goldman v. Breitbart 해설: https://www.cooley.com/news/insight/2018/2018-03-05-bloggers-beware-new-york-federal-court-holds
- 서버 테스트 약화 해설: https://www.mondaq.com/unitedstates/copyright/880510/embedding-online-content-in-light-of-a-weakened-server-test-and-the-uks-tunein-decision
- 직장폐쇄 때 선수 사진 삭제: https://www.washingtonpost.com/sports/2021/12/02/mlb-websites-remove-player-headshots/
