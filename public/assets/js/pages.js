// 페이지별 화면. <body data-page="...">에 맞는 함수를 실행한다.

import { loadJson, loadTeams, el, formatValue, formatKst, colTip, stampPage, teamBadge, teamLogo, avatar, makePercentile, scaleColor, isNum, PITCH_COLORS, showError, OFFICIAL_IMAGES, store, mountTabBar, kstDateKey, kstDateLabel, kstTime } from "./common.js";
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

function leaderCard(title, data, key, rows, teams, href, count = 5, plain = false) {
  const col = columnOf(data, key);
  const list = sortedBy(rows, key, col.heat === "low").slice(0, count);
  return el(
    "article",
    { class: plain ? "leader plain" : "card leader" },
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

// 지표별 카드를 한 칸에 모은다: 위쪽 버튼으로 종류(타자/투수)와 지표를 고르면 상위 목록이 바뀐다.
function leaderTabs(root, groups, teams, count = 5) {
  let g = 0;
  let m = 0;
  const groupBar = el("div", { class: "segmented", role: "group", "aria-label": "기록 종류" }, groups.map((group, i) => el("button", { type: "button", onclick: () => { g = i; m = 0; draw(); } }, group.label)));
  const chips = el("div", { class: "metric-chips", role: "group", "aria-label": "지표 선택" });
  const body = el("div", {});
  root.replaceChildren(el("div", { class: "tab-bar" }, groupBar), chips, body);
  function draw() {
    [...groupBar.children].forEach((button, i) => button.setAttribute("aria-pressed", String(i === g)));
    chips.replaceChildren(...groups[g].metrics.map((metric, i) => el("button", { type: "button", class: "mchip", "aria-pressed": String(i === m), onclick: () => { m = i; draw(); } }, metric.title)));
    const metric = groups[g].metrics[m];
    body.replaceChildren(leaderCard(metric.title, metric.data, metric.key, metric.rows, teams, metric.href, count, true));
  }
  draw();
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

// ---------------------------------------------------------------- 홈

const ROUND_SHORT = { F: "와일드카드", D: "디비전", L: "챔피언십", W: "월드시리즈" };
const DAY = 864e5;

// 데이터를 보고 지금이 어떤 시기인지 정한다. 홈의 큰 칸과 상태 문구가 이에 따라 바뀐다.
function seasonState(postseason) {
  const series = postseason.series;
  if (!series.length) return { key: "regular", label: "정규시즌" };
  const games = series.flatMap((s) => s.games);
  const times = games.map((g) => Date.parse(g.t));
  const finalTimes = games.filter((g) => g.status === "final").map((g) => Date.parse(g.t));
  const finals = series.find((s) => s.round === "W");
  if (finals?.winner) {
    return Date.now() - Math.max(...finalTimes) < 30 * DAY ? { key: "champion", label: "월드시리즈 종료", winner: finals.winner } : { key: "offseason", label: "비시즌" };
  }
  if (finalTimes.length || Math.min(...times) - Date.now() < 14 * DAY) return { key: "postseason", label: "포스트시즌 진행 중" };
  return { key: "regular", label: "정규시즌" };
}

const dayLabel = (game) => dayTag(kstDateKey(game.t)) || kstDateKey(game.t).slice(5).replace("-", "/");

function gameLabel(game) {
  if (game.type === "R") return "정규시즌";
  return [game.lg, ROUND_SHORT[game.type], `${game.no}차전`].filter(Boolean).join(" ");
}

// 전광판: 최근 결과와 앞으로의 경기를 한 줄로 이어 보여 준다.
function scoreboard(schedule, teams) {
  const finals = schedule.games.filter((game) => game.status === "final").slice(-6);
  const pending = schedule.games.filter((game) => PENDING.has(game.status)).slice(0, 8);
  const chip = (game, first) => {
    const final = game.status === "final";
    const away = abbrOf(game.away, teams);
    const home = abbrOf(game.home, teams);
    const awayWon = final && game.away.score > game.home.score;
    const homeWon = final && game.home.score > game.away.score;
    return el(
      "a",
      { class: `board-chip${first ? " next" : ""}${final ? " final" : ""}`, href: "schedule.html" },
      el("small", {}, `${dayLabel(game)} · ${gameLabel(game)}`),
      final
        ? el("span", {}, el("b", { class: awayWon ? "won" : null }, `${away} ${game.away.score}`), " : ", el("b", { class: homeWon ? "won" : null }, `${game.home.score} ${home}`))
        : el("span", {}, el("b", {}, kstTime(game.t)), ` ${away} @ ${home}`)
    );
  };
  const chips = [...finals.map((game) => chip(game, false)), ...pending.map((game, i) => chip(game, i === 0))];
  const strip = el("div", { class: "board-strip" }, chips.length ? chips : el("span", { class: "board-empty" }, "표시할 경기가 없습니다. 지금은 일정이 없는 시기입니다."));
  const board = el("div", { class: "board" }, el("span", { class: "board-label" }, "전광판"), strip, el("a", { class: "board-more", href: "schedule.html" }, "전체 일정 ›"));
  // 가장 가까운 예정 경기가 보이도록 옮긴다(바로 앞 결과 하나가 함께 보인다).
  requestAnimationFrame(() => {
    const next = strip.querySelector(".next");
    if (next) strip.scrollLeft = Math.max(0, next.offsetLeft - strip.offsetLeft - 130);
  });
  return board;
}

// 팀 득점·실점 산점도. 오른쪽 위일수록 득점이 많고 실점이 적은 팀이다.
function scatterChart(list) {
  const domain = (values) => {
    const lo = Math.floor((Math.min(...values) - 10) / 50) * 50;
    const hi = Math.ceil((Math.max(...values) + 10) / 50) * 50;
    return [lo, hi];
  };
  const [xLo, xHi] = domain(list.map((team) => team.rs));
  const [yLo, yHi] = domain(list.map((team) => team.ra));
  const px = (v) => ((v - xLo) / (xHi - xLo)) * 100;
  const py = (v) => ((v - yLo) / (yHi - yLo)) * 100; // 실점이 적을수록 위
  const avgRs = list.reduce((sum, team) => sum + team.rs, 0) / list.length;
  const avgRa = list.reduce((sum, team) => sum + team.ra, 0) / list.length;
  const ticks = (lo, hi) => Array.from({ length: Math.floor((hi - lo) / 50) + 1 }, (_, i) => lo + i * 50).filter((v) => (v - lo) % 100 === 0 || hi - lo <= 200);
  const lineLo = Math.max(xLo, yLo);
  const lineHi = Math.min(xHi, yHi);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("class", "sc-lines");
  svg.innerHTML = [
    ...ticks(xLo, xHi).map((v) => `<line class="grid" x1="${px(v)}" x2="${px(v)}" y1="0" y2="100"/>`),
    ...ticks(yLo, yHi).map((v) => `<line class="grid" x1="0" x2="100" y1="${py(v)}" y2="${py(v)}"/>`),
    `<line class="avg" x1="${px(avgRs)}" x2="${px(avgRs)}" y1="0" y2="100"/>`,
    `<line class="avg" x1="0" x2="100" y1="${py(avgRa)}" y2="${py(avgRa)}"/>`,
    lineLo < lineHi ? `<line class="even" x1="${px(lineLo)}" y1="${py(lineLo)}" x2="${px(lineHi)}" y2="${py(lineHi)}"/>` : "",
  ].join("");
  const plot = el(
    "div",
    { class: "sc-plot" },
    svg,
    ...ticks(xLo, xHi).map((v) => el("span", { class: "sc-tick x", style: { left: `${px(v)}%` } }, v)),
    ...ticks(yLo, yHi).map((v) => el("span", { class: "sc-tick y", style: { top: `${py(v)}%` } }, v)),
    lineLo < lineHi ? el("span", { class: "sc-evenlabel", style: { left: `${px(lineHi)}%`, top: `${py(lineHi)}%` } }, "득점 = 실점") : null,
    el("span", { class: "sc-corner tr" }, "득점 많고 실점 적음"),
    el("span", { class: "sc-corner bl" }, "득점 적고 실점 많음"),
    ...list.map((team) =>
      el("span", { class: "sc-dot", style: { left: `${px(team.rs)}%`, top: `${py(team.ra)}%` }, title: `${team.name} · 득점 ${team.rs} · 실점 ${team.ra} · ${team.w}승 ${team.l}패` }, teamBadge(team, { link: true }))
    )
  );
  return el(
    "div",
    { class: "scatter" },
    el("p", { class: "sc-caption" }, "가로: 득점 (많을수록 오른쪽) · 세로: 실점 (적을수록 위)"),
    plot,
    el("p", { class: "meta note" }, "점 하나가 한 팀입니다(누르면 팀 페이지). 점선은 리그 평균, 대각선은 득점과 실점이 같은 선이라 그 오른쪽 위에 있는 팀은 득점이 실점보다 많습니다.")
  );
}

const LEAGUE_NAME = { AL: "아메리칸리그", NL: "내셔널리그" };

// 지구별 순위를 두 리그로 나눠 한 칸에 보여 준다.
function standingsGlance(teamsData) {
  const league = (lg) => {
    const list = teamsData.teams.filter((team) => team.league === lg);
    const divisions = [...new Set(list.map((team) => team.division))].sort((x, y) => list.find((t) => t.division === x).division_order - list.find((t) => t.division === y).division_order);
    return el(
      "div",
      { class: "glance-league" },
      el("h4", {}, LEAGUE_NAME[lg]),
      divisions.map((division) =>
        el(
          "table",
          { class: "standings glance" },
          el("thead", {}, el("tr", {}, el("th", { scope: "col" }, division), el("th", { scope: "col", class: "num" }, "승-패"), el("th", { scope: "col", class: "num" }, "게임차"))),
          el(
            "tbody",
            {},
            list
              .filter((team) => team.division === division)
              .sort((x, y) => x.div_rank - y.div_rank)
              .map((team) =>
                el(
                  "tr",
                  {},
                  el("td", {}, el("span", { class: "team-line" }, teamBadge(team, { name: "short", link: true }), clinchTag(team))),
                  el("td", { class: "num" }, `${team.w}-${team.l}`),
                  el("td", { class: "num" }, team.gb)
                )
              )
          )
        )
      )
    );
  };
  return withLeagueToggle(el("div", { class: "glance-grid" }, league("AL"), league("NL")));
}

// 좁은 화면에서는 두 리그를 한꺼번에 보여 주면 너무 길어서, 리그를 골라 한쪽만 본다(넓은 화면에서는 둘 다 보임).
function withLeagueToggle(grid) {
  const saved = store.get("statslab:glance-league", "AL");
  grid.dataset.league = saved === "NL" ? "NL" : "AL";
  const buttons = ["AL", "NL"].map((lg) => el("button", { type: "button", onclick: () => set(lg) }, LEAGUE_NAME[lg]));
  const set = (lg) => {
    grid.dataset.league = lg;
    store.set("statslab:glance-league", lg);
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(["AL", "NL"][i] === lg)));
  };
  set(grid.dataset.league);
  return el("div", {}, el("div", { class: "segmented league-toggle", role: "group", "aria-label": "리그 선택" }, buttons), grid);
}

// 와일드카드 경쟁: 지구 1위가 아닌 팀 중 승률 상위 3팀이 진출권이다.
function wildcardRace(teamsData) {
  const gap = (team) => {
    if (team.wcgb === "-") return "경계선";
    if (String(team.wcgb).startsWith("+")) return `${String(team.wcgb).slice(1)} 앞`;
    return `${team.wcgb} 뒤`;
  };
  const league = (lg) => {
    const contenders = teamsData.teams.filter((team) => team.league === lg && team.div_rank > 1).sort((x, y) => x.league_rank - y.league_rank);
    const block = (title, list, inside) =>
      el(
        "table",
        { class: "standings glance" },
        el("thead", {}, el("tr", {}, el("th", { scope: "col" }, title), el("th", { scope: "col", class: "num" }, "승-패"), el("th", { scope: "col", class: "num" }, "게임차"))),
        el(
          "tbody",
          {},
          list.map((team) =>
            el(
              "tr",
              { class: inside ? "wc-in" : null },
              el("td", {}, el("span", { class: "team-line" }, teamBadge(team, { name: "short", link: true }), clinchTag(team))),
              el("td", { class: "num" }, `${team.w}-${team.l}`),
              el("td", { class: "num" }, gap(team))
            )
          )
        )
      );
    return el("div", { class: "glance-league" }, el("h4", {}, LEAGUE_NAME[lg]), block("와일드카드 진출권 (3팀)", contenders.slice(0, 3), true), block("추격 중", contenders.slice(3, 7), false));
  };
  return withLeagueToggle(el("div", { class: "glance-grid" }, league("AL"), league("NL")));
}

// 큰 칸: 시기에 따라 기본으로 보이는 탭이 다르다(포스트시즌 중에는 트리, 그 밖에는 지구 순위).
function mainTile(root, ctx, state) {
  const { teamsData, postseason, teams } = ctx;
  const tabs = [];
  if (postseason.series.length) tabs.push(["tree", "포스트시즌 트리"]);
  tabs.push(["standings", "지구 순위"], ["wildcard", "와일드카드"], ["scatter", "득실 산점도"]);
  const body = el("div", { class: "main-body" });
  const buttons = tabs.map(([key, label]) => el("button", { type: "button", onclick: () => show(key) }, label));
  root.replaceChildren(
    el("div", { class: "tile-head" }, el("div", { class: "segmented", role: "group", "aria-label": "큰 칸 보기" }, buttons), el("a", { class: "more-link", href: "schedule.html#postseason" }, "일정 탭에서 크게 보기 ›")),
    body
  );
  const moreLink = root.querySelector(".more-link");

  function show(key) {
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(tabs[i][0] === key)));
    moreLink.hidden = key !== "tree";
    if (key === "tree") {
      const built = buildTree(postseason.series, ctx, { compact: true, onSelect: () => (location.href = "schedule.html#postseason") });
      const champion = state.winner ? teams.get(state.winner) : null;
      body.replaceChildren(
        ...[
          champion ? el("div", { class: "champion small" }, el("span", {}, `${postseason.season} 월드시리즈 우승`), teamBadge(champion, { name: true, link: true })) : null,
          built.scroll,
          el("p", { class: "meta note" }, "카드를 누르면 일정 탭으로 이동합니다. 숫자는 시리즈 승수이고, 초록 선은 이긴 팀이 올라간 길입니다."),
        ].filter(Boolean)
      );
    } else if (key === "scatter") {
      body.replaceChildren(scatterChart(teamsData.teams));
    } else if (key === "wildcard") {
      body.replaceChildren(wildcardRace(teamsData), el("p", { class: "meta note" }, "지구 1위가 아닌 팀 중 승률 상위 3팀이 와일드카드로 포스트시즌에 갑니다. 게임차는 마지막 와일드카드 자리(경계선)에 있는 팀 기준입니다(앞 = 여유, 뒤 = 추격)."));
    } else {
      body.replaceChildren(standingsGlance(teamsData), el("p", { class: "meta note" }, "팀 이름 옆 표시는 확정 상황입니다. 자세한 순위(최근 10경기, 득실차 등)는 순위 탭에서 볼 수 있습니다."));
    }
  }
  show(tabs.some(([key]) => key === "tree") && (state.key === "postseason" || state.key === "champion") ? "tree" : "standings");
}

