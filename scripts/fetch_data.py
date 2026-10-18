"""MLB 데이터를 받아 public/data/*.json 으로 저장한다. (하루 1회 실행 전제)

출처
- 팀 순위, 팀 기록, 선수 시즌 기록, 경기 일정·결과, 포스트시즌: MLB Stats API (statsapi.mlb.com)
- 기대 기록, 타구 품질, 스프린트 속도, 구종 기록: Baseball Savant 리더보드 CSV

주의
- 데이터 권리는 MLB Advanced Media에 있다. 무료·비수익 운영 전제이며, 광고 등 수익을 붙이기 전에
  허가를 받거나 라이선스 API로 교체해야 한다. (docs/DATA_SOURCES.md 참고)
- 방문자 요청마다 호출하지 않는다. 이 스크립트가 받은 결과를 정적 파일로 저장해 제공한다.
- 원본 전체를 싣지 않는다. 일정 기준(타석, 이닝, 투구 수) 이상인 선수의 시즌 합계만 가공해 저장한다.

사용법
    python3 scripts/fetch_data.py            # 시즌 자동 선택(개막 전이면 지난 시즌)
    python3 scripts/fetch_data.py --season 2025

자동 실행: .github/workflows/update-data.yml (매일 UTC 09:07 = 미국 서부 새벽 2:07 = 한국 18:07)
"""

import argparse
import csv
import io
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "public" / "data"
USER_AGENT = "StatsLab/0.2 (once-a-day batch, non-commercial)"

STATS_API = "https://statsapi.mlb.com/api/v1"
SAVANT = "https://baseballsavant.mlb.com/leaderboard"

# 집계 기준. 시즌 초반에는 경기 수에 맞춰 낮춘다(set_thresholds 참고).
MIN_PA = 200  # 타자 집계 기준 타석 (시즌 전체 기준 값)
MIN_IP = 40  # 투수 집계 기준 이닝 (시즌 전체 기준 값)
MIN_ARSENAL_PITCHES = 50  # 구종 집계 기준 투구 수
REQUEST_GAP = 1.0  # 요청 사이 최소 간격(초)

MPH_TO_KMH = 1.609344
FT_TO_M = 0.3048

# id: (약어, 한국어 이름, 짧은 이름, 배지 배경색, 배지 글자색)
# 배지 색은 팀 대표색을 참고해 고른 근사값이다. 공식 로고·상표 이미지는 쓰지 않는다.
TEAMS = {
    108: ("LAA", "LA 에인절스", "에인절스", "#BA0021", "#FFFFFF"),
    109: ("AZ", "애리조나 다이아몬드백스", "다이아몬드백스", "#A71930", "#FFFFFF"),
    110: ("BAL", "볼티모어 오리올스", "오리올스", "#DF4601", "#FFFFFF"),
    111: ("BOS", "보스턴 레드삭스", "레드삭스", "#BD3039", "#FFFFFF"),
    112: ("CHC", "시카고 컵스", "컵스", "#0E3386", "#FFFFFF"),
    113: ("CIN", "신시내티 레즈", "레즈", "#C6011F", "#FFFFFF"),
    114: ("CLE", "클리블랜드 가디언스", "가디언스", "#00385D", "#FFFFFF"),
    115: ("COL", "콜로라도 로키스", "로키스", "#333366", "#FFFFFF"),
    116: ("DET", "디트로이트 타이거스", "타이거스", "#0C2340", "#FFFFFF"),
    117: ("HOU", "휴스턴 애스트로스", "애스트로스", "#002D62", "#FFFFFF"),
    118: ("KC", "캔자스시티 로열스", "로열스", "#004687", "#FFFFFF"),
    119: ("LAD", "LA 다저스", "다저스", "#005A9C", "#FFFFFF"),
    120: ("WSH", "워싱턴 내셔널스", "내셔널스", "#AB0003", "#FFFFFF"),
    121: ("NYM", "뉴욕 메츠", "메츠", "#002D72", "#FFFFFF"),
    133: ("ATH", "애슬레틱스", "애슬레틱스", "#003831", "#FFFFFF"),
    134: ("PIT", "피츠버그 파이리츠", "파이리츠", "#27251F", "#FDB827"),
    135: ("SD", "샌디에이고 파드리스", "파드리스", "#2F241D", "#FFC425"),
    136: ("SEA", "시애틀 매리너스", "매리너스", "#0C2C56", "#FFFFFF"),
    137: ("SF", "샌프란시스코 자이언츠", "자이언츠", "#FD5A1E", "#27251F"),
    138: ("STL", "세인트루이스 카디널스", "카디널스", "#C41E3A", "#FFFFFF"),
    139: ("TB", "탬파베이 레이스", "레이스", "#092C5C", "#FFFFFF"),
    140: ("TEX", "텍사스 레인저스", "레인저스", "#003278", "#FFFFFF"),
    141: ("TOR", "토론토 블루제이스", "블루제이스", "#134A8E", "#FFFFFF"),
    142: ("MIN", "미네소타 트윈스", "트윈스", "#002B5C", "#FFFFFF"),
    143: ("PHI", "필라델피아 필리스", "필리스", "#E81828", "#FFFFFF"),
    144: ("ATL", "애틀랜타 브레이브스", "브레이브스", "#CE1141", "#FFFFFF"),
    145: ("CWS", "시카고 화이트삭스", "화이트삭스", "#27251F", "#FFFFFF"),
    146: ("MIA", "마이애미 말린스", "말린스", "#00A3E0", "#0B1F2A"),
    147: ("NYY", "뉴욕 양키스", "양키스", "#0C2340", "#FFFFFF"),
    158: ("MIL", "밀워키 브루어스", "브루어스", "#12284B", "#FFC52F"),
}

LEAGUES = {103: "AL", 104: "NL"}
# 표시 순서대로
DIVISIONS = {
    201: "AL 동부",
    202: "AL 중부",
    200: "AL 서부",
    204: "NL 동부",
    205: "NL 중부",
    203: "NL 서부",
}
DIVISION_ORDER = {division_id: index for index, division_id in enumerate(DIVISIONS)}

