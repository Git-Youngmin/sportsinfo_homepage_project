// 페이지별 화면. <body data-page="...">에 맞는 함수를 실행한다.

import { loadJson, loadTeams, el, formatValue, formatKst, colTip, stampPage, teamBadge, teamLogo, avatar, makePercentile, scaleColor, isNum, PITCH_COLORS, showError, OFFICIAL_IMAGES, store, kstDateKey, kstDateLabel, kstTime } from "./common.js";
import { createTable } from "./table.js";

const params = new URLSearchParams(location.search);
const columnOf = (data, key) => data.columns.find((col) => col.key === key);
const fmt = (data, key, row) => formatValue(columnOf(data, key), row[key]);
const signed = (n) => (n > 0 ? `+${n}` : String(n));

// MLB 순위표의 확정 표시(알파벳)를 알아보기 쉬운 한국어 표시로 바꾼다.
const CLINCH_INFO = {
  z: { short: "최고 승률", full: "리그 최고 승률 확정", legend: "소속 리그에서 승률 1위 확정" },
  y: { short: "지구 우승", full: "지구 우승 확정", legend: "지구 1위 확정" },
  x: { short: "PS 진출", full: "포스트시즌 진출 확정", legend: "포스트시즌 진출 확정" },
  w: { short: "와일드카드", full: "와일드카드로 포스트시즌 진출 확정", legend: "와일드카드로 포스트시즌 진출 확정" },
  e: { short: "탈락", full: "포스트시즌 진출 탈락", legend: "포스트시즌 진출 불가 확정" },
};
const CLINCH = Object.fromEntries(Object.entries(CLINCH_INFO).map(([key, info]) => [key, info.full]));

// ---------------------------------------------------------------- 공통 조각

function tiles(items) {
  return el(
    "div",
    { class: "tiles" },
    items.map(([label, value, sub]) =>
      el("div", { class: "tile" }, el("span", { class: "tile-label" }, label), el("strong", { class: "tile-value" }, value), sub ? el("span", { class: "tile-sub" }, sub) : null)
    )
  );
}

function changeTag(change) {
  if (!change) return el("span", { class: "change", title: "변동 없음" }, "-");
  return change > 0
    ? el("span", { class: "change up", title: `${change}계단 상승` }, `▲${change}`)
    : el("span", { class: "change down", title: `${-change}계단 하락` }, `▼${-change}`);
}

function clinchPill(key) {
  const info = CLINCH_INFO[key];
  return info ? el("span", { class: `clinch c-${key}`, title: info.full }, info.short) : null;
}

function clinchTag(team) {
  return team.clinch ? clinchPill(team.clinch) : null;
}

function diffBar(diff, maxAbs) {
  const width = maxAbs ? (Math.abs(diff) / maxAbs) * 50 : 0;
  return el(
    "span",
    { class: "diff" },
    el("span", { class: "diff-track", "aria-hidden": "true" }, el("span", { class: `diff-fill ${diff >= 0 ? "pos" : "neg"}`, style: { width: `${width}%` } })),
    el("span", { class: "diff-num" }, signed(diff))
  );
}

function sortedBy(rows, key, lowerIsBetter) {
  return rows.filter((row) => isNum(row[key])).sort((a, b) => (lowerIsBetter ? a[key] - b[key] : b[key] - a[key]));
}

function leaderCard(title, data, key, rows, teams, href, count = 5) {
  const col = columnOf(data, key);
  const list = sortedBy(rows, key, col.heat === "low").slice(0, count);
  return el(
    "article",
    { class: "card leader" },
    el("header", { class: "card-head" }, el("h3", {}, title, col.en ? el("small", { class: "en" }, ` ${col.en}`) : null), href ? el("a", { class: "more-link", href }, "전체 보기") : null),
    el(
      "ol",
      { class: "leader-list" },
      list.map((row, i) => {
        const team = teams.get(row.team_id);
        return el(
          "li",
          {},
          el("span", { class: "rank" }, i + 1),
          avatar(row.name, team, "sm", row.id),
          el("span", { class: "who" }, el("a", { href: `player.html?id=${row.id}` }, row.name), teamBadge(team, { name: "short" })),
          el("span", { class: "value" }, formatValue(col, row[key]))
        );
      })
    )
  );
}

function powerList(teamsList, limit = 30) {
  const scores = teamsList.map((team) => team.power_score);
  const min = Math.min(...scores);
  const max = Math.max(...scores);
  return el(
    "ol",
    { class: "power-list" },
    [...teamsList]
      .sort((a, b) => a.power_rank - b.power_rank)
      .slice(0, limit)
      .map((team) =>
        el(
          "li",
          {},
          el("span", { class: "rank" }, team.power_rank),
          changeTag(team.power_change),
          teamBadge(team, { name: "short", link: true }),
          el(
            "span",
            { class: "bar", "aria-hidden": "true" },
            el("span", { class: "fill", style: { width: `${20 + ((team.power_score - min) / (max - min || 1)) * 80}%`, background: team.color } })
          ),
          el("span", { class: "value" }, team.power_score.toFixed(1)),
          el("span", { class: "record" }, `${team.w}-${team.l}`)
        )
      )
  );
}

function tableOptionsFromUrl(data) {
  const aliases = { team: "team_id" };
  const initial = {};
  for (const [name, value] of params) {
    const key = aliases[name] || name;
    const filter = (data.filters || []).find((f) => f.key === key);
    if (filter) initial[key] = filter.type === "toggle" ? value === "1" || value === "true" : value;
  }
  // 팀을 고르면 규정 미달 선수까지 보여 준다.
  if (initial.team_id && !("qualified" in initial) && data.filters?.some((f) => f.key === "qualified")) initial.qualified = false;

  const sortKey = params.get("sort");
  const sortCol = sortKey && columnOf(data, sortKey);
  return {
    initial,
    preset: params.get("view") || undefined,
    sortKey: sortCol ? sortKey : undefined,
    dir: sortCol ? (sortCol.heat === "low" ? 1 : -1) : undefined,
  };
}

// ---------------------------------------------------------------- 표 페이지 (타자·투수·구종 등)