// 다가오는 경기 / 결과 목록
function upcomingTile(root, ctx) {
  const { schedule, teams, pitcherIds } = ctx;
  const pending = schedule.games.filter((game) => PENDING.has(game.status));
  const results = schedule.games.filter((game) => game.status === "final").reverse();
  const row = (game) => {
    const final = game.status === "final";
    const awayWon = final && game.away.score > game.home.score;
    const homeWon = final && game.home.score > game.away.score;
    const note = game.status !== "final" && isToday(game) && (game.away.sp || game.home.sp) ? `선발 ${game.away.sp?.name || "미정"} vs ${game.home.sp?.name || "미정"}` : gameLabel(game);
    return el(
      "a",
      { class: `mini-game${isToday(game) ? " today" : ""}`, href: "schedule.html" },
      el("span", { class: "when" }, final ? dayLabel(game) : [el("b", {}, dayLabel(game)), ` ${kstTime(game.t)}`]),
      el(
        "span",
        { class: "mu" },
        el("span", { class: awayWon ? "won" : final ? "lost" : null }, sideTeam(game.away, teams, "abbr", false), final ? el("b", {}, game.away.score) : null),
        el("i", {}, final ? ":" : "@"),
        el("span", { class: homeWon ? "won" : final ? "lost" : null }, final ? el("b", {}, game.home.score) : null, sideTeam(game.home, teams, "abbr", false))
      ),
      el("small", {}, note)
    );
  };
  let show = pending.length ? "upcoming" : "results";
  const buttons = [["upcoming", "예정"], ["results", "결과"]].map(([key, label]) => el("button", { type: "button", onclick: () => { show = key; draw(); } }, label));
  const list = el("div", { class: "mini-games" });
  root.replaceChildren(
    el("div", { class: "tile-head" }, el("h3", {}, "다가오는 경기"), el("div", { class: "segmented", role: "group", "aria-label": "예정과 결과" }, buttons), el("a", { class: "more-link", href: "schedule.html" }, "전체 일정 ›")),
    list
  );
  function draw() {
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(["upcoming", "results"][i] === show)));
    const games = (show === "upcoming" ? pending : results).slice(0, 5);
    list.replaceChildren(...(games.length ? games.map(row) : [el("p", { class: "meta" }, "표시할 경기가 없습니다.")]));
  }
  draw();
}