PITCH_KO = {
    "4-Seam Fastball": "포심",
    "Sinker": "싱커",
    "Cutter": "커터",
    "Slider": "슬라이더",
    "Sweeper": "스위퍼",
    "Slurve": "슬러브",
    "Curveball": "커브",
    "Knuckle Curve": "너클 커브",
    "Slow Curve": "슬로 커브",
    "Changeup": "체인지업",
    "Split-Finger": "스플리터",
    "Forkball": "포크볼",
    "Screwball": "스크루볼",
    "Knuckleball": "너클볼",
    "Eephus": "이퓨스",
}
# Savant 구종 코드 → 평균 구속 CSV의 열 접두사
PITCH_SPEED_KEY = {
    "FF": "ff",
    "SI": "si",
    "FC": "fc",
    "SL": "sl",
    "CH": "ch",
    "CU": "cu",
    "FS": "fs",
    "KN": "kn",
    "ST": "st",
    "SV": "sv",
}

_last_request = 0.0

KST = timezone(timedelta(hours=9))


def set_thresholds(avg_games: float) -> None:
    """시즌 초반에는 기준 타석·이닝을 경기 수에 맞춰 낮춘다. 시즌 중반부터는 200타석, 40이닝."""
    global MIN_PA, MIN_IP
    MIN_PA = max(25, min(200, int(avg_games * 1.3)))
    MIN_IP = max(8, min(40, int(avg_games * 0.25)))


# ---------------------------------------------------------------- 요청 도구


def http_get(url: str, retries: int = 2) -> str:
    global _last_request
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(retries + 1):
        wait = REQUEST_GAP - (time.monotonic() - _last_request)
        if wait > 0:
            time.sleep(wait)
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                return response.read().decode("utf-8-sig")
        except (urllib.error.URLError, TimeoutError) as error:
            if attempt == retries:
                raise RuntimeError(f"요청 실패: {url} ({error})") from error
            time.sleep(2 ** (attempt + 1))
        finally:
            _last_request = time.monotonic()
    raise AssertionError("unreachable")


def get_json(path: str, **params) -> dict:
    return json.loads(http_get(f"{STATS_API}/{path}?{urllib.parse.urlencode(params)}"))


def savant_csv(board: str, id_key: str = "player_id", **params) -> dict[int, dict]:
    """Savant 리더보드 CSV를 받아 선수 id로 묶는다."""
    text = http_get(f"{SAVANT}/{board}?{urllib.parse.urlencode({**params, 'csv': 'true'})}")
    rows = list(csv.DictReader(io.StringIO(text)))
    if not rows:
        raise RuntimeError(f"Savant {board} 데이터가 비어 있습니다.")
    return {int(row[id_key]): row for row in rows}


def savant_rows(board: str, **params) -> list[dict]:
    text = http_get(f"{SAVANT}/{board}?{urllib.parse.urlencode({**params, 'csv': 'true'})}")
    rows = list(csv.DictReader(io.StringIO(text)))
    if not rows:
        raise RuntimeError(f"Savant {board} 데이터가 비어 있습니다.")
    return rows


# ---------------------------------------------------------------- 값 변환


def num(value, digits=None):
    if value is None or value == "":
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return round(number, digits) if digits is not None else number


def ratio(part, whole, digits=1):
    if not whole or part is None:
        return None
    return round(part / whole * 100, digits)


def kmh(mph):
    value = num(mph)
    return round(value * MPH_TO_KMH, 1) if value is not None else None


def innings(value) -> float:
    """'180.1' 같은 이닝 표기(3분의 1 단위)를 실수로 바꾼다."""
    whole, _, thirds = str(value).partition(".")
    try:
        return int(whole) + int(thirds or 0) / 3
    except ValueError:
        return 0.0


def league_of(split: dict) -> str:
    return LEAGUES.get(split.get("league", {}).get("id"), "")


# ---------------------------------------------------------------- 열 정의


def col(key, label, kind="number", digits=None, desc=None, heat=None, sticky=False, en=None):
    """label은 한국어 표기, en은 영문 약어(툴팁·열 선택·백분위에서 함께 보여 준다)."""
    spec = {"key": key, "label": label, "type": kind}
    if en:
        spec["en"] = en
    if digits is not None:
        spec["digits"] = digits
    if desc:
        spec["desc"] = desc
    if heat:
        spec["heat"] = heat
    if sticky:
        spec["sticky"] = True
    return spec


LEAGUE_FILTER = {
    "key": "league",
    "label": "리그",
    "options": [["AL", "아메리칸리그"], ["NL", "내셔널리그"]],
    "all": "전체 리그",
}
TEAM_FILTER = {"key": "team_id", "label": "팀", "type": "team"}


# ---------------------------------------------------------------- 팀


def standings(season: int, on: date | None = None) -> list[dict]:
    params = {"leagueId": "103,104", "season": season, "standingsTypes": "regularSeason"}
    if on:
        params["date"] = on.isoformat()
    data = get_json("standings", **params)
    teams = []
    for record in data["records"]:
        for team in record["teamRecords"]:
            team["_division"] = record["division"]["id"]
            team["_league"] = record["league"]["id"]
            teams.append(team)
    return teams


def team_season_stats(season: int, group: str) -> dict[int, dict]:
    data = get_json("teams/stats", stats="season", group=group, season=season, sportId=1)
    return {split["team"]["id"]: split["stat"] for split in data["stats"][0]["splits"]}


def pythagorean(scored: int, allowed: int) -> float:
    denominator = scored**1.83 + allowed**1.83
    return scored**1.83 / denominator if denominator else 0.0


def power_order(teams: list[dict]) -> tuple[list[int], dict[int, float], int]:
    """승률과 피타고리안 승률의 평균으로 순위를 매긴다. (StatsLab 자체 산출)"""
    scores = {}
    total_games = 0
    for team in teams:
        games = team["wins"] + team["losses"]
        total_games += games
        win_pct = team["wins"] / games if games else 0.0
        scores[team["team"]["id"]] = (win_pct + pythagorean(team["runsScored"], team["runsAllowed"])) / 2 * 100
    order = sorted(scores, key=lambda team_id: scores[team_id], reverse=True)
    return order, scores, total_games