async function tablePage() {
  const { byId } = await loadTeams();
  const roots = [...document.querySelectorAll("[data-table]")];
  await Promise.all(
    roots.map(async (root) => {
      try {
        const data = await loadJson(root.dataset.table);
        createTable(root, data, byId, { ...tableOptionsFromUrl(data), limit: Number(root.dataset.limit) || 0 });
      } catch (error) {
        showError(root, error);
      }
    })
  );
}

// ---------------------------------------------------------------- 홈

async function homePage() {
  const [teamsData, hitters, pitchers, arsenal] = await Promise.all([
    loadTeams(),
    loadJson("data/hitters.json"),
    loadJson("data/pitchers.json"),
    loadJson("data/arsenal.json"),
  ]);
  const teams = teamsData.byId;
  document.querySelector("[data-updated]").textContent = `${teamsData.season} 정규시즌 · 마지막 갱신 ${formatKst(teamsData.updated_at) || teamsData.updated}`;

  const qualifiedHitters = hitters.rows.filter((row) => row.qualified);
  const qualifiedPitchers = pitchers.rows.filter((row) => row.qualified);

  document.querySelector("#hitter-leaders").replaceChildren(
    leaderCard("OPS", hitters, "ops", qualifiedHitters, teams, "hitters.html?sort=ops"),
    leaderCard("홈런", hitters, "hr", qualifiedHitters, teams, "hitters.html?sort=hr"),
    leaderCard("타율", hitters, "avg", qualifiedHitters, teams, "hitters.html?sort=avg"),
    leaderCard("도루", hitters, "sb", qualifiedHitters, teams, "hitters.html?sort=sb"),
    leaderCard("기대 가중출루율", hitters, "xwoba", qualifiedHitters, teams, "hitters.html?view=스탯캐스트&sort=xwoba"),
    leaderCard("배럴 타구 비율", hitters, "barrel", qualifiedHitters, teams, "hitters.html?view=스탯캐스트&sort=barrel")
  );
  document.querySelector("#pitcher-leaders").replaceChildren(
    leaderCard("평균자책점", pitchers, "era", qualifiedPitchers, teams, "pitchers.html?sort=era"),
    leaderCard("탈삼진", pitchers, "so", qualifiedPitchers, teams, "pitchers.html?sort=so"),
    leaderCard("이닝당 출루허용", pitchers, "whip", qualifiedPitchers, teams, "pitchers.html?sort=whip"),
    leaderCard("삼진율-볼넷율", pitchers, "k_bb", qualifiedPitchers, teams, "pitchers.html?view=구위&sort=k_bb"),
    leaderCard("직구 구속", pitchers, "fb_velo", qualifiedPitchers, teams, "pitchers.html?view=구위&sort=fb_velo"),
    leaderCard("기대 평균자책점", pitchers, "xera", qualifiedPitchers, teams, "pitchers.html?view=피안타 품질&sort=xera")
  );

  document.querySelector("#power-top").replaceChildren(powerList(teamsData.teams, 10));

  const topPitches = sortedBy(arsenal.rows.filter((row) => row.pitches >= 200), "rv100").slice(0, 6);
  document.querySelector("#pitch-top").replaceChildren(
    el(
      "ol",
      { class: "leader-list pitches" },
      topPitches.map((row, i) =>
        el(
          "li",
          {},
          el("span", { class: "rank" }, i + 1),
          el("span", { class: "pitch-chip", style: { background: PITCH_COLORS[row.pitch_code] || "#888" } }, row.pitch),
          el("span", { class: "who" }, el("a", { href: `player.html?id=${row.id}` }, row.name), teamBadge(teams.get(row.team_id), { name: "short" })),
          el("span", { class: "value" }, fmt(arsenal, "rv100", row), el("small", {}, ` 헛스윙 ${fmt(arsenal, "whiff", row)}%`))
        )
      )
    )
  );

  document.querySelector("#division-leaders").replaceChildren(
    ...teamsData.teams
      .filter((team) => team.div_rank === 1)
      .map((team) =>
        el(
          "a",
          { class: "mini-team", href: `team.html?id=${team.id}`, style: { borderTopColor: team.color } },
          el("span", { class: "muted" }, team.division),
          teamBadge(team, { name: true }),
          el("span", { class: "record" }, `${team.w}승 ${team.l}패 · 득실 ${signed(team.diff)}`)
        )
      )
  );
}

// ---------------------------------------------------------------- 순위

async function standingsPage() {
  const data = await loadTeams();
  const view = document.querySelector("#standings-view");
  const tabs = [...document.querySelectorAll("[data-view]")];
  const renderers = { division: divisionView, league: leagueView, power: powerView };

  const show = (name) => {
    const key = renderers[name] ? name : "division";
    tabs.forEach((tab) => tab.setAttribute("aria-selected", String(tab.dataset.view === key)));
    view.replaceChildren();
    renderers[key](view, data);
    history.replaceState(null, "", `#${key}`);
  };
  tabs.forEach((tab) => tab.addEventListener("click", () => show(tab.dataset.view)));
  show(location.hash.slice(1));
}

function divisionView(view, data) {
  const maxAbs = Math.max(...data.teams.map((team) => Math.abs(team.diff)));
  const divisions = [...new Set(data.teams.map((team) => team.division))];
  view.append(
    el(
      "div",
      { class: "divisions" },
      divisions.map((division) =>
        el(
          "section",
          { class: "card" },
          el("h3", {}, division),
          el(
            "div",
            { class: "table-wrap plain" },
            el(
              "table",
              { class: "standings" },
              el(
                "thead",
                {},
                el(
                  "tr",
                  {},
                  ["팀", "승", "패", "승률", "게임차", "최근 10", "연속", "득실차"].map((label, i) => el("th", { scope: "col", class: i > 0 && i < 5 ? "num" : null }, label))
                )
              ),
              el(
                "tbody",
                {},
                data.teams
                  .filter((team) => team.division === division)
                  .sort((a, b) => a.div_rank - b.div_rank)
                  .map((team) =>
                    el(
                      "tr",
                      {},
                      el("td", {}, el("span", { class: "team-line" }, teamBadge(team, { name: "short", link: true }), clinchTag(team))),
                      el("td", { class: "num" }, team.w),
                      el("td", { class: "num" }, team.l),
                      el("td", { class: "num" }, formatValue({ type: "rate" }, team.pct)),
                      el("td", { class: "num" }, team.gb),
                      el("td", {}, team.last10),
                      el("td", {}, team.streak),
                      el("td", {}, diffBar(team.diff, maxAbs))
                    )
                  )
              )
            )
          )
        )
      )
    ),
    el(
      "p",
      { class: "meta note legend" },
      ...["z", "y", "w", "x", "e"].flatMap((key, i) => [i ? "   " : null, clinchPill(key), ` ${CLINCH_INFO[key].legend}`]),
      "  (해당하는 팀에만 표시됩니다. 표시에 마우스를 올리면 설명이 나옵니다.)"
    )
  );
}

