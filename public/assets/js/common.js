// 여러 페이지가 함께 쓰는 도구: 데이터 불러오기, 값 표시, 팀 배지, 백분위 색.

const cache = new Map();

export function loadJson(url) {
  if (!cache.has(url)) {
    const request = fetch(url, { cache: "no-cache" }).then((res) => {
      if (!res.ok) throw new Error(`${url} 불러오기 실패 (${res.status})`);
      return res.json();
    });
    cache.set(url, request);
  }
  return cache.get(url);
}

export async function loadTeams() {
  const data = await loadJson("data/teams.json");
  return { ...data, byId: new Map(data.teams.map((team) => [team.id, team])) };
}

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "style") Object.assign(node.style, value);
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : String(child));
  }
  return node;
}

export const isNum = (value) => typeof value === "number" && !Number.isNaN(value);

export const NUMERIC_TYPES = new Set(["number", "rate", "ip", "signed"]);

export function formatValue(col, value) {
  if (value === null || value === undefined || value === "") return "-";
  const n = Number(value);
  if (!NUMERIC_TYPES.has(col.type) || Number.isNaN(n)) return String(value);
  const digits = col.digits ?? (col.type === "rate" ? 3 : 0);
  if (col.type === "rate") return n.toFixed(digits).replace(/^(-?)0\./, "$1.");
  if (col.type === "ip") {
    let whole = Math.floor(n + 1e-9);
    let thirds = Math.round((n - whole) * 3);
    if (thirds === 3) {
      whole += 1;
      thirds = 0;
    }
    return `${whole}.${thirds}`;
  }
  const text = n.toLocaleString("ko-KR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return col.type === "signed" && n > 0 ? `+${text}` : text;
}

export function teamBadge(team, { name = false, link = false, size = "" } = {}) {
  if (!team) return el("span", { class: "muted" }, "-");
  const badge = el(
    "span",
    { class: `badge ${size}`.trim(), style: { background: team.color, color: team.text }, title: team.name },
    team.abbr
  );
  const content = name ? [badge, el("span", { class: "team-name" }, name === "short" ? team.short : team.name)] : [badge];
  return link
    ? el("a", { class: "team-cell", href: `team.html?id=${team.id}` }, content)
    : el("span", { class: "team-cell" }, content);
}

export function avatar(name, team, size = "") {
  const initials = String(name)
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const style = team ? { background: team.color, color: team.text } : null;
  return el("span", { class: `avatar ${size}`.trim(), style, "aria-hidden": "true" }, initials);
}

// 값 목록에서 백분위(0~100)를 구하는 함수를 만든다. 같은 값은 중간 순위로 본다.
export function makePercentile(values, lowerIsBetter = false) {
  const sorted = values.filter(isNum).sort((a, b) => a - b);
  const n = sorted.length;
  const bound = (value, strict) => {
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < value || (!strict && sorted[mid] === value)) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return (value) => {
    if (!isNum(value) || !n) return null;
    const p = ((bound(value, true) + bound(value, false)) / 2 / n) * 100;
    return Math.round(lowerIsBetter ? 100 - p : p);
  };
}

// 백분위 표의 칸 배경색. 50은 무색, 높을수록 빨강, 낮을수록 파랑.
export function heatColor(p) {
  const strength = Math.abs(p - 50) / 50;
  if (strength < 0.08) return "";
  const alpha = (0.08 + strength * 0.42).toFixed(2);
  return p > 50 ? `rgba(214, 48, 49, ${alpha})` : `rgba(45, 105, 214, ${alpha})`;
}

// 백분위 막대 색: 파랑(0) → 회색(50) → 빨강(100)
export function scaleColor(p) {
  const mix = (a, b, t) => Math.round(a + (b - a) * t);
  const blue = [45, 105, 214];
  const grey = [150, 158, 170];
  const red = [214, 48, 49];
  const [from, to, t] = p < 50 ? [blue, grey, p / 50] : [grey, red, (p - 50) / 50];
  return `rgb(${mix(from[0], to[0], t)}, ${mix(from[1], to[1], t)}, ${mix(from[2], to[2], t)})`;
}

export const store = {
  get(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // 저장할 수 없는 환경(사생활 보호 모드 등)에서는 기억하지 않는다.
    }
  },
};

// 구종 색. 같은 구종은 모든 화면에서 같은 색을 쓴다.
export const PITCH_COLORS = {
  FF: "#d22d49",
  SI: "#f29400",
  FC: "#933f2c",
  SL: "#c9b800",
  ST: "#c79a2e",
  SV: "#7f9cc7",
  CU: "#00a9c6",
  KC: "#6236cd",
  CS: "#2f6fdb",
  CH: "#1aa33a",
  FS: "#2e9a9a",
  FO: "#3fb592",
  SC: "#4caf50",
  KN: "#3c44cd",
  EP: "#888888",
};

export function showError(root, error) {
  root.replaceChildren(el("div", { class: "notice" }, error.message || String(error)));
}