def record_split(team: dict, kind: str) -> str:
    for split in team.get("records", {}).get("splitRecords", []):
        if split["type"] == kind:
            return f"{split['wins']}-{split['losses']}"
    return ""


def build_teams(season: int) -> tuple[list[dict], dict[int, int]]:
    current = standings(season)
    previous = standings(season, datetime.now(KST).date() - timedelta(days=7))
    hitting = team_season_stats(season, "hitting")
    pitching = team_season_stats(season, "pitching")

    order, scores, games_now = power_order(current)
    prev_order, _, games_before = power_order(previous)
    # 지난주와 경기 수가 같으면(비시즌 등) 변동을 계산하지 않는다.
    prev_rank = {team_id: i for i, team_id in enumerate(prev_order, 1)} if games_now != games_before else {}
    power_rank = {team_id: i for i, team_id in enumerate(order, 1)}

    teams, team_games = [], {}
    for team in current:
        team_id = team["team"]["id"]
        abbr, name, short, color, text = TEAMS.get(team_id, ("?", team["team"]["name"], team["team"]["name"], "#555555", "#FFFFFF"))
        games = team["wins"] + team["losses"]
        team_games[team_id] = games
        hit, pit = hitting.get(team_id, {}), pitching.get(team_id, {})
        before = prev_rank.get(team_id)
        teams.append(
            {
                "id": team_id,
                "abbr": abbr,
                "name": name,
                "short": short,
                "color": color,
                "text": text,
                "league": LEAGUES.get(team["_league"], ""),
                "division": DIVISIONS.get(team["_division"], ""),
                "division_order": DIVISION_ORDER.get(team["_division"], 9),
                "w": team["wins"],
                "l": team["losses"],
                "g": games,
                "pct": round(team["wins"] / games, 3) if games else None,
                "gb": team.get("gamesBack", "-"),
                "wcgb": team.get("wildCardGamesBack", "-"),
                "div_rank": int(team.get("divisionRank", 0) or 0),
                "league_rank": int(team.get("leagueRank", 0) or 0),
                "clinch": team.get("clinchIndicator", ""),
                "streak": team.get("streak", {}).get("streakCode", ""),
                "home": record_split(team, "home"),
                "away": record_split(team, "away"),
                "last10": record_split(team, "lastTen"),
                "rs": team["runsScored"],
                "ra": team["runsAllowed"],
                "diff": team["runDifferential"],
                "pyth": round(pythagorean(team["runsScored"], team["runsAllowed"]), 3),
                "power_score": round(scores[team_id], 1),
                "power_rank": power_rank[team_id],
                "power_change": (before - power_rank[team_id]) if before else None,
                "avg": num(hit.get("avg"), 3),
                "obp": num(hit.get("obp"), 3),
                "slg": num(hit.get("slg"), 3),
                "ops": num(hit.get("ops"), 3),
                "hr": hit.get("homeRuns"),
                "sb": hit.get("stolenBases"),
                "era": num(pit.get("era"), 2),
                "whip": num(pit.get("whip"), 2),
                "so": pit.get("strikeOuts"),
                "bb_allowed": pit.get("baseOnBalls"),
                "hr_allowed": pit.get("homeRuns"),
                "k9": num(pit.get("strikeoutsPer9Inn"), 2),
            }
        )
    teams.sort(key=lambda t: (t["division_order"], t["div_rank"]))
    return teams, team_games


def team_stats_table(season: int, teams: list[dict]) -> dict:
    hitting = ["team_id", "league", "g", "rs", "avg", "obp", "slg", "ops", "hr", "sb"]
    pitching = ["team_id", "league", "g", "ra", "era", "whip", "so", "bb_allowed", "hr_allowed", "k9"]
    return {
        "title": "팀 기록",
        "season": season,
        "unit": "팀",
        "note": f"{season} 정규시즌 팀 기록. 출처: MLB Stats API.",
        "defaultSort": {"key": "ops", "dir": -1},
        "filters": [LEAGUE_FILTER],
        "presets": [
            {"name": "타격", "columns": hitting},
            {"name": "투수", "columns": pitching},
        ],
        "columns": [
            col("team_id", "팀", "team", sticky=True),
            col("league", "리그", "text"),
            col("g", "경기"),
            col("rs", "득점", heat="high"),
            col("avg", "타율", "rate", heat="high"),
            col("obp", "출루율", "rate", heat="high"),
            col("slg", "장타율", "rate", heat="high"),
            col("ops", "OPS", "rate", heat="high", desc="출루율 + 장타율"),
            col("hr", "홈런", heat="high"),
            col("sb", "도루", heat="high"),
            col("ra", "실점", heat="low"),
            col("era", "평균자책점", digits=2, heat="low", desc="평균자책점: 9이닝당 자책점", en="ERA"),
            col("whip", "이닝당 출루허용", digits=2, heat="low", desc="이닝당 출루 허용(볼넷 + 안타)", en="WHIP"),
            col("so", "탈삼진", heat="high"),
            col("bb_allowed", "볼넷 허용", heat="low"),
            col("hr_allowed", "피홈런", heat="low"),
            col("k9", "9이닝당 탈삼진", digits=2, heat="high", desc="9이닝당 탈삼진", en="K/9"),
        ],
        "rows": [{key: team[key] for key in ["league", "g", "rs", "ra", "avg", "obp", "slg", "ops", "hr", "sb", "era", "whip", "so", "bb_allowed", "hr_allowed", "k9"]} | {"team_id": team["id"]} for team in teams],
    }


# ---------------------------------------------------------------- 타자