function leagueView(view, data) {
  const root = el("div");
  view.append(root);
  const table = {
    title: "리그 순위",
    unit: "팀",
    updated: data.updated,
    updated_at: data.updated_at,
    note: "피타고리안 승률은 득점과 실점으로 계산한 기대 승률입니다(지수 1.83).",
    defaultSort: { key: "pct", dir: -1 },
    filters: [{ key: "league", label: "리그", options: [["AL", "아메리칸리그"], ["NL", "내셔널리그"]], all: "전체 리그" }],
    columns: [
      { key: "team_id", label: "팀", type: "team", sticky: true },
      { key: "league", label: "리그", type: "text" },
      { key: "division", label: "지구", type: "text" },
      { key: "w", label: "승", type: "number" },
      { key: "l", label: "패", type: "number" },
      { key: "pct", label: "승률", type: "rate", heat: "high" },
      { key: "gb", label: "지구 게임차", type: "text" },
      { key: "wcgb", label: "와일드카드 게임차", type: "text" },
      { key: "home", label: "홈", type: "text" },
      { key: "away", label: "원정", type: "text" },
      { key: "last10", label: "최근 10", type: "text" },
      { key: "streak", label: "연속", type: "text" },
      { key: "rs", label: "득점", type: "number", heat: "high" },
      { key: "ra", label: "실점", type: "number", heat: "low" },
      { key: "diff", label: "득실차", type: "signed", heat: "high" },
      { key: "pyth", label: "피타고리안 승률", type: "rate", heat: "high", desc: "득점과 실점으로 계산한 기대 승률" },
    ],
    rows: data.teams.map((team) => ({ ...team, team_id: team.id })),
  };
  createTable(root, table, data.byId, { persist: false, search: false, initial: { league: params.get("league") || "" } });
}

function powerView(view, data) {
  view.append(
    el(
      "p",
      { class: "lead" },
      "StatsLab이 직접 계산한 순위입니다. 점수는 승률과 피타고리안 승률(득점·실점으로 계산한 기대 승률)의 평균이며, MLB 공식 파워랭킹이 아닙니다. 변동은 7일 전 대비입니다."
    ),
    el("section", { class: "card" }, powerList(data.teams))
  );
}

// ---------------------------------------------------------------- 팀 목록

async function teamsPage() {
  const data = await loadTeams();
  const divisions = [...new Set(data.teams.map((team) => team.division))];
  document.querySelector("#team-grid").replaceChildren(
    ...divisions.map((division) =>
      el(
        "section",
        { class: "division-group" },
        el("h2", {}, division),
        el(
          "div",
          { class: "team-cards" },
          data.teams
            .filter((team) => team.division === division)
            .sort((a, b) => a.div_rank - b.div_rank)
            .map((team) =>
              el(
                "a",
                { class: "team-card", href: `team.html?id=${team.id}`, style: { borderTopColor: team.color } },
                el("span", { class: "team-card-head" }, teamBadge(team, { size: "lg" }), el("strong", {}, team.name), clinchTag(team)),
                el("span", { class: "record" }, `${team.w}승 ${team.l}패 · 지구 ${team.div_rank}위`),
                el(
                  "span",
                  { class: "team-card-stats" },
                  el("span", {}, "득실 ", el("b", {}, signed(team.diff))),
                  el("span", {}, "OPS ", el("b", {}, formatValue({ type: "rate" }, team.ops))),
                  el("span", {}, "평균자책점 ", el("b", {}, formatValue({ type: "number", digits: 2 }, team.era)))
                )
              )
            )
        )
      )
    )
  );
  await tablePage();
}

// ---------------------------------------------------------------- 팀 상세

async function teamPage() {
  const id = Number(params.get("id"));
  const [teamsData, hitters, pitchers, arsenal] = await Promise.all([
    loadTeams(),
    loadJson("data/hitters.json"),
    loadJson("data/pitchers.json"),
    loadJson("data/arsenal.json"),
  ]);
  const team = teamsData.byId.get(id);
  if (!team) throw new Error("팀을 찾을 수 없습니다. 팀 목록에서 다시 골라 주세요.");
  document.title = `${team.name} · StatsLab`;

  const all = teamsData.teams;
  const rankOf = (key, lowerIsBetter = false) => 1 + all.filter((t) => (lowerIsBetter ? t[key] < team[key] : t[key] > team[key])).length;

  document.querySelector("#team-head").replaceChildren(
    el(
      "div",
      { class: "team-head", style: { background: team.color, color: team.text } },
      OFFICIAL_IMAGES
        ? el("span", { class: "logo-tile" }, teamLogo(team, { size: "xl", dark: false }))
        : el("span", { class: "badge xl", style: { borderColor: team.text, color: team.text } }, team.abbr),
      el(
        "div",
        {},
        el("p", { class: "team-head-sub" }, `${team.league === "AL" ? "아메리칸리그" : "내셔널리그"} · ${team.division}`),
        el("h1", {}, team.name),
        el(
          "p",
          { class: "team-head-chips" },
          el("span", {}, `${team.w}승 ${team.l}패`),
          el("span", {}, `지구 ${team.div_rank}위`),
          el("span", {}, `리그 ${team.league_rank}위`),
          el("span", {}, `파워랭킹 ${team.power_rank}위`),
          team.clinch ? el("span", {}, CLINCH[team.clinch] || team.clinch) : null
        )
      )
    )
  );

  document.querySelector("#team-tiles").replaceChildren(
    tiles([
      ["승률", formatValue({ type: "rate" }, team.pct), `${team.w}승 ${team.l}패`],
      ["득점", team.rs, `30팀 중 ${rankOf("rs")}위`],
      ["실점", team.ra, `적은 순 ${rankOf("ra", true)}위`],
      ["득실차", signed(team.diff), `피타고리안 승률 ${formatValue({ type: "rate" }, team.pyth)}`],
      ["팀 OPS", formatValue({ type: "rate" }, team.ops), `30팀 중 ${rankOf("ops")}위`],
      ["팀 평균자책점", formatValue({ type: "number", digits: 2 }, team.era), `30팀 중 ${rankOf("era", true)}위`],
      ["홈", team.home],
      ["원정", team.away],
      ["최근 10경기", team.last10, `연속 ${team.streak || "-"}`],
    ])
  );

  const teamHitters = hitters.rows.filter((row) => row.team_id === id);
  const teamPitchers = pitchers.rows.filter((row) => row.team_id === id);
  const teams = teamsData.byId;
  document.querySelector("#team-leaders").replaceChildren(
    leaderCard("홈런", hitters, "hr", teamHitters, teams, null, 3),
    leaderCard("OPS", hitters, "ops", teamHitters, teams, null, 3),
    leaderCard("탈삼진", pitchers, "so", teamPitchers, teams, null, 3),
    leaderCard("평균자책점", pitchers, "era", teamPitchers, teams, null, 3)
  );

  const common = { fixed: { team_id: id }, hideColumns: ["team_id", "league"], persist: false };
  createTable(document.querySelector("#team-hitters"), hitters, teams, { ...common, initial: { qualified: false } });
  createTable(document.querySelector("#team-pitchers"), pitchers, teams, { ...common, initial: { qualified: false } });
  createTable(document.querySelector("#team-arsenal"), arsenal, teams, { ...common, initial: { min_pitches: "100" }, limit: 20 });
}