function powerTile(root, teamsData) {
  let limit = 5;
  const toggle = el("button", { type: "button", class: "link-button", onclick: () => { limit = limit === 5 ? 10 : 5; draw(); } });
  const body = el("div", {});
  root.replaceChildren(el("div", { class: "tile-head" }, el("h3", {}, "파워랭킹"), toggle, el("a", { class: "more-link", href: "standings.html#power" }, "전체 보기 ›")), body);
  function draw() {
    toggle.textContent = limit === 5 ? "10위까지 펼치기 ▾" : "5위까지 접기 ▴";
    body.replaceChildren(powerList(teamsData.teams, limit));
  }
  draw();
}

// 선수·팀 검색. 이름 일부만 쳐도 찾고, 악센트(é 등)는 무시한다.
function setupSearch(input, box, ctx, hitters, pitchers) {
  const { teams } = ctx;
  const norm = (text) => String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const people = new Map();
  for (const row of [...hitters.rows, ...pitchers.rows]) if (!people.has(row.id)) people.set(row.id, { id: row.id, name: row.name, team_id: row.team_id, key: norm(row.name) });
  const teamList = [...teams.values()].map((team) => ({ team, key: norm(`${team.name} ${team.short} ${team.abbr}`) }));
  const rank = (key, q) => (key.startsWith(q) ? 0 : key.split(/[\s-]+/).some((word) => word.startsWith(q)) ? 1 : key.includes(q) ? 2 : 9);

  function results(query) {
    const q = norm(query.trim());
    if (!q) return [];
    const foundTeams = teamList.map((item) => [rank(item.key, q), item]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0]).slice(0, 3);
    const foundPeople = [...people.values()].map((item) => [rank(item.key, q), item]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).slice(0, 6);
    return [
      ...foundTeams.map(([, item]) => ({ href: `team.html?id=${item.team.id}`, node: teamBadge(item.team, { name: true }) })),
      ...foundPeople.map(([, item]) => ({ href: `player.html?id=${item.id}`, node: [el("span", { class: "who-line" }, avatar(item.name, teams.get(item.team_id), "sm", item.id), el("span", { class: "who" }, item.name)), teamBadge(teams.get(item.team_id), { name: "abbr" })] })),
    ];
  }
  function draw() {
    const found = results(input.value);
    box.hidden = !input.value.trim();
    box.replaceChildren(...(found.length ? found.map((item) => el("a", { class: "search-item", href: item.href }, item.node)) : [el("span", { class: "search-none" }, "찾는 선수나 팀이 없습니다. (집계 기준을 넘은 선수만 검색됩니다)")]));
  }
  input.addEventListener("input", draw);
  input.addEventListener("keydown", (event) => {
    const items = [...box.querySelectorAll("a")];
    if (event.key === "Enter" && items[0]) location.href = items[0].href;
    else if (event.key === "ArrowDown" && items[0]) { event.preventDefault(); items[0].focus(); }
    else if (event.key === "Escape") { input.value = ""; draw(); }
  });
  box.addEventListener("keydown", (event) => {
    const items = [...box.querySelectorAll("a")];
    const at = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown" && items[at + 1]) { event.preventDefault(); items[at + 1].focus(); }
    else if (event.key === "ArrowUp") { event.preventDefault(); (items[at - 1] || input).focus(); }
  });
  document.addEventListener("click", (event) => { if (!event.target.closest(".search-box")) box.hidden = true; });
  input.addEventListener("focus", draw);
}