def build_hitters(season: int, team_games: dict[int, int]) -> dict:
    data = get_json("stats", stats="season", group="hitting", playerPool="ALL", season=season, sportId=1, limit=3000)
    splits = [s for s in data["stats"][0]["splits"] if (s["stat"].get("plateAppearances") or 0) >= MIN_PA]
    common = {"year": season, "position": "", "team": ""}
    xstats = savant_csv("expected_statistics", type="batter", filterType="bip", min=100, **common)
    batted = savant_csv("statcast", type="batter", min=100, **common)
    sprint = savant_csv("sprint_speed", min=10, **common)

    rows = []
    for split in splits:
        stat, player_id, team_id = split["stat"], split["player"]["id"], split["team"]["id"]
        pa = stat["plateAppearances"]
        x, b, s = xstats.get(player_id, {}), batted.get(player_id, {}), sprint.get(player_id, {})
        avg, slg = num(stat.get("avg")), num(stat.get("slg"))
        sprint_speed = num(s.get("sprint_speed"))
        rows.append(
            {
                "id": player_id,
                "name": split["player"]["fullName"],
                "team_id": team_id,
                "league": league_of(split),
                "pos": split.get("position", {}).get("abbreviation", ""),
                "age": stat.get("age"),
                "qualified": pa >= 3.1 * team_games.get(team_id, 162),
                "g": stat.get("gamesPlayed"),
                "pa": pa,
                "ab": stat.get("atBats"),
                "r": stat.get("runs"),
                "h": stat.get("hits"),
                "d2": stat.get("doubles"),
                "d3": stat.get("triples"),
                "hr": stat.get("homeRuns"),
                "rbi": stat.get("rbi"),
                "sb": stat.get("stolenBases"),
                "cs": stat.get("caughtStealing"),
                "bb": stat.get("baseOnBalls"),
                "so": stat.get("strikeOuts"),
                "avg": avg,
                "obp": num(stat.get("obp")),
                "slg": slg,
                "ops": num(stat.get("ops")),
                "iso": round(slg - avg, 3) if avg is not None and slg is not None else None,
                "babip": num(stat.get("babip")),
                "bb_pct": ratio(stat.get("baseOnBalls"), pa),
                "k_pct": ratio(stat.get("strikeOuts"), pa),
                "woba": num(x.get("woba"), 3),
                "xba": num(x.get("est_ba"), 3),
                "xslg": num(x.get("est_slg"), 3),
                "xwoba": num(x.get("est_woba"), 3),
                "ev": kmh(b.get("avg_hit_speed")),
                "max_ev": kmh(b.get("max_hit_speed")),
                "la": num(b.get("avg_hit_angle"), 1),
                "sweet": num(b.get("anglesweetspotpercent"), 1),
                "hard_hit": num(b.get("ev95percent"), 1),
                "barrel": num(b.get("brl_percent"), 1),
                "sprint": round(sprint_speed * FT_TO_M, 2) if sprint_speed is not None else None,
            }
        )

    basic = ["name", "team_id", "pos", "g", "pa", "avg", "hr", "rbi", "sb", "obp", "slg", "ops"]
    discipline = ["name", "team_id", "pa", "bb", "so", "bb_pct", "k_pct", "avg", "obp", "babip"]
    power = ["name", "team_id", "hr", "d2", "slg", "iso", "ev", "max_ev", "hard_hit", "barrel"]
    statcast = ["name", "team_id", "woba", "xwoba", "xba", "xslg", "ev", "la", "sweet", "hard_hit", "barrel", "sprint"]
    columns = [
        col("name", "선수", "player", sticky=True),
        col("team_id", "팀", "team"),
        col("league", "리그", "text"),
        col("pos", "포지션", "text"),
        col("age", "나이"),
        col("g", "경기"),
        col("pa", "타석"),
        col("ab", "타수"),
        col("r", "득점", heat="high"),
        col("h", "안타", heat="high"),
        col("d2", "2루타", heat="high"),
        col("d3", "3루타"),
        col("hr", "홈런", heat="high"),
        col("rbi", "타점", heat="high"),
        col("sb", "도루", heat="high"),
        col("cs", "도루 실패", en="CS"),
        col("bb", "볼넷", heat="high"),
        col("so", "삼진", heat="low"),
        col("avg", "타율", "rate", heat="high", en="AVG"),
        col("obp", "출루율", "rate", heat="high", en="OBP"),
        col("slg", "장타율", "rate", heat="high", en="SLG"),
        col("ops", "OPS", "rate", heat="high", desc="출루율 + 장타율"),
        col("iso", "순수장타율", "rate", heat="high", desc="순수 장타율: 장타율 - 타율", en="ISO"),
        col("babip", "인플레이 타구 타율", "rate", desc="인플레이 타구의 타율", en="BABIP"),
        col("bb_pct", "볼넷율", digits=1, heat="high", desc="타석 대비 볼넷 비율", en="BB%"),
        col("k_pct", "삼진율", digits=1, heat="low", desc="타석 대비 삼진 비율", en="K%"),
        col("woba", "가중출루율", "rate", heat="high", desc="가중 출루율: 출루 방식마다 가치를 다르게 매긴 출루율", en="wOBA"),
        col("xwoba", "기대 가중출루율", "rate", heat="high", desc="타구 속도·각도로 계산한 가중출루율. 운을 걷어 낸 실력에 가깝다", en="xwOBA"),
        col("xba", "기대 타율", "rate", heat="high", desc="기대 타율: 타구 속도·각도로 계산한 타율", en="xBA"),
        col("xslg", "기대 장타율", "rate", heat="high", desc="기대 장타율", en="xSLG"),
        col("ev", "평균 타구속도(km/h)", digits=1, heat="high", en="EV"),
        col("max_ev", "최고 타구속도(km/h)", digits=1, heat="high", en="Max EV"),
        col("la", "평균 발사각(°)", digits=1, en="LA"),
        col("sweet", "스윗스팟 비율(%)", digits=1, heat="high", desc="발사각 8~32도 타구 비율", en="Sweet Spot%"),
        col("hard_hit", "하드히트 비율(%)", digits=1, heat="high", desc="타구속도 95mph(약 153km/h) 이상 타구 비율", en="Hard Hit%"),
        col("barrel", "배럴 타구 비율(%)", digits=1, heat="high", desc="타구 속도와 발사각이 이상적으로 맞아떨어진 타구의 비율. 이런 조합은 타율 .500 이상, 장타율 1.500 이상이 나온다(MLB 정의)", en="Barrel%"),
        col("sprint", "스프린트 속도(m/s)", digits=2, heat="high", desc="전력 질주 시 최고 1초 구간 평균 속도", en="Sprint Speed"),
    ]
    return {
        "title": "타자 기록",
        "season": season,
        "unit": "명",
        "note": (
            f"{season} 정규시즌 {MIN_PA}타석 이상 타자. 규정 타석은 소속팀 경기 수 × 3.1(이적 선수는 최종 소속팀 기준). "
            "색은 집계 대상 안에서의 백분위로, 빨간색일수록 좋고 파란색일수록 낮습니다. 출처: MLB Stats API, Baseball Savant."
        ),
        "defaultSort": {"key": "ops", "dir": -1},
        "filters": [
            LEAGUE_FILTER,
            TEAM_FILTER,
            {"key": "pos", "label": "포지션", "options": "auto", "all": "전체 포지션"},
            {"key": "qualified", "label": "규정 타석만", "type": "toggle", "default": True},
        ],
        "presets": [
            {"name": "기본", "columns": basic},
            {"name": "선구안", "columns": discipline},
            {"name": "파워", "columns": power},
            {"name": "스탯캐스트", "columns": statcast},
            {"name": "전체", "columns": [c["key"] for c in columns]},
        ],
        "columns": columns,
        "rows": rows,
    }