// ---------------------------------------------------------------- 선수 상세

// 집계 대상 안에서의 순위. 같은 값은 같은 순위로 본다.
function rankIn(rows, key, lowerIsBetter, value) {
  const values = rows.map((r) => r[key]).filter(isNum);
  if (!isNum(value) || !values.length) return null;
  const better = values.filter((v) => (lowerIsBetter ? v < value : v > value)).length;
  return { rank: better + 1, total: values.length };
}

const MEDALS = ["gold", "silver", "bronze"];
const HIGHLIGHT_LIMIT = 6;

// 기록별 순위에서 3위 안이거나 상위 3% 안인 것을 고른다.
function statHighlights(row, data, population) {
  const items = [];
  for (const col of data.columns) {
    if (!col.heat) continue;
    const low = col.heat === "low";
    // 적을수록 좋은 누적 기록(삼진 수, 피홈런 수 등)은 자랑거리가 아니라서 뺀다.
    if (low && col.type === "number" && col.digits === undefined) continue;
    const r = rankIn(data.rows, col.key, low, row[col.key]);
    if (r) items.push({ label: col.label, detail: formatValue(col, row[col.key]), sub: `${population} ${r.total}명 중`, ...r });
  }
  return items;
}

function pitchHighlights(pitches, arsenal) {
  const items = [];
  for (const pitch of pitches) {
    const same = arsenal.rows.filter((row) => row.pitch_code === pitch.pitch_code);
    const enough = same.filter((row) => row.pitches >= 200);
    const add = (rows, key, label, note) => {
      if (!rows.includes(pitch)) return;
      const col = columnOf(arsenal, key);
      const r = rankIn(rows, key, false, pitch[key]);
      if (r) items.push({ label: `${pitch.pitch} ${label}`, detail: `${col.label} ${formatValue(col, pitch[key])}`, sub: `MLB ${pitch.pitch} ${r.total}개 중${note}`, color: PITCH_COLORS[pitch.pitch_code], ...r });
    };
    add(same, "rv", "구종가치", "");
    add(enough, "rv100", "100구당 구종가치", " (200구 이상)");
    add(enough, "whiff", "헛스윙률", " (200구 이상)");
  }
  return items;
}

function highlightSection(items) {
  const picked = items
    .filter((item) => item.rank <= 3 || item.rank / item.total <= 0.03)
    .sort((a, b) => a.rank - b.rank || a.rank / a.total - b.rank / b.total)
    .slice(0, HIGHLIGHT_LIMIT);
  if (!picked.length) return null;
  return el(
    "section",
    { class: "highlights", "aria-label": "하이라이트" },
    picked.map((item) => {
      const top = item.rank <= 3;
      const badge = top ? `${item.rank}위` : `상위 ${Math.max(1, Math.round((item.rank / item.total) * 100))}%`;
      return el(
        "div",
        { class: `hl ${top ? MEDALS[item.rank - 1] : "top"}` },
        el("span", { class: "hl-medal" }, badge),
        el(
          "div",
          {},
          el("strong", {}, item.color ? el("span", { class: "dot", style: { background: item.color } }) : null, `${item.label} ${top ? `${item.rank}위` : badge}`),
          el("span", { class: "hl-sub" }, `${item.detail} · ${item.sub}`)
        )
      );
    })
  );
}

function percentilePanel(title, row, data, keys, population) {
  return el(
    "section",
    { class: "card" },
    el("h3", {}, title),
    el("p", { class: "meta" }, population),
    el(
      "ul",
      { class: "pct-list" },
      keys.map((key) => {
        const col = columnOf(data, key);
        const p = makePercentile(data.rows.map((r) => r[key]), col.heat === "low")(row[key]);
        const r = rankIn(data.rows, key, col.heat === "low", row[key]);
        return el(
          "li",
          { class: "pct-row" },
          el("span", { class: "pct-label", title: colTip(col) }, col.label, col.en ? el("small", { class: "en" }, col.en) : null),
          el(
            "span",
            { class: "pct-track" },
            p === null
              ? el("span", { class: "muted pct-none" }, "기록 없음")
              : el("span", { class: "pct-fill", style: { width: `${Math.max(p, 3)}%`, background: scaleColor(p) } }, el("span", { class: "pct-dot", style: { background: scaleColor(p) } }, p))
          ),
          el(
            "span",
            { class: "pct-value" },
            el("b", {}, formatValue(col, row[key])),
            r ? el("small", { title: `${r.total}명 중 ${r.rank}위` }, `${r.rank}위`) : null
          )
        );
      })
    )
  );
}

