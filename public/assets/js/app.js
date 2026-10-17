// 데이터 JSON(columns + rows)을 읽어 정렬·검색 가능한 표로 그린다.
// 표를 추가하려면 HTML에 <div data-table="data/파일.json"></div> 를 두면 된다.

async function loadJson(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${url} 불러오기 실패 (${res.status})`);
  return res.json();
}

function formatValue(col, value) {
  if (value === null || value === undefined || value === "") return "-";
  if (col.type === "number") {
    const n = Number(value);
    if (Number.isNaN(n)) return String(value);
    const digits = col.digits ?? 0;
    return n.toLocaleString("ko-KR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  return String(value);
}

function renderTable(root, data) {
  const { columns, rows } = data;
  const state = { sortKey: null, dir: 1, query: "" };

  root.innerHTML = "";

  if (data.sample) {
    const notice = document.createElement("div");
    notice.className = "notice";
    notice.textContent = "현재 표시된 데이터는 화면 확인용 샘플이며 실제 기록이 아닙니다.";
    root.appendChild(notice);
  }

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "검색";
  search.setAttribute("aria-label", "표 검색");
  const meta = document.createElement("span");
  meta.className = "meta";
  toolbar.append(search, meta);
  root.appendChild(toolbar);

  const wrap = document.createElement("div");
  wrap.className = "table-wrap";
  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const tbody = document.createElement("tbody");
  table.append(thead, tbody);
  wrap.appendChild(table);
  root.appendChild(wrap);

  if (data.note) {
    const note = document.createElement("p");
    note.className = "meta note";
    note.textContent = data.note;
    root.appendChild(note);
  }

  const headRow = document.createElement("tr");
  columns.forEach((col) => {
    const th = document.createElement("th");
    th.textContent = col.label;
    if (col.type === "number") th.classList.add("num");
    th.addEventListener("click", () => {
      state.dir = state.sortKey === col.key ? -state.dir : 1;
      state.sortKey = col.key;
      draw();
    });
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);

  function visibleRows() {
    const q = state.query.trim().toLowerCase();
    let list = rows;
    if (q) {
      list = rows.filter((row) =>
        columns.some((col) => String(row[col.key] ?? "").toLowerCase().includes(q))
      );
    }
    if (state.sortKey) {
      const col = columns.find((c) => c.key === state.sortKey);
      list = [...list].sort((a, b) => {
        const av = a[state.sortKey];
        const bv = b[state.sortKey];
        if (col.type === "number") return (Number(av) - Number(bv)) * state.dir;
        return String(av ?? "").localeCompare(String(bv ?? ""), "ko") * state.dir;
      });
    }
    return list;
  }

  function draw() {
    const list = visibleRows();
    [...headRow.children].forEach((th, i) => {
      const active = columns[i].key === state.sortKey;
      if (active) th.setAttribute("aria-sort", state.dir === 1 ? "ascending" : "descending");
      else th.removeAttribute("aria-sort");
    });

    tbody.innerHTML = "";
    list.forEach((row) => {
      const tr = document.createElement("tr");
      columns.forEach((col) => {
        const td = document.createElement("td");
        td.textContent = formatValue(col, row[col.key]);
        if (col.type === "number") td.classList.add("num");
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });

    if (!list.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = columns.length;
      td.className = "empty";
      td.textContent = "표시할 데이터가 없습니다.";
      tr.appendChild(td);
      tbody.appendChild(tr);
    }

    const updated = data.updated ? ` · 갱신 ${data.updated}` : "";
    meta.textContent = `${list.length}건${updated}`;
  }

  search.addEventListener("input", () => {
    state.query = search.value;
    draw();
  });

  draw();
}

document.querySelectorAll("[data-table]").forEach(async (root) => {
  try {
    renderTable(root, await loadJson(root.dataset.table));
  } catch (err) {
    root.innerHTML = `<div class="notice">${err.message}</div>`;
  }
});

document.querySelectorAll("[data-meta]").forEach(async (el) => {
  try {
    const meta = await loadJson(el.dataset.meta);
    el.textContent = `마지막 갱신 ${meta.updated}${meta.sample ? " (샘플 데이터)" : ""}`;
  } catch {
    el.textContent = "";
  }
});