# ---------------------------------------------------------------- 투수


def build_pitchers(season: int, team_games: dict[int, int], speeds: dict[int, dict]) -> dict:
    data = get_json("stats", stats="season", group="pitching", playerPool="ALL", season=season, sportId=1, limit=3000)
    splits = [s for s in data["stats"][0]["splits"] if innings(s["stat"].get("inningsPitched", 0)) >= MIN_IP]
    common = {"year": season, "position": "", "team": ""}
    xstats = savant_csv("expected_statistics", type="pitcher", filterType="bip", min=100, **common)
    batted = savant_csv("statcast", type="pitcher", min=100, **common)

    rows = []
    for split in splits:
        stat, player_id, team_id = split["stat"], split["player"]["id"], split["team"]["id"]
        ip = innings(stat.get("inningsPitched", 0))
        games, starts = stat.get("gamesPlayed") or 0, stat.get("gamesStarted") or 0
        batters = stat.get("battersFaced")
        k_pct, bb_pct = ratio(stat.get("strikeOuts"), batters), ratio(stat.get("baseOnBalls"), batters)
        x, b, speed = xstats.get(player_id, {}), batted.get(player_id, {}), speeds.get(player_id, {})
        rows.append(
            {
                "id": player_id,
                "name": split["player"]["fullName"],
                "team_id": team_id,
                "league": league_of(split),
                "role": "선발" if games and starts >= games / 2 else "불펜",
                "age": stat.get("age"),
                "qualified": ip >= team_games.get(team_id, 162),
                "g": games,
                "gs": starts,
                "w": stat.get("wins"),
                "l": stat.get("losses"),
                "sv": stat.get("saves"),
                "hld": stat.get("holds"),
                "ip": round(ip, 3),
                "era": num(stat.get("era"), 2),
                "whip": num(stat.get("whip"), 2),
                "so": stat.get("strikeOuts"),
                "bb": stat.get("baseOnBalls"),
                "hr": stat.get("homeRuns"),
                "k9": num(stat.get("strikeoutsPer9Inn"), 2),
                "bb9": num(stat.get("walksPer9Inn"), 2),
                "hr9": num(stat.get("homeRunsPer9"), 2),
                "avg": num(stat.get("avg"), 3),
                "k_pct": k_pct,
                "bb_pct": bb_pct,
                "k_bb": round(k_pct - bb_pct, 1) if k_pct is not None and bb_pct is not None else None,
                "xera": num(x.get("xera"), 2),
                "xwoba": num(x.get("est_woba"), 3),
                "ev": kmh(b.get("avg_hit_speed")),
                "hard_hit": num(b.get("ev95percent"), 1),
                "barrel": num(b.get("brl_percent"), 1),
                "fb_velo": kmh(speed.get("ff_avg_speed") or speed.get("si_avg_speed")),
            }
        )

    basic = ["name", "team_id", "role", "g", "gs", "w", "l", "sv", "ip", "era", "whip", "so"]
    stuff = ["name", "team_id", "role", "ip", "fb_velo", "k9", "bb9", "k_pct", "bb_pct", "k_bb"]
    contact = ["name", "team_id", "role", "ip", "avg", "hr9", "xera", "xwoba", "ev", "hard_hit", "barrel"]
    columns = [
        col("name", "선수", "player", sticky=True),
        col("team_id", "팀", "team"),
        col("league", "리그", "text"),
        col("role", "역할", "text"),
        col("age", "나이"),
        col("g", "경기"),
        col("gs", "선발"),
        col("w", "승", heat="high"),
        col("l", "패"),
        col("sv", "세이브"),
        col("hld", "홀드"),
        col("ip", "이닝", "ip"),
        col("era", "평균자책점", digits=2, heat="low", desc="평균자책점: 9이닝당 자책점", en="ERA"),
        col("whip", "이닝당 출루허용", digits=2, heat="low", desc="이닝당 출루 허용(볼넷 + 안타)", en="WHIP"),
        col("so", "탈삼진", heat="high"),
        col("bb", "볼넷", heat="low"),
        col("hr", "피홈런", heat="low"),
        col("k9", "9이닝당 탈삼진", digits=2, heat="high", desc="9이닝당 탈삼진", en="K/9"),
        col("bb9", "9이닝당 볼넷", digits=2, heat="low", desc="9이닝당 볼넷", en="BB/9"),
        col("hr9", "9이닝당 피홈런", digits=2, heat="low", desc="9이닝당 피홈런", en="HR/9"),
        col("avg", "피안타율", "rate", heat="low"),
        col("k_pct", "삼진율", digits=1, heat="high", desc="상대 타자 대비 삼진 비율", en="K%"),
        col("bb_pct", "볼넷율", digits=1, heat="low", desc="상대 타자 대비 볼넷 비율", en="BB%"),
        col("k_bb", "삼진율-볼넷율", digits=1, heat="high", desc="삼진% - 볼넷%", en="K-BB%"),
        col("xera", "기대 평균자책점", digits=2, heat="low", desc="기대 평균자책점: 허용한 타구 품질과 삼진·볼넷으로 계산", en="xERA"),
        col("xwoba", "허용 기대 가중출루율", "rate", heat="low", desc="허용한 기대 wOBA", en="xwOBA against"),
        col("ev", "허용 타구속도(km/h)", digits=1, heat="low", en="EV against"),
        col("hard_hit", "허용 하드히트 비율(%)", digits=1, heat="low", en="Hard Hit% against"),
        col("barrel", "허용 배럴 타구 비율(%)", digits=1, heat="low", en="Barrel% against"),
        col("fb_velo", "직구 구속(km/h)", digits=1, heat="high", desc="포심 평균 구속. 포심이 없으면 싱커"),
    ]
    return {
        "title": "투수 기록",
        "season": season,
        "unit": "명",
        "note": (
            f"{season} 정규시즌 {MIN_IP}이닝 이상 투수. 규정 이닝은 소속팀 경기 수 × 1(이적 선수는 최종 소속팀 기준). "
            "역할은 등판의 절반 이상을 선발로 나왔으면 선발. 색은 집계 대상 안에서의 백분위입니다. 출처: MLB Stats API, Baseball Savant."
        ),
        "defaultSort": {"key": "era", "dir": 1},
        "filters": [
            LEAGUE_FILTER,
            TEAM_FILTER,
            {"key": "role", "label": "역할", "options": [["선발", "선발"], ["불펜", "불펜"]], "all": "전체 역할"},
            {"key": "qualified", "label": "규정 이닝만", "type": "toggle", "default": True},
        ],
        "presets": [
            {"name": "기본", "columns": basic},
            {"name": "구위", "columns": stuff},
            {"name": "피안타 품질", "columns": contact},
            {"name": "전체", "columns": [c["key"] for c in columns]},
        ],
        "columns": columns,
        "rows": rows,
    }