function usageBar(rows) {
  const list = [...rows].sort((a, b) => b.usage - a.usage);
  const color = (row) => PITCH_COLORS[row.pitch_code] || "#888888";
  return el(
    "div",
    { class: "usage" },
    el(
      "div",
      { class: "usage-bar", role: "img", "aria-label": `구종 구사율: ${list.map((row) => `${row.pitch} ${row.usage}%`).join(", ")}` },
      list.map((row) => el("span", { style: { width: `${row.usage}%`, background: color(row) }, title: `${row.pitch} ${row.usage}%` }))
    ),
    el(
      "ul",
      { class: "usage-legend" },
      list.map((row) =>
        el(
          "li",
          {},
          el("span", { class: "dot", style: { background: color(row) } }),
          `${row.pitch} ${row.usage}%`,
          isNum(row.velo) ? el("span", { class: "muted" }, ` · ${row.velo.toFixed(1)}km/h`) : null
        )
      )
    )
  );
}

async function playerPage() {
  const id = Number(params.get("id"));
  const [teamsData, hitters, pitchers, arsenal, meta] = await Promise.all([
    loadTeams(),
    loadJson("data/hitters.json"),
    loadJson("data/pitchers.json"),
    loadJson("data/arsenal.json"),
    loadJson("data/meta.json"),
  ]);
  const root = document.querySelector("#player");
  const hitter = hitters.rows.find((row) => row.id === id);
  const pitcher = pitchers.rows.find((row) => row.id === id);
  const links = el(
    "p",
    { class: "ext-links" },
    el("a", { href: `https://baseballsavant.mlb.com/savant-player/${id}`, target: "_blank", rel: "noopener" }, "Baseball Savant에서 보기 ↗"),
    el("a", { href: `https://www.mlb.com/player/${id}`, target: "_blank", rel: "noopener" }, "MLB.com에서 보기 ↗")
  );

  if (!hitter && !pitcher) {
    root.replaceChildren(
      el("h1", {}, "선수 정보"),
      el("div", { class: "notice" }, `이 선수는 집계 대상(${meta.min_pa}타석 또는 ${meta.min_ip}이닝 이상)이 아니거나 찾을 수 없습니다.`),
      links
    );
    return;
  }

  const base = hitter || pitcher;
  const team = teamsData.byId.get(base.team_id);
  document.title = `${base.name} · StatsLab`;
  const roles = [hitter && `${hitter.pos}`, pitcher && `${pitcher.role} 투수`].filter(Boolean).join(" · ");

  const sections = [
    el(
      "header",
      { class: "player-head", style: { borderTopColor: team?.color } },
      avatar(base.name, team, "xl", id),
      el(
        "div",
        {},
        el("h1", {}, base.name),
        el(
          "p",
          { class: "player-meta" },
          teamBadge(team, { name: true, link: true }),
          el("span", {}, roles),
          base.age ? el("span", {}, `${base.age}세`) : null,
          el("span", {}, base.league === "AL" ? "아메리칸리그" : "내셔널리그")
        ),
        links
      )
    ),
  ];

  const highlights = highlightSection([
    ...(hitter ? statHighlights(hitter, hitters, `MLB ${meta.min_pa}타석 이상 타자`) : []),
    ...(pitcher ? statHighlights(pitcher, pitchers, `MLB ${meta.min_ip}이닝 이상 투수`) : []),
    ...(pitcher ? pitchHighlights(arsenal.rows.filter((row) => row.id === id), arsenal) : []),
  ]);
  if (highlights) sections.push(el("h2", {}, "하이라이트"), highlights);

  if (hitter) {
    sections.push(
      el("h2", {}, "타격 ", el("span", { class: hitter.qualified ? "chip ok" : "chip" }, hitter.qualified ? "규정 타석 충족" : "규정 타석 미달")),
      tiles([
        ["경기", hitter.g],
        ["타석", hitter.pa],
        ["타율", fmt(hitters, "avg", hitter)],
        ["출루율", fmt(hitters, "obp", hitter)],
        ["장타율", fmt(hitters, "slg", hitter)],
        ["OPS", fmt(hitters, "ops", hitter)],
        ["홈런", hitter.hr],
        ["타점", hitter.rbi],
        ["도루", hitter.sb],
        ["가중출루율", fmt(hitters, "woba", hitter)],
      ]),
      percentilePanel(
        "백분위 순위",
        hitter,
        hitters,
        ["xwoba", "xba", "xslg", "ev", "max_ev", "barrel", "hard_hit", "sweet", "k_pct", "bb_pct", "sprint"],
        `${hitters.season} 시즌 ${meta.min_pa}타석 이상 타자 ${hitters.rows.length}명 중 백분위입니다. 100에 가까울수록 상위이고, 오른쪽 숫자 아래는 순위입니다. (Baseball Savant 공식 백분위와는 대상이 달라 차이가 있을 수 있습니다.)`
      )
    );
  }

  if (pitcher) {
    const pitches = arsenal.rows.filter((row) => row.id === id);
    sections.push(
      el("h2", {}, "투구 ", el("span", { class: pitcher.qualified ? "chip ok" : "chip" }, pitcher.qualified ? "규정 이닝 충족" : "규정 이닝 미달")),
      tiles([
        ["경기", pitcher.g],
        ["선발", pitcher.gs],
        ["이닝", fmt(pitchers, "ip", pitcher)],
        ["승-패", `${pitcher.w}-${pitcher.l}`],
        ["세이브", pitcher.sv],
        ["평균자책점", fmt(pitchers, "era", pitcher)],
        ["이닝당 출루허용", fmt(pitchers, "whip", pitcher)],
        ["탈삼진", pitcher.so],
        ["삼진율", fmt(pitchers, "k_pct", pitcher)],
        ["볼넷율", fmt(pitchers, "bb_pct", pitcher)],
      ]),
      percentilePanel(
        "백분위 순위",
        pitcher,
        pitchers,
        ["xera", "xwoba", "fb_velo", "k_pct", "bb_pct", "k_bb", "barrel", "hard_hit", "ev"],
        `${pitchers.season} 시즌 ${meta.min_ip}이닝 이상 투수 ${pitchers.rows.length}명 중 백분위입니다. 100에 가까울수록 상위이고, 오른쪽 숫자 아래는 순위입니다.`
      )
    );
    if (pitches.length) {
      const arsenalRoot = el("div");
      sections.push(el("section", { class: "card" }, el("h3", {}, "구종 구성"), usageBar(pitches), arsenalRoot));
      createTable(arsenalRoot, arsenal, teamsData.byId, {
        fixed: { id },
        hideColumns: ["name", "team_id", "league"],
        hideFilters: ["pitch", "league", "team_id", "min_pitches"],
        search: false,
        persist: false,
        sortKey: "usage",
        dir: -1,
      });
    }
  }

  root.replaceChildren(...sections);
}