async function homePage() {
  const [teamsData, hitters, pitchers, arsenal, schedule, postseason] = await Promise.all([
    loadTeams(),
    loadJson("data/hitters.json"),
    loadJson("data/pitchers.json"),
    loadJson("data/arsenal.json"),
    loadJson("data/schedule.json"),
    loadJson("data/postseason.json"),
  ]);
  const teams = teamsData.byId;
  const state = seasonState(postseason);
  const ctx = { teams, teamsData, schedule, postseason, pitcherIds: new Set(pitchers.rows.map((row) => row.id)) };
  const champion = state.winner ? teams.get(state.winner) : null;
  document.querySelector("[data-updated]").textContent = `${teamsData.season} 시즌 · ${state.label}${champion ? ` (우승 ${champion.short})` : ""} · 마지막 갱신 ${formatKst(teamsData.updated_at) || teamsData.updated}`;

  setupSearch(document.querySelector("#home-search"), document.querySelector("#search-results"), ctx, hitters, pitchers);
  document.querySelector("#scoreboard").replaceChildren(scoreboard(schedule, teams));
  mainTile(document.querySelector("#main-tile"), ctx, state);
  upcomingTile(document.querySelector("#upcoming"), ctx);
  powerTile(document.querySelector("#power-top"), teamsData);

  const qualifiedHitters = hitters.rows.filter((row) => row.qualified);
  const qualifiedPitchers = pitchers.rows.filter((row) => row.qualified);

  leaderTabs(
    document.querySelector("#leaders"),
    [
      {
        label: "타자",
        metrics: [
          { title: "OPS", data: hitters, key: "ops", rows: qualifiedHitters, href: "hitters.html?sort=ops" },
          { title: "홈런", data: hitters, key: "hr", rows: qualifiedHitters, href: "hitters.html?sort=hr" },
          { title: "타율", data: hitters, key: "avg", rows: qualifiedHitters, href: "hitters.html?sort=avg" },
          { title: "도루", data: hitters, key: "sb", rows: qualifiedHitters, href: "hitters.html?sort=sb" },
          { title: "기대 가중출루율", data: hitters, key: "xwoba", rows: qualifiedHitters, href: "hitters.html?view=스탯캐스트&sort=xwoba" },
          { title: "배럴 타구 비율", data: hitters, key: "barrel", rows: qualifiedHitters, href: "hitters.html?view=스탯캐스트&sort=barrel" },
        ],
      },
      {
        label: "투수",
        metrics: [
          { title: "평균자책점", data: pitchers, key: "era", rows: qualifiedPitchers, href: "pitchers.html?sort=era" },
          { title: "탈삼진", data: pitchers, key: "so", rows: qualifiedPitchers, href: "pitchers.html?sort=so" },
          { title: "이닝당 출루허용", data: pitchers, key: "whip", rows: qualifiedPitchers, href: "pitchers.html?sort=whip" },
          { title: "삼진율-볼넷율", data: pitchers, key: "k_bb", rows: qualifiedPitchers, href: "pitchers.html?view=구위&sort=k_bb" },
          { title: "직구 구속", data: pitchers, key: "fb_velo", rows: qualifiedPitchers, href: "pitchers.html?view=구위&sort=fb_velo" },
          { title: "기대 평균자책점", data: pitchers, key: "xera", rows: qualifiedPitchers, href: "pitchers.html?view=피안타 품질&sort=xera" },
        ],
      },
    ],
    teams
  );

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
          avatar(row.name, teams.get(row.team_id), "sm", row.id),
          el("span", { class: "who" }, el("a", { href: `player.html?id=${row.id}` }, row.name), teamBadge(teams.get(row.team_id), { name: "short" })),
          el("span", { class: "value" }, fmt(arsenal, "rv100", row), el("small", {}, ` 헛스윙 ${fmt(arsenal, "whiff", row)}%`))
        )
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
  leaderTabs(
    document.querySelector("#team-leaders"),
    [
      { label: "타자", metrics: [{ title: "홈런", data: hitters, key: "hr", rows: teamHitters }, { title: "OPS", data: hitters, key: "ops", rows: teamHitters }] },
      { label: "투수", metrics: [{ title: "탈삼진", data: pitchers, key: "so", rows: teamPitchers }, { title: "평균자책점", data: pitchers, key: "era", rows: teamPitchers }] },
    ],
    teams,
    3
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

// 한국 날짜 기준 오늘 경기인지
const isToday = (game) => kstDateKey(game.t) === kstDateKey(new Date().toISOString());

function gameWhen(game) {
  if (game.status === "final") return el("span", { class: "chip" }, "종료");
  if (game.status === "postponed") return el("span", { class: "chip warn" }, `연기${game.reason ? ` · ${game.reason}` : ""}`);
  if (game.status === "cancelled") return el("span", { class: "chip warn" }, `취소${game.reason ? ` · ${game.reason}` : ""}`);
  if (game.status === "suspended") return el("span", { class: "chip warn" }, "서스펜디드");
  return el("b", {}, kstTime(game.t));
}

function gameNotes(game, pitcherIds) {
  const notes = [];
  if (game.type !== "R") {
    const needs = game.of ? ` · ${game.of}전 ${Math.floor(game.of / 2) + 1}선승제` : "";
    notes.push(el("span", { class: "chip ok" }, `${roundName(game.type, game.lg)} ${game.no}차전${game.ifn ? " (필요 시)" : ""}${needs}`));
  }
  if (game.dh) notes.push(el("span", { class: "chip" }, `더블헤더 ${game.dh}차전`));
  if (game.status !== "final" && isToday(game) && (game.away.sp || game.home.sp)) {
    const starter = (side) =>
      side.sp ? el("span", { class: "dec" }, avatar(side.sp.name, null, "sm", side.sp.id), playerLink(side.sp, pitcherIds)) : el("span", {}, "미정");
    notes.push(el("span", { class: "dec" }, "선발", starter(game.away), "vs", starter(game.home)));
  }
  if (game.dec) {
    const parts = [["승", game.dec.w], ["패", game.dec.l], ["세", game.dec.sv]].filter(([, who]) => who);
    notes.push(
      ...parts.map(([label, who]) => el("span", { class: "dec" }, label, avatar(who.name, null, "sm", who.id), playerLink(who, pitcherIds)))
    );
  }
  return notes;
}

// 경기 아래의 매치업 비교: 팀 전체 기록(포스트시즌·정규시즌), 선발투수, 키 플레이어
function matchupPanel(game, ctx, open) {
  const { teams, postseason, hitters, pitchers } = ctx;
  if (!PENDING.has(game.status) || !hitters || !game.away.id || !game.home.id) return null;
  const sides = [game.away, game.home].map((side) => ({ side, team: teams.get(side.id), ps: postseason?.team_stats?.[side.id] }));
  const [a, b] = sides;
  if (!a.team || !b.team) return null;
  const rate = (v) => formatValue({ type: "rate" }, v);
  const era = (v) => formatValue({ type: "number", digits: 2 }, v);

  const rows = [];
  const metric = (label, x, y, better, format) => {
    const bothNum = isNum(x) && isNum(y) && x !== y;
    const xWins = bothNum && (better === "high" ? x > y : x < y);
    const yWins = bothNum && !xWins;
    rows.push(el("div", { class: "mu-row" }, el("b", { class: xWins ? "better" : null }, isNum(x) ? format(x) : "-"), el("span", {}, label), el("b", { class: yWins ? "better" : null }, isNum(y) ? format(y) : "-")));
  };
  const section = (title) => rows.push(el("div", { class: "mu-sec" }, title));

  const starter = (side, team) => {
    if (!side.sp) return el("div", { class: "mu-starter" }, el("div", {}, "선발 미정"));
    const row = ctx.pitchersById.get(side.sp.id);
    return el(
      "div",
      { class: "mu-starter" },
      avatar(side.sp.name, team, "md", side.sp.id),
      el("div", {}, el("b", {}, playerLink(side.sp, ctx.pitcherIds)), el("small", {}, row ? `평균자책점 ${era(row.era)}` : "정규시즌 집계 기준 미달"))
    );
  };
  if (isToday(game) && (a.side.sp || b.side.sp)) {
    section("선발투수");
    rows.push(el("div", { class: "mu-row starters" }, starter(a.side, a.team), el("span", { class: "mu-vs" }, "vs"), starter(b.side, b.team)));
  }
  if (a.ps && b.ps) {
    section(`포스트시즌 (${a.ps.g}경기 · ${b.ps.g}경기)`);
    metric("팀 타율", a.ps.avg, b.ps.avg, "high", rate);
    metric("팀 OPS", a.ps.ops, b.ps.ops, "high", rate);
    metric("팀 평균자책점", a.ps.era, b.ps.era, "low", era);
  }
  section("정규시즌");
  metric("팀 타율", a.team.avg, b.team.avg, "high", rate);
  metric("팀 OPS", a.team.ops, b.team.ops, "high", rate);
  metric("팀 평균자책점", a.team.era, b.team.era, "low", era);

  const keyPlayer = (row, team, role, stats) =>
    el("li", {}, avatar(row.name, team, "md", row.id), el("div", {}, el("a", { href: `player.html?id=${row.id}` }, row.name), el("small", {}, `${role} · ${stats}`)));
  const key = (team) => {
    const topHitters = (ctx.hittersByTeam.get(team.id) || []).slice(0, 2);
    const ace = (ctx.pitchersByTeam.get(team.id) || [])[0];
    return el(
      "div",
      { class: "mu-key-team" },
      el("h5", {}, teamBadge(team, { name: "short" })),
      el(
        "ul",
        {},
        topHitters.map((row) => keyPlayer(row, team, "타자", `OPS ${rate(row.ops)} · 홈런 ${row.hr}`)),
        ace ? keyPlayer(ace, team, "선발", `평균자책점 ${era(ace.era)} · 탈삼진 ${ace.so}`) : null
      )
    );
  };

  const details = el(
    "details",
    { class: "matchup-detail" },
    el("summary", {}, "매치업 비교 · 키 플레이어"),
    el(
      "div",
      { class: "mu-table" },
      el("div", { class: "mu-row head" }, teamBadge(a.team, { name: "short" }), el("span", {}, ""), teamBadge(b.team, { name: "short" })),
      rows
    ),
    el("div", { class: "mu-key" }, el("h4", {}, "키 플레이어 (정규시즌 기록 기준)"), el("div", { class: "mu-key-grid" }, key(a.team), key(b.team)))
  );
  details.open = open;
  return details;
}

function gameCard(game, ctx, open = false) {
  const { teams, pitcherIds } = ctx;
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
    {
      class: `game ${game.status}${isToday(game) ? " today" : ""}`,
      title: PENDING.has(game.status) && game.away.score !== undefined ? "하루 한 번 갱신하는 시점의 점수입니다" : null,
    },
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
      notes.length ? el("div", { class: "game-notes" }, notes) : null,
      matchupPanel(game, ctx, open)
    )
  );
}