# ---------------------------------------------------------------- 구종


def build_arsenal(season: int, pitchers: dict, speeds: dict[int, dict]) -> dict:
    pool = {row["id"]: row for row in pitchers["rows"]}
    records = savant_rows(
        "pitch-arsenal-stats", type="pitcher", pitchType="", year=season, team="", min=MIN_ARSENAL_PITCHES
    )
    rows = []
    for record in records:
        player_id = int(record["player_id"])
        pitcher = pool.get(player_id)
        if not pitcher:
            continue
        code = record["pitch_type"]
        speed_key = PITCH_SPEED_KEY.get(code)
        rows.append(
            {
                "id": player_id,
                "name": pitcher["name"],
                "team_id": pitcher["team_id"],
                "league": pitcher["league"],
                "pitch": PITCH_KO.get(record["pitch_name"], record["pitch_name"]),
                "pitch_code": code,
                "pitches": int(num(record["pitches"]) or 0),
                "usage": num(record["pitch_usage"], 1),
                "velo": kmh(speeds.get(player_id, {}).get(f"{speed_key}_avg_speed")) if speed_key else None,
                "whiff": num(record["whiff_percent"], 1),
                "k_pct": num(record["k_percent"], 1),
                "put_away": num(record["put_away"], 1),
                "ba": num(record["ba"], 3),
                "woba": num(record["woba"], 3),
                "xwoba": num(record["est_woba"], 3),
                "hard_hit": num(record["hard_hit_percent"], 1),
                "rv": num(record["run_value"]),
                "rv100": num(record["run_value_per_100"], 1),
            }
        )

    basic = ["name", "team_id", "pitch", "pitches", "usage", "velo", "whiff", "put_away", "rv100"]
    results = ["name", "team_id", "pitch", "pitches", "ba", "woba", "xwoba", "hard_hit", "k_pct", "rv"]
    columns = [
        col("name", "투수", "player", sticky=True),
        col("team_id", "팀", "team"),
        col("league", "리그", "text"),
        col("pitch", "구종", "text"),
        col("pitches", "투구 수"),
        col("usage", "구사율(%)", digits=1),
        col("velo", "평균 구속(km/h)", digits=1),
        col("whiff", "헛스윙률(%)", digits=1, heat="high", desc="스윙 중 헛스윙 비율"),
        col("put_away", "결정구 삼진 비율(%)", digits=1, heat="high", desc="2스트라이크에서 던진 공 중 삼진으로 끝난 비율", en="Put Away%"),
        col("k_pct", "삼진율(%)", digits=1, heat="high", desc="이 구종으로 끝난 타석 중 삼진 비율", en="K%"),
        col("ba", "피안타율", "rate", heat="low"),
        col("woba", "허용 가중출루율", "rate", heat="low", en="wOBA against"),
        col("xwoba", "허용 기대 가중출루율", "rate", heat="low", en="xwOBA against"),
        col("hard_hit", "허용 하드히트 비율(%)", digits=1, heat="low", en="Hard Hit% against"),
        col("rv", "구종가치", digits=0, heat="high", desc="이 구종이 상대 득점 기대치를 얼마나 낮췄는지 합한 값(런 밸류). 클수록 투수에게 유리하다", en="Run Value"),
        col("rv100", "100구당 구종가치", digits=1, heat="high", desc="구종가치를 100구 기준으로 환산한 값", en="RV/100"),
    ]
    return {
        "title": "구종 기록",
        "season": season,
        "unit": "개",
        "note": (
            f"{season} 정규시즌 {MIN_IP}이닝 이상 투수의 구종 중 {MIN_ARSENAL_PITCHES}구 이상 던진 구종. "
            "구종가치가 클수록 투수에게 유리합니다. 색은 집계 대상 안에서의 백분위입니다. 출처: Baseball Savant."
        ),
        "defaultSort": {"key": "rv100", "dir": -1},
        "filters": [
            {"key": "pitch", "label": "구종", "options": "auto", "all": "전체 구종"},
            LEAGUE_FILTER,
            TEAM_FILTER,
            {"key": "min_pitches", "field": "pitches", "label": "최소 투구 수", "type": "min", "unit": "구", "options": [50, 100, 200, 300, 500], "default": 200},
        ],
        "presets": [
            {"name": "기본", "columns": basic},
            {"name": "결과", "columns": results},
            {"name": "전체", "columns": [c["key"] for c in columns]},
        ],
        "columns": columns,
        "rows": rows,
    }


