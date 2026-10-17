"""MLB 데이터를 받아 public/data/*.json 으로 저장한다. (하루 1회 실행 전제)

출처
- 선수 스탯, 팀 순위: MLB Stats API (statsapi.mlb.com)
- 구종 순위: Baseball Savant 구종 리더보드 CSV

주의
- 데이터 권리는 MLB Advanced Media에 있다. 무료·비수익 운영 전제이며, 광고 등 수익을 붙이기 전에
  허가를 받거나 라이선스 API로 교체해야 한다. (docs/DATA_SOURCES.md 참고)
- 방문자 요청마다 호출하지 않는다. 이 스크립트가 받은 결과를 정적 파일로 저장해 제공한다.
- 원본 전체를 그대로 싣지 않고 상위 일부만 가공해 저장한다.

사용법
    python3 scripts/fetch_data.py            # 올해 시즌
    python3 scripts/fetch_data.py --season 2025
"""

import argparse
import csv
import io
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "public" / "data"
USER_AGENT = "StatsLab/0.1 (once-a-day batch, non-commercial)"

STATS_API = "https://statsapi.mlb.com/api/v1"
SAVANT_ARSENAL = "https://baseballsavant.mlb.com/leaderboard/pitch-arsenal-stats"

PLAYER_LIMIT = 50
PITCH_LIMIT = 100
MIN_PITCHES = 200  # 구종별 최소 투구 수. 표본이 너무 작은 구종을 순위에서 뺀다.

# id: (약어, 한국어 이름)
TEAMS = {
    108: ("LAA", "LA 에인절스"),
    109: ("AZ", "애리조나 다이아몬드백스"),
    110: ("BAL", "볼티모어 오리올스"),
    111: ("BOS", "보스턴 레드삭스"),
    112: ("CHC", "시카고 컵스"),
    113: ("CIN", "신시내티 레즈"),
    114: ("CLE", "클리블랜드 가디언스"),
    115: ("COL", "콜로라도 로키스"),
    116: ("DET", "디트로이트 타이거스"),
    117: ("HOU", "휴스턴 애스트로스"),
    118: ("KC", "캔자스시티 로열스"),
    119: ("LAD", "LA 다저스"),
    120: ("WSH", "워싱턴 내셔널스"),
    121: ("NYM", "뉴욕 메츠"),
    133: ("ATH", "애슬레틱스"),
    134: ("PIT", "피츠버그 파이리츠"),
    135: ("SD", "샌디에이고 파드리스"),
    136: ("SEA", "시애틀 매리너스"),
    137: ("SF", "샌프란시스코 자이언츠"),
    138: ("STL", "세인트루이스 카디널스"),
    139: ("TB", "탬파베이 레이스"),
    140: ("TEX", "텍사스 레인저스"),
    141: ("TOR", "토론토 블루제이스"),
    142: ("MIN", "미네소타 트윈스"),
    143: ("PHI", "필라델피아 필리스"),
    144: ("ATL", "애틀랜타 브레이브스"),
    145: ("CWS", "시카고 화이트삭스"),
    146: ("MIA", "마이애미 말린스"),
    147: ("NYY", "뉴욕 양키스"),
    158: ("MIL", "밀워키 브루어스"),
}
TEAM_KO_BY_ABBR = {abbr: ko for abbr, ko in TEAMS.values()}
TEAM_KO_BY_ABBR["OAK"] = TEAM_KO_BY_ABBR["ATH"]

PITCH_KO = {
    "4-Seam Fastball": "포심",
    "Sinker": "싱커",
    "Cutter": "커터",
    "Slider": "슬라이더",
    "Sweeper": "스위퍼",
    "Curveball": "커브",
    "Knuckle Curve": "너클 커브",
    "Slurve": "슬러브",
    "Changeup": "체인지업",
    "Split-Finger": "스플리터",
    "Forkball": "포크볼",
    "Knuckleball": "너클볼",
    "Screwball": "스크루볼",
    "Eephus": "이퓨스",
    "Slow Curve": "슬로 커브",
}


def http_get(url: str, retries: int = 2) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(retries + 1):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return response.read().decode("utf-8-sig")
        except (urllib.error.URLError, TimeoutError) as error:
            if attempt == retries:
                raise RuntimeError(f"요청 실패: {url} ({error})") from error
            time.sleep(2 ** (attempt + 1))
    raise AssertionError("unreachable")