// ---------------------------------------------------------------- 일정·포스트시즌

const ROUND_KO = { F: "와일드카드 시리즈", D: "디비전 시리즈", L: "챔피언십 시리즈", W: "월드시리즈" };
const roundName = (round, league) => (league && round !== "W" ? `${league} ${ROUND_KO[round]}` : ROUND_KO[round]);
const PENDING = new Set(["scheduled", "live"]);

// 한국 날짜 하루를 더하거나 뺀 날짜("YYYY-MM-DD")
function shiftDay(key, days) {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function dayTag(key) {
  const today = kstDateKey(new Date().toISOString());
  if (key === today) return "오늘";
  if (key === shiftDay(today, 1)) return "내일";
  if (key === shiftDay(today, -1)) return "어제";
  return null;
}

// 팀 칸. 아직 정해지지 않은 팀(예: 챔피언십 시리즈 승자)은 이름 대신 자리표시를 보여 준다.
function sideTeam(side, teams, name = "short", link = true) {
  const team = side.id ? teams.get(side.id) : null;
  if (team) return teamBadge(team, { name, link });
  return el("span", { class: "muted" }, `미정${side.tbd ? ` (${side.tbd})` : ""}`);
}

function playerLink(person, pitcherIds) {
  return pitcherIds.has(person.id) ? el("a", { href: `player.html?id=${person.id}` }, person.name) : person.name;
}

function gameWhen(game) {
  const stale = PENDING.has(game.status) && new Date(game.t).getTime() < Date.now();
  if (game.status === "final") return el("span", { class: "chip" }, "종료");
  if (game.status === "postponed") return el("span", { class: "chip warn" }, `연기${game.reason ? ` · ${game.reason}` : ""}`);
  if (game.status === "cancelled") return el("span", { class: "chip warn" }, `취소${game.reason ? ` · ${game.reason}` : ""}`);
  if (game.status === "suspended") return el("span", { class: "chip warn" }, "서스펜디드");
  if (stale) return [el("b", {}, kstTime(game.t)), el("span", { class: "chip warn" }, "결과 반영 대기")];
  return el("b", {}, kstTime(game.t));
}

function gameNotes(game, pitcherIds) {
  const notes = [];
  if (game.type !== "R") {
    const needs = game.of ? ` · ${game.of}전 ${Math.floor(game.of / 2) + 1}선승제` : "";
    notes.push(el("span", { class: "chip ok" }, `${roundName(game.type, game.lg)} ${game.no}차전${game.ifn ? " (필요 시)" : ""}${needs}`));
  }
  if (game.dh) notes.push(el("span", { class: "chip" }, `더블헤더 ${game.dh}차전`));
  if (game.status !== "final" && (game.away.sp || game.home.sp)) {
    const name = (side) => (side.sp ? playerLink(side.sp, pitcherIds) : "미정");
    notes.push(el("span", { class: "sp" }, "선발 ", name(game.away), " vs ", name(game.home)));
  }
  if (game.dec) {
    const parts = [["승", game.dec.w], ["패", game.dec.l], ["세", game.dec.sv]].filter(([, who]) => who);
    notes.push(el("span", { class: "sp" }, parts.flatMap(([label, who], i) => [i ? " · " : "", `${label} `, playerLink(who, pitcherIds)])));
  }
  return notes;
}

function gameCard(game, teams, pitcherIds) {
  const final = game.status === "final";
  const awayWon = final && game.away.score > game.home.score;
  const homeWon = final && game.home.score > game.away.score;
  const score = (value, won) => el("b", { class: won ? "won" : null }, value);
  const middle =
    game.away.score !== undefined && game.home.score !== undefined
      ? el("span", { class: "mu-score" }, score(game.away.score, awayWon), el("i", {}, ":"), score(game.home.score, homeWon))
      : el("span", { class: "mu-score vs" }, "vs");
  const notes = gameNotes(game, pitcherIds);
  return el(
    "div",
    { class: `game ${game.status}` },
    el("div", { class: "game-when" }, gameWhen(game)),
    el(
      "div",
      { class: "game-main" },
      el(
        "div",
        { class: "matchup" },
        el("div", { class: `mu-team away${homeWon ? " lose" : ""}${awayWon ? " win" : ""}` }, sideTeam(game.away, teams)),
        middle,
        el("div", { class: `mu-team home${awayWon ? " lose" : ""}${homeWon ? " win" : ""}` }, sideTeam(game.home, teams))
      ),
      notes.length ? el("div", { class: "game-notes" }, notes) : null
    )
  );
}

function gamesView(view, ctx) {
  const { teams, schedule, pitcherIds, teamsData } = ctx;
  const all = schedule.games;
  const pending = all.filter((game) => PENDING.has(game.status));
  const state = {
    team: params.get("team") || store.get("statslab:schedule", {}).team || "",
    show: params.get("show") === "results" ? "results" : params.get("show") === "upcoming" ? "upcoming" : pending.length ? "upcoming" : "results",
  };
  if (state.team && !teams.has(Number(state.team))) state.team = "";

  const select = el("select", {
    "aria-label": "팀",
    onchange: () => {
      state.team = select.value;
      store.set("statslab:schedule", { team: state.team });
      draw();
    },
  });
  select.append(el("option", { value: "" }, "전체 팀"));
  let group = null;
  for (const team of [...teams.values()].sort((a, b) => a.division_order - b.division_order || a.name.localeCompare(b.name, "ko"))) {
    if (!group || group.label !== team.division) {
      group = el("optgroup", { label: team.division });
      select.append(group);
    }
    group.append(el("option", { value: team.id }, team.name));
  }
  select.value = state.team;

  const buttons = [["upcoming", "예정"], ["results", "결과"]].map(([key, label]) =>
    el("button", { type: "button", onclick: () => { state.show = key; draw(); } }, label)
  );
  const meta = el("span", { class: "meta" });
  const list = el("div", { class: "schedule-list" });
  view.append(
    el(
      "div",
      { class: "toolbar views" },
      el("label", { class: "field" }, el("span", { class: "field-label" }, "팀"), select),
      el("div", { class: "segmented", role: "group", "aria-label": "예정과 결과" }, buttons),
      meta
    ),
    list
  );

  function draw() {
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(state.show === ["upcoming", "results"][i])));
    const wanted = state.show === "upcoming";
    const games = all.filter((game) => PENDING.has(game.status) === wanted && (!state.team || game.away.id === Number(state.team) || game.home.id === Number(state.team)));
    if (!wanted) games.reverse(); // 결과는 최근 경기부터

    meta.textContent = `${games.length.toLocaleString("ko-KR")}경기 · 한국 시간 기준`;
    if (!games.length) {
      const empty = wanted ? "예정된 경기가 없습니다." : "표시할 결과가 없습니다.";
      list.replaceChildren(el("div", { class: "card empty" }, empty, schedule.games.length ? "" : " 지금은 일정이 없는 시기입니다."));
      return;
    }
    const days = new Map();
    for (const game of games) {
      const key = kstDateKey(game.t);
      if (!days.has(key)) days.set(key, []);
      days.get(key).push(game);
    }
    list.replaceChildren(
      ...[...days].map(([key, dayGames]) =>
        el(
          "section",
          { class: "day" },
          el("h3", {}, kstDateLabel(dayGames[0].t), dayTag(key) ? el("span", { class: "chip ok" }, dayTag(key)) : null, el("span", { class: "meta" }, `${dayGames.length}경기`)),
          el("div", { class: "games" }, dayGames.map((game) => gameCard(game, teams, pitcherIds)))
        )
      )
    );
  }
  draw();
  view.append(
    el(
      "p",
      { class: "meta note" },
      `각 경기에서 왼쪽이 원정팀, 오른쪽이 홈팀입니다. 지난 7일과 앞으로 14일의 경기를 보여 주며, 미국 현지 날짜로 받은 일정을 한국 시간으로 바꿔 날짜를 다시 묶었습니다. 점수와 결과는 하루 한 번 갱신되므로 오늘 경기는 다음 갱신 때 반영됩니다.`
    )
  );
}