# ---------------------------------------------------------------- 일정·포스트시즌

SCHEDULE_PAST_DAYS = 7  # 일정 화면에 싣는 지난 경기 일수
SCHEDULE_FUTURE_DAYS = 14  # 일정 화면에 싣는 앞으로의 일수
GAME_TYPES = "R,F,D,L,W"  # 정규시즌, 와일드카드, 디비전 시리즈, 챔피언십 시리즈, 월드시리즈
POSTSEASON_TYPES = "F,D,L,W"
ROUND_ORDER = {"F": 0, "D": 1, "L": 2, "W": 3}
# 연기·취소 사유. 아는 것만 한국어로 옮기고, 모르는 사유는 표시하지 않는다.
REASON_KO = {
    "Rain": "우천",
    "Snow": "눈",
    "Cold": "추위",
    "Fog": "안개",
    "Wind": "강풍",
    "Lightning": "낙뢰",
    "Darkness": "일몰",
    "Power Outage": "정전",
    "Wet Grounds": "그라운드 사정",
}


def schedule_games(**params) -> list[dict]:
    data = get_json("schedule", sportId=1, hydrate="probablePitcher,decisions", **params)
    return [game for day in data.get("dates", []) for game in day.get("games", [])]


def game_status(game: dict) -> tuple[str, str]:
    """경기 상태를 scheduled / live / final / postponed / suspended / cancelled 로 줄인다."""
    status = game["status"]
    detail = status.get("detailedState", "")
    reason = REASON_KO.get(status.get("reason", ""), "")
    if detail.startswith("Postponed"):
        return "postponed", reason
    if detail.startswith("Cancelled"):
        return "cancelled", reason
    if detail.startswith("Suspended"):
        return "suspended", reason
    state = status.get("abstractGameState")
    if state == "Final":
        return "final", ""
    if state == "Live":
        return "live", ""
    return "scheduled", ""


def person(ref: dict | None) -> dict | None:
    return {"id": ref["id"], "name": ref["fullName"]} if ref else None


def game_side(side: dict, status: str) -> dict:
    team = side["team"]
    row: dict = {"id": team["id"] if team["id"] in TEAMS else None}
    if row["id"] is None:
        # 아직 정해지지 않은 팀(예: 챔피언십 시리즈 승자). 이름 대신 자리표시 이름이 온다.
        row["tbd"] = team.get("name") or "미정"
    if status in ("final", "live", "suspended") and "score" in side:
        row["score"] = side["score"]
    if status in ("scheduled", "live", "postponed") and side.get("probablePitcher"):
        row["sp"] = person(side["probablePitcher"])
    return row


def game_row(game: dict) -> dict:
    status, reason = game_status(game)
    row = {
        "id": game["gamePk"],
        "t": game["gameDate"],
        "type": game["gameType"],
        "status": status,
        "away": game_side(game["teams"]["away"], status),
        "home": game_side(game["teams"]["home"], status),
    }
    if reason:
        row["reason"] = reason
    if game.get("doubleHeader") in ("Y", "S"):
        row["dh"] = game.get("gameNumber", 1)
    if game["gameType"] in ROUND_ORDER:
        row["no"] = game.get("seriesGameNumber")
        row["of"] = game.get("gamesInSeries")
        league = (game.get("seriesDescription") or "")[:2]
        if league in ("AL", "NL"):
            row["lg"] = league
        if game.get("ifNecessary") == "Y":
            row["ifn"] = True
    decisions = game.get("decisions") if status == "final" else None
    if decisions:
        found = {key: person(decisions.get(name)) for key, name in (("w", "winner"), ("l", "loser"), ("sv", "save"))}
        row["dec"] = {key: value for key, value in found.items() if value}
    return row


def side_key(side: dict):
    """팀 구분값. 아직 정해지지 않은 팀은 자리표시 이름으로 구분한다."""
    team = side["team"]
    return team["id"] if team["id"] in TEAMS else team.get("name")


def slot_key(slot: dict):
    return slot["id"] if slot["id"] is not None else slot["tbd"]


def series_key(game: dict) -> tuple:
    letter = re.search(r"'([A-Z])'", game.get("description") or "")
    return (game["gameType"], game.get("seriesDescription"), letter.group(1) if letter else "")


def build_series(raw: list[dict]) -> list[dict]:
    """포스트시즌 경기들을 시리즈별로 묶고, 시리즈 전적을 경기 결과에서 직접 센다."""
    groups: dict[tuple, list[dict]] = {}
    for game in raw:
        # 연기·취소된 경기는 다시 편성된 경기가 따로 있으므로 시리즈에서는 뺀다.
        if game_status(game)[0] in ("postponed", "cancelled"):
            continue
        groups.setdefault(series_key(game), []).append(game)

    series = []
    for games in groups.values():
        games.sort(key=lambda g: (g.get("seriesGameNumber") or 0, g["gameDate"]))
        first = games[0]
        length = first.get("gamesInSeries") or 7
        need = length // 2 + 1
        # 1차전 홈팀이 홈 어드밴티지를 가진 팀이다. 그 팀을 앞에 둔다.
        slots = [game_side(first["teams"]["home"], "scheduled"), game_side(first["teams"]["away"], "scheduled")]
        wins = [0, 0]
        for game in games:
            if game_status(game)[0] != "final":
                continue
            away, home = game["teams"]["away"], game["teams"]["home"]
            if away.get("score") is None or home.get("score") is None or away["score"] == home["score"]:
                continue
            winner = away if away["score"] > home["score"] else home
            for index, slot in enumerate(slots):
                if side_key(winner) == slot_key(slot):
                    wins[index] += 1
        decided = max(wins) >= need
        rows = [game_row(game) for game in games if not (decided and game_status(game)[0] == "scheduled")]
        entry = {
            "round": first["gameType"],
            "length": length,
            "teams": [{**slot, "wins": wins[index]} for index, slot in enumerate(slots)],
            "winner": slots[wins.index(max(wins))].get("id") if decided else None,
            "games": rows,
        }
        league = (first.get("seriesDescription") or "")[:2]
        if league in ("AL", "NL"):
            entry["league"] = league
        series.append(entry)
    series.sort(key=lambda s: (ROUND_ORDER[s["round"]], s.get("league", ""), s["games"][0]["t"]))
    return series