def get_json(path: str, **params) -> dict:
    return json.loads(http_get(f"{STATS_API}/{path}?{urllib.parse.urlencode(params)}"))


def to_float(value, default=0.0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def team_ko(team_id: int, fallback: str = "") -> str:
    entry = TEAMS.get(team_id)
    return entry[1] if entry else fallback


def fetch_players(season: int) -> dict:
    data = get_json(
        "stats",
        stats="season",
        group="hitting",
        playerPool="qualified",
        season=season,
        sportId=1,
        limit=PLAYER_LIMIT,
        sortStat="onBasePlusSlugging",
        order="desc",
    )
    splits = data["stats"][0]["splits"]
    rows = []
    for split in splits:
        stat = split["stat"]
        team = split.get("team", {})
        rows.append(
            {
                "name": split["player"]["fullName"],
                "team": team_ko(team.get("id"), team.get("name", "")),
                "pos": split.get("position", {}).get("abbreviation", ""),
                "avg": to_float(stat.get("avg")),
                "hr": stat.get("homeRuns"),
                "rbi": stat.get("rbi"),
                "ops": to_float(stat.get("ops")),
            }
        )
    return {
        "title": "선수 스탯",
        "season": season,
        "note": f"{season} 시즌 규정 타석 충족 타자 중 OPS 상위 {len(rows)}명. 출처: MLB Stats API.",
        "columns": [
            {"key": "name", "label": "선수", "type": "text"},
            {"key": "team", "label": "팀", "type": "text"},
            {"key": "pos", "label": "포지션", "type": "text"},
            {"key": "avg", "label": "타율", "type": "number", "digits": 3},
            {"key": "hr", "label": "홈런", "type": "number"},
            {"key": "rbi", "label": "타점", "type": "number"},
            {"key": "ops", "label": "OPS", "type": "number", "digits": 3},
        ],
        "rows": rows,
    }


def fetch_pitch_ranking(season: int) -> dict:
    params = {
        "type": "pitcher",
        "pitchType": "",
        "year": season,
        "team": "",
        "min": MIN_PITCHES,
        "csv": "true",
    }
    text = http_get(f"{SAVANT_ARSENAL}?{urllib.parse.urlencode(params)}")
    records = list(csv.DictReader(io.StringIO(text)))
    if not records:
        raise RuntimeError("구종 데이터가 비어 있습니다.")

    records.sort(key=lambda r: to_float(r["run_value_per_100"]), reverse=True)
    rows = []
    for rank, record in enumerate(records[:PITCH_LIMIT], start=1):
        last, _, first = record["last_name, first_name"].partition(", ")
        rows.append(
            {
                "rank": rank,
                "pitcher": f"{first} {last}".strip(),
                "team": TEAM_KO_BY_ABBR.get(record["team_name_alt"], record["team_name_alt"]),
                "pitch": PITCH_KO.get(record["pitch_name"], record["pitch_name"]),
                "pitches": int(to_float(record["pitches"])),
                "usage": to_float(record["pitch_usage"]),
                "whiff": to_float(record["whiff_percent"]),
                "rv100": to_float(record["run_value_per_100"]),
            }
        )
    return {
        "title": "구종 순위",
        "season": season,
        "note": (
            f"{season} 시즌 구종별 100구당 런 밸류 상위 {len(rows)}개 (구종별 {MIN_PITCHES}구 이상). "
            "런 밸류가 클수록 투수에게 유리합니다. 출처: Baseball Savant."
        ),
        "columns": [
            {"key": "rank", "label": "순위", "type": "number"},
            {"key": "pitcher", "label": "투수", "type": "text"},
            {"key": "team", "label": "팀", "type": "text"},
            {"key": "pitch", "label": "구종", "type": "text"},
            {"key": "pitches", "label": "투구 수", "type": "number"},
            {"key": "usage", "label": "사용률(%)", "type": "number", "digits": 1},
            {"key": "whiff", "label": "헛스윙률(%)", "type": "number", "digits": 1},
            {"key": "rv100", "label": "100구당 런 밸류", "type": "number", "digits": 1},
        ],
        "rows": rows,
    }


def standings(season: int, on: date | None = None) -> list[dict]:
    params = {"leagueId": "103,104", "season": season, "standingsTypes": "regularSeason"}
    if on:
        params["date"] = on.isoformat()
    data = get_json("standings", **params)
    return [team for record in data["records"] for team in record["teamRecords"]]


def power_scores(teams: list[dict]) -> dict[int, dict]:
    """승률과 피타고리안 승률의 평균을 점수로 쓴다. (StatsLab 자체 산출, MLB 공식 순위가 아님)"""
    scored = {}
    for team in teams:
        wins, losses = team["wins"], team["losses"]
        scored_runs, allowed_runs = team["runsScored"], team["runsAllowed"]
        games = wins + losses
        win_pct = wins / games if games else 0.0
        denominator = scored_runs**1.83 + allowed_runs**1.83
        pythagorean = scored_runs**1.83 / denominator if denominator else 0.0
        scored[team["team"]["id"]] = {
            "team": team,
            "score": (win_pct + pythagorean) / 2 * 100,
            "games": games,
        }
    return scored


def ranked_ids(scored: dict[int, dict]) -> list[int]:
    return sorted(scored, key=lambda team_id: scored[team_id]["score"], reverse=True)


def fetch_power_ranking(season: int) -> dict:
    current = power_scores(standings(season))
    previous = power_scores(standings(season, date.today() - timedelta(days=7)))
    current_order = ranked_ids(current)
    previous_rank = {}
    # 지난주와 경기 수가 같으면(비시즌 등) 변동을 계산하지 않는다.
    if sum(t["games"] for t in current.values()) != sum(t["games"] for t in previous.values()):
        previous_rank = {team_id: rank for rank, team_id in enumerate(ranked_ids(previous), start=1)}

    rows = []
    for rank, team_id in enumerate(current_order, start=1):
        info = current[team_id]
        team = info["team"]
        before = previous_rank.get(team_id)
        if before is None or before == rank:
            change = "-"
        elif before > rank:
            change = f"▲{before - rank}"
        else:
            change = f"▼{rank - before}"
        rows.append(
            {
                "rank": rank,
                "team": team_ko(team_id, team["team"]["name"]),
                "change": change,
                "record": f"{team['wins']}승 {team['losses']}패",
                "diff": team["runDifferential"],
                "score": round(info["score"], 1),
            }
        )
    return {
        "title": "파워랭킹",
        "season": season,
        "note": (
            "StatsLab 자체 산출 순위입니다. 점수는 승률과 피타고리안 승률(득점·실점 기반)의 평균이며 "
            "MLB 공식 파워랭킹이 아닙니다. 변동은 7일 전 순위 대비. 출처: MLB Stats API."
        ),
        "columns": [
            {"key": "rank", "label": "순위", "type": "number"},
            {"key": "team", "label": "팀", "type": "text"},
            {"key": "change", "label": "변동", "type": "text"},
            {"key": "record", "label": "전적", "type": "text"},
            {"key": "diff", "label": "득실차", "type": "number"},
            {"key": "score", "label": "점수", "type": "number", "digits": 1},
        ],
        "rows": rows,
    }


def write_json(name: str, payload: dict) -> None:
    path = DATA_DIR / name
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--season", type=int, default=date.today().year)
    args = parser.parse_args()

    try:
        datasets = {
            "players.json": fetch_players(args.season),
            "pitch-ranking.json": fetch_pitch_ranking(args.season),
            "power-ranking.json": fetch_power_ranking(args.season),
        }
    except (RuntimeError, KeyError, IndexError) as error:
        print(f"수집 실패: {error}", file=sys.stderr)
        return 1

    # 모두 성공했을 때만 덮어쓴다.
    for name, payload in datasets.items():
        payload["updated"] = date.today().isoformat()
        write_json(name, payload)
    write_json(
        "meta.json",
        {
            "updated": date.today().isoformat(),
            "season": args.season,
            "sources": ["MLB Stats API", "Baseball Savant"],
        },
    )
    for name, payload in datasets.items():
        print(f"{name}: {len(payload['rows'])}행")
    return 0


if __name__ == "__main__":
    sys.exit(main())