function seriesStatus(series, teams) {
  const [a, b] = series.teams;
  const name = (slot) => (slot.id ? teams.get(slot.id)?.short || slot.id : slot.tbd || "미정");
  if (series.winner) {
    const win = a.id === series.winner ? a : b;
    const lose = win === a ? b : a;
    return `${name(win)} ${win.wins}-${lose.wins} 시리즈 승리`;
  }
  if (a.wins === b.wins) return a.wins ? `${a.wins}-${b.wins} 동률` : "시리즈 시작 전";
  const lead = a.wins > b.wins ? a : b;
  const trail = lead === a ? b : a;
  return `${name(lead)} ${lead.wins}-${trail.wins} 리드`;
}

const ROUND_ORDER = { F: 0, D: 1, L: 2, W: 3 };
const abbrOf = (slot, teams) => (slot.id ? teams.get(slot.id)?.abbr : slot.tbd) || "?";
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

// 앞 시리즈의 승자(또는 아직 정해지지 않은 두 팀)가 다음 시리즈의 한 자리를 차지하면 이어 준다.
function seriesLinks(all, teams) {
  const links = [];
  for (const from of all) {
    for (const to of all) {
      if (ROUND_ORDER[to.round] !== ROUND_ORDER[from.round] + 1) continue;
      if (to.round !== "W" && to.league !== from.league) continue;
      const decided = from.winner && to.teams.some((slot) => slot.id === from.winner);
      const pair = from.teams.map((slot) => abbrOf(slot, teams));
      const waiting = to.teams.some((slot) => slot.tbd && sameSet(slot.tbd.split("/"), pair));
      if (decided || waiting) links.push({ from, to, won: Boolean(decided) });
    }
  }
  return links;
}

function treeCard(series, teams, selected, onSelect) {
  const need = Math.floor(series.length / 2) + 1;
  const started = series.teams.some((slot) => slot.wins);
  const next = series.games.find((game) => PENDING.has(game.status) && !game.ifn) || series.games.find((game) => PENDING.has(game.status));
  const row = (slot) =>
    el(
      "div",
      { class: ["series-team", series.winner && (series.winner === slot.id ? "win" : "lose")].filter(Boolean).join(" ") },
      sideTeam(slot, teams, "short", false),
      el("span", { class: "wins" }, slot.wins)
    );
  const card = el(
    "button",
    { type: "button", class: "series", "aria-pressed": String(selected), title: "누르면 아래에 경기별 결과가 나옵니다", onclick: () => onSelect(series) },
    el(
      "span",
      { class: "series-head" },
      el("span", {}, `${series.length}전 ${need}선승`),
      series.winner ? el("span", { class: "chip ok" }, "종료") : started ? el("span", { class: "chip warn" }, "진행 중") : el("span", { class: "chip" }, "예정")
    ),
    series.teams.map(row),
    el("span", { class: "series-status" }, seriesStatus(series, teams)),
    next && !series.winner ? el("span", { class: "meta" }, `다음 ${kstDateKey(next.t).slice(5).replace("-", "/")} ${kstTime(next.t)}`) : null
  );
  card.dataset.series = seriesId(series);
  return card;
}

const seriesId = (series) => `${series.round}-${series.league || "X"}-${series.games[0]?.id}`;

function seriesDetail(series, ctx) {
  const { teams, pitcherIds } = ctx;
  const need = Math.floor(series.length / 2) + 1;
  return el(
    "section",
    { class: "series-detail" },
    el("h3", {}, roundName(series.round, series.league), el("span", { class: "meta" }, ` ${series.length}전 ${need}선승제 · ${seriesStatus(series, teams)}`)),
    el("div", { class: "games" }, series.games.map((game) => gameCard(game, teams, pitcherIds)))
  );
}

