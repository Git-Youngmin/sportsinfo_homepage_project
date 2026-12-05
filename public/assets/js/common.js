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

// ---------------------------------------------------------------- 공식 로고·선수 사진
// MLB가 공개 제공하는 이미지 서버(mlbstatic.com)에서 직접 불러온다. 저장소나 우리 서버에는 복사하지 않는다.
// 권리자 요청 등으로 내려야 하면 이 값을 false로 바꾸면 모든 화면이 자체 배지·머리글자로 돌아간다.
// (근거와 검토 내용: docs/IMAGES.md)
export const OFFICIAL_IMAGES = true;

const LOGO_BASE = "https://www.mlbstatic.com/team-logos";
const HEADSHOT_BASE = "https://img.mlbstatic.com/mlb-photos/image/upload/d_people:generic:headshot:67:current.png";

export const logoUrl = (teamId, variant = "team-cap-on-light") => `${LOGO_BASE}/${variant}/${teamId}.svg`;
// 얼굴을 찾아 정사각형으로 자른다(c_thumb, g_face). 원형 아이콘 가운데에 얼굴 전체가 들어온다.
export const headshotUrl = (playerId, size = 120) =>
  `${HEADSHOT_BASE}/c_thumb,g_face,z_0.7,w_${size},h_${size},q_auto:good/v1/people/${playerId}/headshot/67/current`;

function colorBadge(team, size) {
  return el("span", { class: `badge ${size}`.trim(), style: { background: team.color, color: team.text }, title: team.name }, team.abbr);
}

// 밝은 화면과 어두운 화면에서 잘 보이는 로고 버전을 각각 쓴다. 불러오지 못하면 색 배지로 바꾼다.
export function teamLogo(team, { size = "", label = true, dark = true } = {}) {
  const img = el("img", {
    class: `logo ${size}`.trim(),
    src: logoUrl(team.id),
    alt: label ? `${team.name} 로고` : "",
    title: team.name,
    loading: "lazy",
    decoding: "async",
    width: 40,
    height: 40,
    onerror: () => picture.replaceWith(colorBadge(team, size)),
  });
  const picture = el(
    "picture",
    { class: "logo-wrap" },
    dark ? el("source", { srcset: logoUrl(team.id, "team-cap-on-dark"), media: "(prefers-color-scheme: dark)" }) : null,
    img
  );
  return picture;
}

export function teamBadge(team, { name = false, link = false, size = "" } = {}) {
  if (!team) return el("span", { class: "muted" }, "-");
  const mark = OFFICIAL_IMAGES ? teamLogo(team, { size, label: !name }) : colorBadge(team, size);
  const content = name ? [mark, el("span", { class: "team-name" }, name === "short" ? team.short : name === "abbr" ? team.abbr : team.name)] : [mark];
  return link
    ? el("a", { class: "team-cell", href: `team.html?id=${team.id}` }, content)
    : el("span", { class: "team-cell" }, content);
}

export function avatar(name, team, size = "", playerId = null) {
  const initials = String(name)
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const style = team ? { background: team.color, color: team.text } : null;
  const box = el("span", { class: `avatar ${size}`.trim(), style, "aria-hidden": "true" }, initials);
  if (OFFICIAL_IMAGES && playerId) {
    const photo = el("img", {
      src: headshotUrl(playerId, size === "xl" ? 240 : size === "xs" ? 60 : 96),
      alt: "",
      loading: "lazy",
      decoding: "async",
      onerror: () => photo.remove(),
      onload: () => box.classList.add("has-photo"),
    });
    box.append(photo);
  }
  return box;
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

// ---------------------------------------------------------------- 갱신 시각
// 데이터는 매일 1회(UTC 09:07 = 한국 18:07, 미국 서부 새벽 2:07) GitHub Actions가 갱신한다. (.github/workflows/update-data.yml)
const REFRESH_UTC = { hour: 9, minute: 7 };
const STALE_HOURS = 36;

const kstFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatKst(iso) {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return "";
  const part = Object.fromEntries(kstFormat.formatToParts(date).map((p) => [p.type, p.value]));
  const hour = part.hour === "24" ? "00" : part.hour;
  return `${part.year}-${part.month}-${part.day} ${hour}:${part.minute} KST`;
}

const kstDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" });
const kstDayLabel = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short" });
const kstClock = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit", hour12: true });

// 한국 날짜("2026-10-18"), 날짜 이름("10월 18일 (일)"), 시각("오전 9:08")
export const kstDateKey = (iso) => kstDay.format(new Date(iso));
export const kstDateLabel = (iso) => kstDayLabel.format(new Date(iso));
export const kstTime = (iso) => kstClock.format(new Date(iso));

function nextRefresh(now = new Date()) {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), REFRESH_UTC.hour, REFRESH_UTC.minute));
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