def to_float(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def postseason_team_stats(season: int) -> dict[str, dict]:
    """포스트시즌에 나온 팀들의 팀 전체 타격·투구 합계(경기 비교 화면용). 포스트시즌 경기가 없으면 비어 있다."""
    stats: dict[int, dict] = {}
    for group, fields in (
        ("hitting", {"g": "gamesPlayed", "avg": "avg", "obp": "obp", "slg": "slg", "ops": "ops", "hr": "homeRuns", "r": "runs"}),
        ("pitching", {"era": "era", "whip": "whip"}),
    ):
        data = get_json("teams/stats", season=season, sportIds=1, stats="season", group=group, gameType="P")
        for split in (data.get("stats") or [{}])[0].get("splits", []):
            team_id = split["team"]["id"]
            if team_id not in TEAMS:
                continue
            row = stats.setdefault(team_id, {})
            for key, source in fields.items():
                value = to_float(split["stat"].get(source))
                if value is not None:
                    row[key] = int(value) if key in ("g", "hr", "r") else value
    return {str(team_id): row for team_id, row in sorted(stats.items())}


def build_schedule(season: int) -> tuple[dict, dict]:
    # 미국 날짜 기준 오늘. MLB 경기 날짜는 미국 현지 날짜다.
    today = datetime.now(timezone(timedelta(hours=-8))).date()
    postseason_raw = schedule_games(season=season, gameTypes=POSTSEASON_TYPES)

    def window(anchor: date) -> list[dict]:
        return schedule_games(
            startDate=(anchor - timedelta(days=SCHEDULE_PAST_DAYS)).isoformat(),
            endDate=(anchor + timedelta(days=SCHEDULE_FUTURE_DAYS)).isoformat(),
            gameTypes=GAME_TYPES,
        )

    anchor = today
    games = window(anchor)
    if not games and postseason_raw:
        # 비시즌: 가장 최근 시즌의 마지막 경기 주변을 보여 준다.
        anchor = date.fromisoformat(max(g["officialDate"] for g in postseason_raw))
        games = window(anchor)
    rows = sorted((game_row(g) for g in games), key=lambda r: (r["t"], r["id"]))
    schedule = {
        "season": season,
        "anchor": anchor.isoformat(),
        "from": (anchor - timedelta(days=SCHEDULE_PAST_DAYS)).isoformat(),
        "to": (anchor + timedelta(days=SCHEDULE_FUTURE_DAYS)).isoformat(),
        "games": rows,
    }
    postseason = {"season": season, "series": build_series(postseason_raw), "team_stats": postseason_team_stats(season)}
    return schedule, postseason


# ---------------------------------------------------------------- 저장


def write_json(name: str, payload: dict) -> None:
    path = DATA_DIR / name
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def pick_season(requested: int | None) -> int:
    """올해 정규시즌 경기가 아직 없으면(겨울~개막 전) 지난 시즌 데이터를 쓴다."""
    if requested:
        return requested
    year = datetime.now(KST).year
    played = sum(team["wins"] + team["losses"] for team in standings(year))
    return year if played else year - 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--season", type=int, help="시즌 연도. 생략하면 자동 선택")
    args = parser.parse_args()

    try:
        season = pick_season(args.season)
        teams, team_games = build_teams(season)
        if len(teams) != 30:
            raise RuntimeError(f"팀 수가 30이 아닙니다: {len(teams)}")
        set_thresholds(sum(team_games.values()) / len(team_games))
        speeds = savant_csv("pitch-arsenals", id_key="pitcher", year=season, min=MIN_ARSENAL_PITCHES, type="avg_speed", hand="")
        hitters = build_hitters(season, team_games)
        pitchers = build_pitchers(season, team_games, speeds)
        arsenal = build_arsenal(season, pitchers, speeds)
        schedule, postseason = build_schedule(season)
        if not hitters["rows"] or not pitchers["rows"] or not arsenal["rows"]:
            raise RuntimeError("집계 결과가 비어 있습니다. 기존 데이터를 유지합니다.")
    except (RuntimeError, KeyError, IndexError, ValueError) as error:
        print(f"수집 실패: {error}", file=sys.stderr)
        return 1

    now = datetime.now(timezone.utc)
    updated_at = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    today = now.astimezone(KST).date().isoformat()
    datasets = {
        "teams.json": {"season": season, "teams": teams},
        "team-stats.json": team_stats_table(season, teams),
        "hitters.json": hitters,
        "pitchers.json": pitchers,
        "arsenal.json": arsenal,
        "schedule.json": schedule,
        "postseason.json": postseason,
    }
    # 모두 성공했을 때만 덮어쓴다.
    for name, payload in datasets.items():
        payload["updated"] = today
        payload["updated_at"] = updated_at
        write_json(name, payload)
    write_json(
        "meta.json",
        {
            "updated": today,
            "updated_at": updated_at,
            "season": season,
            "min_pa": MIN_PA,
            "min_ip": MIN_IP,
            "sources": ["MLB Stats API", "Baseball Savant"],
        },
    )
    for name, payload in datasets.items():
        size = len(payload.get("rows") or payload.get("teams") or payload.get("games") or payload.get("series") or [])
        print(f"{name}: {size}행")
    return 0


if __name__ == "__main__":
    sys.exit(main())
