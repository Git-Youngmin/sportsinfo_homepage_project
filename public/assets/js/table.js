// 데이터 JSON(columns, rows, filters, presets)을 정렬·검색·필터·열 선택이 되는 표로 그린다.
//
// options
//   fixed        { team_id: 147 } 처럼 항상 적용할 조건 (해당 필터는 숨김)
//   initial      필터 초기값 (주소의 ?team=147 등)
//   hideColumns  보이지 않게 할 열
//   preset, sortKey, dir  처음 보기와 정렬
//   persist      false면 보기 선택을 기억하지 않음
//   storageKey   보기 선택을 기억할 이름
//   limit        처음에 보여 줄 행 수 (나머지는 "더 보기")
//   hideFilters  화면에서 뺄 필터 (적용도 하지 않음)
//   search       false면 검색창을 숨김

import { el, formatValue, formatKst, colTip, teamBadge, avatar, store, makePercentile, heatColor, NUMERIC_TYPES } from "./common.js";

const isMissing = (value) => value === null || value === undefined || value === "";

export function createTable(root, data, teams, options = {}) {
  const columns = data.columns;
  const colByKey = new Map(columns.map((col) => [col.key, col]));
  const presets = data.presets?.length ? data.presets : [{ name: "전체", columns: columns.map((c) => c.key) }];
  const fixed = options.fixed || {};
  const hidden = new Set(options.hideColumns || []);
  const hiddenFilters = new Set(options.hideFilters || []);
  const filters = (data.filters || []).filter((f) => !(f.key in fixed) && !hiddenFilters.has(f.key));
  const storageKey = `statslab:${options.storageKey || data.title}`;
  const saved = options.persist === false ? {} : store.get(storageKey, {});
  const pageSize = options.limit || 0;

  const state = {
    preset: options.preset || (presets.some((p) => p.name === saved.preset) ? saved.preset : presets[0].name),
    custom: Array.isArray(saved.custom) ? saved.custom.filter((key) => colByKey.has(key)) : null,
    sortKey: options.sortKey || data.defaultSort?.key || null,
    dir: options.dir || data.defaultSort?.dir || -1,
    query: "",
    values: {},
    shown: pageSize,
  };
  for (const f of filters) {
    const initial = options.initial?.[f.key];
    state.values[f.key] = initial !== undefined ? initial : f.default ?? (f.type === "toggle" ? false : "");
  }

  const baseRows = data.rows.filter((row) => Object.entries(fixed).every(([key, value]) => String(row[key]) === String(value)));

  // 백분위 색은 전체 집계 대상 기준으로 한 번만 계산한다.
  const scorers = {};
  for (const col of columns) {
    if (col.heat) scorers[col.key] = makePercentile(data.rows.map((row) => row[col.key]), col.heat === "low");
  }

  const textKeys = columns.filter((c) => c.type === "text" || c.type === "player").map((c) => c.key);
  const searchText = new Map(
    baseRows.map((row) => {
      const team = teams?.get(row.team_id);
      const words = [...textKeys.map((key) => row[key]), team?.name, team?.short, team?.abbr];
      return [row, words.filter(Boolean).join(" ").toLowerCase()];
    })
  );

  // ---------- 화면 뼈대
  const search = el("input", {
    type: "search",
    placeholder: options.placeholder || "이름·팀 검색",
    "aria-label": "표 검색",
    oninput: () => {
      state.query = search.value;
      state.shown = pageSize;
      draw();
    },
  });
  const presetBar = el("div", { class: "segmented", role: "group", "aria-label": "보기 선택" });
  const chooserList = el("div", { class: "chooser-list" });
  const chooser = el("details", { class: "chooser" }, el("summary", {}, "열 선택"), chooserList);
  const meta = el("span", { class: "meta" });
  const thead = el("thead");
  const tbody = el("tbody");
  const more = el("button", {
    type: "button",
    class: "more",
    onclick: () => {
      state.shown += pageSize;
      draw();
    },
  });

  const showSearch = options.search !== false;
  root.replaceChildren(
    ...[
      showSearch || filters.length ? el("div", { class: "toolbar" }, showSearch ? search : null, ...filters.map(filterControl)) : null,
      el("div", { class: "toolbar views" }, presets.length > 1 ? presetBar : null, chooser, meta),
      el("div", { class: "table-wrap" }, el("table", { class: "data" }, thead, tbody)),
      more,
      data.note && options.note !== false ? el("p", { class: "meta note" }, data.note) : null,
    ].filter(Boolean)
  );

  // ---------- 필터
  function filterControl(f) {
    if (f.type === "toggle") {
      const input = el("input", {
        type: "checkbox",
        onchange: () => {
          state.values[f.key] = input.checked;
          state.shown = pageSize;
          draw();
        },
      });
      input.checked = Boolean(state.values[f.key]);
      return el("label", { class: "check" }, input, f.label);
    }

    const select = el("select", {
      "aria-label": f.label,
      onchange: () => {
        state.values[f.key] = select.value;
        state.shown = pageSize;
        draw();
      },
    });
    if (f.type === "min") {
      for (const n of f.options) select.append(el("option", { value: n }, `${n}${f.unit || ""} 이상`));
    } else if (f.type === "team") {
      select.append(el("option", { value: "" }, "전체 팀"));
      const list = [...(teams?.values() || [])].sort((a, b) => a.division_order - b.division_order || a.name.localeCompare(b.name, "ko"));
      let group = null;
      for (const team of list) {
        if (!group || group.label !== team.division) {
          group = el("optgroup", { label: team.division });
          select.append(group);
        }
        group.append(el("option", { value: team.id }, team.name));
      }
    } else {
      select.append(el("option", { value: "" }, f.all || `전체 ${f.label}`));
      const choices = f.options === "auto" ? [...new Set(baseRows.map((row) => row[f.key]).filter(Boolean))].sort() : f.options;
      for (const choice of choices) {
        const [value, label] = Array.isArray(choice) ? choice : [choice, choice];
        select.append(el("option", { value }, label));
      }
    }
    select.value = String(state.values[f.key] ?? "");
    return el("label", { class: "field" }, el("span", { class: "field-label" }, f.label), select);
  }

  function passes(f, row) {
    const value = state.values[f.key];
    if (f.type === "toggle") return !value || row[f.key] === true;
    if (f.type === "min") return Number(row[f.field]) >= Number(value);
    return value === "" || value === undefined || String(row[f.key]) === String(value);
  }

  // ---------- 보기(열 묶음)
  function visibleKeys() {
    const keys = state.custom || presets.find((p) => p.name === state.preset)?.columns || columns.map((c) => c.key);
    const sticky = columns.filter((c) => c.sticky).map((c) => c.key);
    return [...sticky, ...keys.filter((key) => !sticky.includes(key))].filter((key) => colByKey.has(key) && !hidden.has(key));
  }

  function persist() {
    if (options.persist !== false) store.set(storageKey, { preset: state.preset, custom: state.custom });
  }

  function renderPresets() {
    const buttons = presets.map((preset) =>
        el(
          "button",
          {
            type: "button",
            "aria-pressed": String(!state.custom && state.preset === preset.name),
            onclick: () => {
              state.preset = preset.name;
              state.custom = null;
              persist();
              renderViews();
              draw();
            },
          },
          preset.name
        )
    );
    presetBar.replaceChildren(...buttons);
    if (state.custom) presetBar.append(el("span", { class: "chip ok custom" }, "직접 고른 열"));
  }

  function renderChooser() {
    const keys = new Set(visibleKeys());
    chooserList.replaceChildren(
      ...columns
        .filter((col) => !col.sticky && !hidden.has(col.key))
        .map((col) => {
          const input = el("input", {
            type: "checkbox",
            onchange: () => {
              const current = new Set(visibleKeys());
              if (input.checked) current.add(col.key);
              else current.delete(col.key);
              state.custom = columns.map((c) => c.key).filter((key) => current.has(key));
              persist();
              renderPresets();
              draw();
            },
          });
          input.checked = keys.has(col.key);
          return el("label", { class: "check", title: colTip(col) }, input, el("span", {}, col.label, col.en ? el("small", { class: "en" }, ` ${col.en}`) : null));
        })
    );
  }

  function renderViews() {
    renderPresets();
    renderChooser();
  }

  // ---------- 정렬
  function sortValue(col, row) {
    return col.type === "team" ? teams?.get(row[col.key])?.name ?? "" : row[col.key];
  }

  function sortBy(col) {
    if (state.sortKey === col.key) state.dir = -state.dir;
    else {
      state.sortKey = col.key;
      state.dir = NUMERIC_TYPES.has(col.type) && col.heat !== "low" ? -1 : 1;
    }
    draw();
  }

  function currentRows() {
    const query = state.query.trim().toLowerCase();
    const list = baseRows.filter((row) => filters.every((f) => passes(f, row)) && (!query || searchText.get(row).includes(query)));
    const col = colByKey.get(state.sortKey);
    if (!col) return list;
    return list.sort((a, b) => {
      const av = sortValue(col, a);
      const bv = sortValue(col, b);
      if (isMissing(av) || isMissing(bv)) return isMissing(av) - isMissing(bv);
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * state.dir;
      return String(av).localeCompare(String(bv), "ko") * state.dir;
    });
  }

  // ---------- 그리기
  function cell(col, row) {
    const numeric = NUMERIC_TYPES.has(col.type);
    const td = el("td", { class: [col.sticky && "sticky", numeric && "num"].filter(Boolean).join(" ") || null });
    const value = row[col.key];
    if (col.type === "player") td.append(el("span", { class: "player-cell" }, avatar(value, teams?.get(row.team_id), "xs", row.id), el("a", { href: `player.html?id=${row.id}` }, value)));
    else if (col.type === "team") td.append(teamBadge(teams?.get(value), { name: "short", link: true }));
    else td.textContent = formatValue(col, value);
    if (scorers[col.key]) {
      const p = scorers[col.key](value);
      if (p !== null) {
        const color = heatColor(p);
        if (color) td.style.background = color;
      }
    }
    return td;
  }

  function draw() {
    const keys = visibleKeys();
    const list = currentRows();
    const shown = state.shown ? list.slice(0, state.shown) : list;

    thead.replaceChildren(
      el(
        "tr",
        {},
        el("th", { class: "num idx", scope: "col" }, "#"),
        keys.map((key) => {
          const col = colByKey.get(key);
          const active = state.sortKey === key;
          return el(
            "th",
            {
              scope: "col",
              class: [col.sticky && "sticky", NUMERIC_TYPES.has(col.type) && "num"].filter(Boolean).join(" ") || null,
              title: colTip(col),
              "aria-sort": active ? (state.dir === 1 ? "ascending" : "descending") : null,
            },
            el("button", { type: "button", class: "sort", onclick: () => sortBy(col) }, col.label)
          );
        })
      )
    );

    tbody.replaceChildren(
      ...shown.map((row, i) => el("tr", {}, el("td", { class: "num idx" }, i + 1), keys.map((key) => cell(colByKey.get(key), row))))
    );
    if (!list.length) {
      tbody.append(el("tr", {}, el("td", { class: "empty", colspan: keys.length + 1 }, "조건에 맞는 기록이 없습니다.")));
    }

    const rest = list.length - shown.length;
    more.hidden = rest <= 0;
    more.textContent = `더 보기 (${rest.toLocaleString("ko-KR")}${data.unit || "건"} 남음)`;
    const stamp = formatKst(data.updated_at) || data.updated;
    const updated = stamp ? ` · 갱신 ${stamp}` : "";
    meta.textContent = `${list.length.toLocaleString("ko-KR")}${data.unit || "건"}${updated}`;
  }

  renderViews();
  draw();
}