// 모든 페이지 바닥글에 마지막 갱신 시각을 쓰고, 갱신이 멈췄으면 위쪽에 알린다.
export async function stampPage() {
  try {
    const meta = await loadJson("data/meta.json");
    const footer = document.querySelector("footer.site .wrap");
    const last = formatKst(meta.updated_at) || meta.updated || "";
    if (footer && last) {
      const stamp = el(
        "p",
        { class: "stamp" },
        el("b", {}, `데이터 마지막 갱신 ${last}`),
        ` · ${meta.season} 시즌 · 매일 1회 자동 갱신(다음 ${formatKst(nextRefresh().toISOString()).slice(5, 16)} 무렵)`
      );
      footer.prepend(stamp);
    }
    const age = meta.updated_at ? (Date.now() - new Date(meta.updated_at).getTime()) / 36e5 : 0;
    const main = document.querySelector("main");
    if (main && age > STALE_HOURS) {
      main.prepend(
        el(
          "div",
          { class: "notice stale", role: "status" },
          `데이터 갱신이 지연되고 있습니다. 마지막 갱신은 ${last}이며, 표시된 기록이 최신이 아닐 수 있습니다.`
        )
      );
    }
  } catch {
    // 갱신 시각을 읽지 못해도 페이지는 그대로 보여 준다.
  }
}

// 열 이름에 마우스를 올렸을 때 보여 줄 설명: 영문 약어와 풀이
export function colTip(col) {
  return [col.en, col.desc].filter(Boolean).join(" · ") || null;
}

export function showError(root, error) {
  root.replaceChildren(el("div", { class: "notice" }, error.message || String(error)));
}

// ---------------------------------------------------------------- 모바일 하단 탭바
// 좁은 화면(≤640px)에서만 CSS로 보인다. 메뉴는 여기 한 곳에서 관리한다(위쪽 메뉴는 각 HTML에 있음).
const ICONS = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  standings: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  schedule: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  teams: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
};
const TAB_ITEMS = [["index.html", "홈", "home"], ["standings.html", "순위", "standings"], ["schedule.html", "일정", "schedule"], ["teams.html", "팀", "teams"]];
const MORE_ITEMS = [["hitters.html", "타자"], ["pitchers.html", "투수"], ["pitches.html", "구종"], ["about.html", "소개"]];

function icon(name) {
  const span = el("span", { class: "ico", "aria-hidden": "true" });
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return span;
}

export function mountTabBar() {
  if (document.querySelector(".tabbar")) return;
  const file = location.pathname.split("/").pop() || "index.html";
  const here = file === "team.html" ? "teams.html" : file;
  const inMore = MORE_ITEMS.some(([href]) => href === here) || file === "player.html";

  const menu = el(
    "div",
    { class: "more-menu", id: "more-menu", hidden: true },
    MORE_ITEMS.map(([href, label]) => el("a", { href, "aria-current": href === here ? "page" : null }, label))
  );
  const more = el("button", { type: "button", class: inMore ? "current" : null, "aria-expanded": "false", "aria-controls": "more-menu" }, icon("more"), el("span", {}, "더보기"));
  const setOpen = (open) => {
    menu.hidden = !open;
    more.setAttribute("aria-expanded", String(open));
  };
  more.addEventListener("click", () => setOpen(menu.hidden));
  document.addEventListener("click", (event) => {
    if (!menu.hidden && !event.target.closest(".tabbar, .more-menu")) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) {
      setOpen(false);
      more.focus();
    }
  });

  const bar = el(
    "nav",
    { class: "tabbar", "aria-label": "하단 메뉴" },
    TAB_ITEMS.map(([href, label, name]) => el("a", { href, "aria-current": href === here ? "page" : null }, icon(name), el("span", {}, label))),
    more
  );
  document.body.append(menu, bar);
}