function postseasonView(view, ctx) {
  const { postseason, teams } = ctx;
  const all = postseason.series;
  if (!all.length) {
    view.append(el("div", { class: "card empty" }, "아직 포스트시즌 일정이 나오지 않았습니다. 정규시즌이 끝나면 대진표가 채워집니다."));
    return;
  }
  const finals = all.find((series) => series.round === "W");
  if (finals?.winner) {
    const champion = teams.get(finals.winner);
    view.append(el("div", { class: "champion" }, el("span", {}, `${postseason.season} 월드시리즈 우승`), champion ? teamBadge(champion, { name: true, size: "lg", link: true }) : null));
  }

  const links = seriesLinks(all, teams);
  // 이어진 다음 시리즈의 순서에 맞춰 줄을 세우면 선이 덜 꼬인다.
  const order = new Map();
  const byDate = (a, b) => a.games[0].t.localeCompare(b.games[0].t);
  for (const round of ["L", "D", "F"]) {
    const list = all.filter((series) => series.round === round).sort(byDate);
    list.sort((a, b) => {
      const rank = (series) => {
        const link = links.find((l) => l.from === series);
        return link ? order.get(link.to) : 99;
      };
      return rank(a) - rank(b) || byDate(a, b);
    });
    list.forEach((series, i) => order.set(series, i));
  }
  const inRound = (league, round) => all.filter((series) => series.league === league && series.round === round).sort((a, b) => order.get(a) - order.get(b));

  let selected = null;
  const detail = el("div", { class: "series-detail-wrap" });
  const buttons = new Map();
  const select = (series) => {
    selected = series;
    detail.replaceChildren(seriesDetail(series, ctx));
    for (const [item, button] of buttons) button.setAttribute("aria-pressed", String(item === series));
  };
  const card = (series) => {
    const button = treeCard(series, teams, false, select);
    buttons.set(series, button);
    return button;
  };

  const tree = el("div", { class: "tree" });
  const heads = [["F", "와일드카드"], ["D", "디비전 시리즈"], ["L", "챔피언십 시리즈"], ["W", "월드시리즈"]];
  heads.forEach(([, label], i) => tree.append(el("div", { class: "tree-head", style: { gridColumn: i + 1, gridRow: 1 } }, label)));
  let row = 2;
  for (const league of ["AL", "NL"]) {
    if (!all.some((series) => series.league === league)) continue;
    tree.append(el("div", { class: "band-label", style: { gridColumn: "1 / 4", gridRow: row } }, league === "AL" ? "아메리칸리그 (AL)" : "내셔널리그 (NL)"));
    ["F", "D", "L"].forEach((round, i) => {
      const list = inRound(league, round);
      tree.append(el("div", { class: "tree-col", style: { gridColumn: i + 1, gridRow: row + 1 } }, list.map(card)));
    });
    row += 2;
  }
  tree.append(
    el(
      "div",
      { class: "tree-col ws", style: { gridColumn: 4, gridRow: `2 / ${row}` } },
      finals ? card(finals) : el("div", { class: "series placeholder" }, "대진 확정 전")
    )
  );
  const lines = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  lines.setAttribute("class", "tree-lines");
  lines.setAttribute("aria-hidden", "true");
  tree.prepend(lines);

  function drawLines() {
    const box = tree.getBoundingClientRect();
    lines.setAttribute("width", tree.scrollWidth);
    lines.setAttribute("height", box.height);
    const paths = links.map(({ from, to, won }) => {
      const a = buttons.get(from)?.getBoundingClientRect();
      const b = buttons.get(to)?.getBoundingClientRect();
      if (!a || !b) return "";
      const x1 = a.right - box.left;
      const y1 = a.top - box.top + a.height / 2;
      const x2 = b.left - box.left;
      const y2 = b.top - box.top + b.height / 2;
      const mid = x1 + (x2 - x1) / 2;
      return `<path class="${won ? "won" : ""}" d="M${x1} ${y1} H${mid} V${y2} H${x2}"/>`;
    });
    lines.innerHTML = paths.join("");
  }

  view.append(el("div", { class: "tree-scroll" }, tree), detail);
  select(all.find((series) => !series.winner && series.teams.some((slot) => slot.wins)) || all.find((series) => !series.winner) || finals || all[0]);
  drawLines();
  new ResizeObserver(drawLines).observe(tree);
  view.append(el("p", { class: "meta note" }, "시리즈 카드를 누르면 아래에 경기별 결과가 나옵니다. 앞에 적힌 팀이 1차전 홈팀이고, 초록 선은 이긴 팀이 올라간 길입니다. 전적은 경기 결과를 직접 세어 계산했으며 하루 한 번 갱신됩니다. 표가 화면보다 넓으면 좌우로 밀어서 보세요."));
}

async function schedulePage() {
  const [teamsData, schedule, postseason] = await Promise.all([loadTeams(), loadJson("data/schedule.json"), loadJson("data/postseason.json")]);
  // 선발·승패 투수 이름은 선수 페이지가 있는 투수(집계 대상)에게만 링크를 건다.
  const pitcherIds = await loadJson("data/pitchers.json").then((data) => new Set(data.rows.map((row) => row.id))).catch(() => new Set());
  const ctx = { teams: teamsData.byId, teamsData, schedule, postseason, pitcherIds };
  const view = document.querySelector("#schedule-view");
  const tabs = [...document.querySelectorAll("[data-view]")];
  const renderers = { games: gamesView, postseason: postseasonView };

  const show = (name) => {
    const key = renderers[name] ? name : "games";
    tabs.forEach((tab) => tab.setAttribute("aria-selected", String(tab.dataset.view === key)));
    view.replaceChildren();
    renderers[key](view, ctx);
    history.replaceState(null, "", `${location.search}#${key}`);
  };
  tabs.forEach((tab) => tab.addEventListener("click", () => show(tab.dataset.view)));
  show(location.hash.slice(1));
}

// ---------------------------------------------------------------- 실행

const PAGES = {
  home: homePage,
  standings: standingsPage,
  schedule: schedulePage,
  teams: teamsPage,
  team: teamPage,
  player: playerPage,
  table: tablePage,
};

stampPage();
// 좁은 화면에서 메뉴가 넘치면 지금 보고 있는 메뉴가 보이게 한다.
const current = document.querySelector('nav.main [aria-current="page"]');
if (current) current.parentElement.scrollLeft = Math.max(0, current.offsetLeft - 40);
(PAGES[document.body.dataset.page] || tablePage)().catch((error) => showError(document.querySelector("main"), error));