function gamesView(view, ctx) {
  const { teams, schedule } = ctx;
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
    const firstDay = [...days.keys()][0];
    list.replaceChildren(
      ...[...days].map(([key, dayGames]) =>
        el(
          "section",
          { class: "day" },
          el("h3", {}, kstDateLabel(dayGames[0].t), dayTag(key) ? el("span", { class: "chip ok" }, dayTag(key)) : null, el("span", { class: "meta" }, `${dayGames.length}경기`)),
          el("div", { class: "games" }, dayGames.map((game) => gameCard(game, ctx, wanted && key === firstDay && dayGames.length <= 3)))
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

function treeCard(series, teams, compact, onSelect) {
  const need = Math.floor(series.length / 2) + 1;
  const started = series.teams.some((slot) => slot.wins);
  const next = series.games.find((game) => PENDING.has(game.status) && !game.ifn) || series.games.find((game) => PENDING.has(game.status));
  const row = (slot) =>
    el(
      "div",
      { class: ["series-team", series.winner && (series.winner === slot.id ? "win" : "lose")].filter(Boolean).join(" ") },
      sideTeam(slot, teams, compact ? "abbr" : "short", false),
      el("span", { class: "wins" }, slot.wins)
    );
  const card = el(
    "button",
    {
      type: "button",
      class: `series${compact ? " compact" : ""}`,
      "aria-pressed": "false",
      title: `${roundName(series.round, series.league)} · ${seriesStatus(series, teams)}`,
      onclick: () => onSelect(series),
    },
    compact
      ? null
      : el(
          "span",
          { class: "series-head" },
          el("span", {}, `${series.length}전 ${need}선승`),
          series.winner ? el("span", { class: "chip ok" }, "종료") : started ? el("span", { class: "chip warn" }, "진행 중") : el("span", { class: "chip" }, "예정")
        ),
    series.teams.map(row),
    compact ? null : el("span", { class: "series-status" }, seriesStatus(series, teams)),
    !compact && next && !series.winner ? el("span", { class: "meta" }, `다음 ${kstDateKey(next.t).slice(5).replace("-", "/")} ${kstTime(next.t)}`) : null
  );
  return card;
}

const seriesId = (series) => `${series.round}-${series.league || "X"}-${series.games[0]?.id}`;

function seriesDetail(series, ctx) {
  const { teams } = ctx;
  const need = Math.floor(series.length / 2) + 1;
  return el(
    "section",
    { class: "series-detail" },
    el("h3", {}, roundName(series.round, series.league), el("span", { class: "meta" }, ` ${series.length}전 ${need}선승제 · ${seriesStatus(series, teams)}`)),
    el("div", { class: "games" }, series.games.map((game) => gameCard(game, ctx)))
  );
}

// 트리를 만든다. compact는 홈의 작은 칸용(팀 약어만 표시).
function buildTree(all, ctx, { compact = false, onSelect }) {
  const { teams } = ctx;
  const finals = all.find((series) => series.round === "W");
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

  const buttons = new Map();
  const card = (series) => {
    const button = treeCard(series, teams, compact, onSelect);
    buttons.set(series, button);
    return button;
  };

  const tree = el("div", { class: `tree${compact ? " compact" : ""}` });
  const heads = compact ? ["와일드카드", "디비전", "챔피언십", "월드시리즈"] : ["와일드카드", "디비전 시리즈", "챔피언십 시리즈", "월드시리즈"];
  heads.forEach((label, i) => tree.append(el("div", { class: "tree-head", style: { gridColumn: i + 1, gridRow: 1 } }, label)));
  let row = 2;
  for (const league of ["AL", "NL"]) {
    if (!all.some((series) => series.league === league)) continue;
    tree.append(el("div", { class: "band-label", style: { gridColumn: "1 / 4", gridRow: row } }, league === "AL" ? "아메리칸리그 (AL)" : "내셔널리그 (NL)"));
    ["F", "D", "L"].forEach((round, i) => {
      tree.append(el("div", { class: "tree-col", style: { gridColumn: i + 1, gridRow: row + 1 } }, inRound(league, round).map(card)));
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

  function draw() {
    const box = tree.getBoundingClientRect();
    lines.setAttribute("width", tree.scrollWidth);
    lines.setAttribute("height", box.height);
    lines.innerHTML = links
      .map(({ from, to, won }) => {
        const a = buttons.get(from)?.getBoundingClientRect();
        const b = buttons.get(to)?.getBoundingClientRect();
        if (!a || !b) return "";
        const x1 = a.right - box.left;
        const y1 = a.top - box.top + a.height / 2;
        const x2 = b.left - box.left;
        const y2 = b.top - box.top + b.height / 2;
        const mid = x1 + (x2 - x1) / 2;
        return `<path class="${won ? "won" : ""}" d="M${x1} ${y1} H${mid} V${y2} H${x2}"/>`;
      })
      .join("");
  }
  new ResizeObserver(draw).observe(tree);
  return { scroll: el("div", { class: "tree-scroll" }, tree), buttons, finals };
}

function postseasonView(view, ctx) {
  const { postseason, teams } = ctx;
  const all = postseason.series;
  if (!all.length) {
    view.append(el("div", { class: "card empty" }, "아직 포스트시즌 일정이 나오지 않았습니다. 정규시즌이 끝나면 대진표가 채워집니다."));
    return;
  }
  const detail = el("div", { class: "series-detail-wrap" });
  let built;
  const select = (series) => {
    detail.replaceChildren(seriesDetail(series, ctx));
    for (const [item, button] of built.buttons) button.setAttribute("aria-pressed", String(item === series));
  };
  built = buildTree(all, ctx, { onSelect: select, compact: window.matchMedia("(max-width: 640px)").matches });
  const finals = built.finals;
  if (finals?.winner) {
    const champion = teams.get(finals.winner);
    view.append(el("div", { class: "champion" }, el("span", {}, `${postseason.season} 월드시리즈 우승`), champion ? teamBadge(champion, { name: true, size: "lg", link: true }) : null));
  }
  view.append(built.scroll, detail);
  select(all.find((series) => !series.winner && series.teams.some((slot) => slot.wins)) || all.find((series) => !series.winner) || finals || all[0]);
  view.append(el("p", { class: "meta note" }, "시리즈 카드를 누르면 아래에 경기별 결과가 나옵니다. 앞에 적힌 팀이 1차전 홈팀이고, 초록 선은 이긴 팀이 올라간 길입니다. 전적은 경기 결과를 직접 세어 계산했으며 하루 한 번 갱신됩니다."));
}

async function schedulePage() {
  const [teamsData, schedule, postseason] = await Promise.all([loadTeams(), loadJson("data/schedule.json"), loadJson("data/postseason.json")]);
  // 선발·승패 투수 이름은 선수 페이지가 있는 투수(집계 대상)에게만 링크를 건다.
  const [hitters, pitchers] = await Promise.all([loadJson("data/hitters.json").catch(() => null), loadJson("data/pitchers.json").catch(() => null)]);
  const pitcherRows = pitchers?.rows || [];
  const byTeam = (rows, key, lowerIsBetter) => {
    const map = new Map();
    for (const row of sortedBy(rows, key, lowerIsBetter)) map.set(row.team_id, [...(map.get(row.team_id) || []), row]);
    return map;
  };
  const ctx = {
    teams: teamsData.byId,
    teamsData,
    schedule,
    postseason,
    hitters,
    pitcherIds: new Set(pitcherRows.map((row) => row.id)),
    pitchersById: new Map(pitcherRows.map((row) => [row.id, row])),
    hittersByTeam: byTeam((hitters?.rows || []).filter((row) => row.qualified), "ops", false),
    pitchersByTeam: byTeam(pitcherRows.filter((row) => row.qualified && row.role === "선발"), "era", true),
  };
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
mountTabBar();
// 좁은 화면에서 메뉴가 넘치면 지금 보고 있는 메뉴가 보이게 한다.
const current = document.querySelector('nav.main [aria-current="page"]');
if (current) current.parentElement.scrollLeft = Math.max(0, current.offsetLeft - current.parentElement.offsetLeft - 40);
(PAGES[document.body.dataset.page] || tablePage)().catch((error) => showError(document.querySelector("main"), error));
