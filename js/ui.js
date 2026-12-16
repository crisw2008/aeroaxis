// 通用 UI 片段与浏览器辅助：转义、提示条、弹窗、图片灯箱、音效与共用卡片。

import {
  achievementStatus,
  axisDiagnostics,
  rankFor,
} from "./player.js";

export const BRAND_SLUGS = {
  Airbus: "airbus",
  Boeing: "boeing",
  "McDonnell Douglas": "mcdonnell-douglas",
  Douglas: "douglas",
  Tupolev: "tupolev",
  ATR: "atr",
  Embraer: "embraer",
  Bombardier: "bombardier",
  "De Havilland Canada": "de-havilland-canada",
};

export const BRAND_LABELS_ZH = {
  Airbus: "空客",
  Boeing: "波音",
  "McDonnell Douglas": "麦道",
  Douglas: "道格拉斯",
  Tupolev: "图波列夫",
  ATR: "ATR",
  Embraer: "巴航工业",
  Bombardier: "庞巴迪",
  "De Havilland Canada": "德哈维兰",
};

export const ALLIANCE_LABELS = {
  "Star Alliance": "星空联盟",
  oneworld: "寰宇一家",
  SkyTeam: "天合联盟",
  独立: "独立",
  历史: "历史",
  其他: "其他",
};

export const ALLIANCE_ORDER = ["Star Alliance", "oneworld", "SkyTeam", "独立", "历史"];

export const BODY_LABELS = {
  narrowbody: "窄体",
  widebody: "宽体",
  regional: "支线",
  freighter: "货机",
};

export const BODY_COLORS = {
  narrowbody: "#1B4F8C",
  widebody: "#3F7CB6",
  regional: "#E8A33D",
  freighter: "#7A8FA6",
};

export const PART_LABELS = { nose: "机头", wing: "机翼", tail: "尾翼" };

export const TIER_LABELS = {
  exact: "完全一致",
  family: "同厂商同系列",
  body_class: "同厂商同体级",
  manufacturer: "同厂商不同体级",
  none: "不同厂商",
  empty: "未选择",
};

export const ENGINE_TIER_LABELS = {
  exact: "完全一致",
  maker: "同厂商",
  none: "不同厂商",
  empty: "未选择",
  skipped: "未启用",
};

export const AIRLINE_TIER_LABELS = {
  exact: "完全一致",
  alliance: "同联盟",
  none: "不同航司",
  empty: "未选择",
  skipped: "未启用",
};

export const SPEC_LABELS = {
  engines: "发动机",
  wingspan_m: "翼展",
  length_m: "机长",
  seats: "座位",
  range_km: "航程",
  cruise_kmh: "巡航",
  mtow_kg: "最大起飞重量",
};

export const SPEC_UNITS = {
  wingspan_m: " m",
  length_m: " m",
  range_km: " km",
  cruise_kmh: " km/h",
  mtow_kg: " kg",
};

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function fmt(value, digits = 1) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : "0.0";
}

export function pct(raw) {
  return (Number(raw) * 100).toFixed(1);
}

export function niceDate(value) {
  if (!value) return "—";
  return String(value).replace("T", " ").slice(0, 16);
}

export function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

export function pickRandom(items, rng = Math.random) {
  if (!items.length) return null;
  return items[Math.floor(rng() * items.length)];
}

export function shuffle(items, rng = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function fullImage(id) {
  return `./img/full/${encodeURIComponent(id)}.webp`;
}
export function cropImage(id, part) {
  return `./img/crop/${encodeURIComponent(id)}__${part}.webp`;
}
export function thumbImage(id) {
  return `./img/thumb/${encodeURIComponent(id)}.webp`;
}
export function engineImage(id) {
  return `./img/engine/${encodeURIComponent(id)}.webp`;
}
export function brandLogo(manufacturer) {
  const slug = BRAND_SLUGS[manufacturer];
  return slug ? `./logos/brands/${slug}.png` : "";
}
export function airlineLogo(item) {
  return item && item.logo ? `./logos/airlines/${encodeURIComponent(item.logo)}` : "";
}
export function flagPath(code) {
  return code ? `./flags/${encodeURIComponent(String(code).toLowerCase())}.png` : "";
}

export function allianceLabel(code) {
  return ALLIANCE_LABELS[code] || code || "独立";
}

export function countryLabel(code, countriesMeta) {
  if (!code) return "";
  const info = countriesMeta && countriesMeta[String(code).toUpperCase()];
  return (info && (info.zh || info.en)) || String(code).toUpperCase();
}

export function countryBadge(code, countriesMeta) {
  if (!code) return "";
  const label = countryLabel(code, countriesMeta);
  const flag = flagPath(code);
  return `<span class="country">· ${escapeHtml(label)}<img class="flag" src="${flag}" alt="" onerror="this.style.display='none'"></span>`;
}

export function renderSpecCard(specs) {
  if (!specs || typeof specs !== "object") return "";
  const cells = [];
  for (const [key, label] of Object.entries(SPEC_LABELS)) {
    if (!(key in specs)) continue;
    const value = specs[key];
    let text;
    if (key === "seats") text = `${escapeHtml(String(value))} 座`;
    else if (typeof value === "number") text = `${Number(value)}${SPEC_UNITS[key] || ""}`;
    else text = escapeHtml(String(value));
    cells.push(`<div><span>${escapeHtml(label)}</span><b>${text}</b></div>`);
  }
  if (!cells.length) return "";
  return `<div class="spec-card"><p class="eyebrow">参数卡</p><div class="spec-grid">${cells.join("")}</div></div>`;
}

export function renderRankBlock(profile, records) {
  const rank = rankFor(profile);
  const bests = profile.bests || {};
  const bestTotal = Number((bests.total || {}).value || 0);
  const bestAvg = Number((bests.avg || {}).value || 0);
  const status = achievementStatus(profile, records);
  const badgeCount = status.filter((row) => row.unlocked).length;
  const nextText = `${escapeHtml(rank.next_name)} · ${rank.xp.toFixed(0)}/${rank.next_xp}`;
  const check = profile.checkride || {};
  const licenseText = profile.license_passed
    ? " · 📜 执照已通过"
    : Number(check.attempts || 0)
      ? ` · 执照 ${Number(check.attempts)} 次尝试`
      : "";
  return `
<div class="rank-card">
  <div class="rank-head"><b>${escapeHtml(rank.display_name)}</b><span>${nextText}</span></div>
  <div class="bar"><i style="width:${(rank.progress * 100).toFixed(1)}%"></i></div>
  <p class="note">最佳 ${bestTotal.toFixed(1)} · 平均 ${bestAvg.toFixed(1)} · 已玩 ${Number(profile.games_played || 0)} 局 · 徽章 ${badgeCount}/${status.length}${licenseText}</p>
</div>`;
}

export function renderDiagnostics(profile, windowSize = 10) {
  const diag = axisDiagnostics(profile, windowSize);
  const games = Math.max(0, ...Object.values(diag).filter(Boolean).map((info) => info.games));
  if (!games) {
    return `<div class="diag-card"><p class="eyebrow">能力诊断</p><p class="note">再打一局就会开始统计各轴表现。</p></div>`;
  }
  const labels = { model: "型号", year: "年份", place: "地点", engine: "发动机", airline: "涂装" };
  const rows = [];
  for (const axis of ["model", "year", "place", "engine", "airline"]) {
    const info = diag[axis];
    if ((axis === "engine" || axis === "airline") && !info) continue;
    const label = labels[axis];
    if (!info) {
      rows.push(`<div class="diag-row"><span>${label}</span><div class="diag-track"></div><b>—</b></div>`);
      continue;
    }
    const value = Math.min(1, Math.max(0, info.value));
    const trend = info.trend;
    let trendHtml = "";
    if (trend !== null && trend !== undefined) {
      if (trend > 0.005) trendHtml = `<em class="trend up">↑${(trend * 100).toFixed(1)}</em>`;
      else if (trend < -0.005) trendHtml = `<em class="trend down">↓${(Math.abs(trend) * 100).toFixed(1)}</em>`;
      else trendHtml = `<em class="trend">→</em>`;
    }
    rows.push(
      `<div class="diag-row"><span>${label}</span><div class="diag-track"><i style="width:${(value * 100).toFixed(1)}%"></i></div><b>${(value * 100).toFixed(0)}%</b>${trendHtml}</div>`
    );
  }
  return `<div class="diag-card"><p class="eyebrow">能力诊断 · 近 ${games} 局</p><div class="diag-rows">${rows.join("")}</div></div>`;
}

const TIER_ORDER = { gold: 0, silver: 1, bronze: 2 };

export function renderAchievementWall(profile, records) {
  const status = achievementStatus(profile, records);
  const rows = [...status].sort(
    (a, b) =>
      Number(b.unlocked) - Number(a.unlocked) ||
      (TIER_ORDER[a.tier] ?? 3) - (TIER_ORDER[b.tier] ?? 3) ||
      a.name.localeCompare(b.name)
  );
  const cards = rows.map((row) => {
    const unlocked = row.unlocked;
    const target = row.target || 1;
    const pctValue = Math.max(0, Math.min(1, row.current / target)) * 100;
    const state = unlocked
      ? `<em class="badge-state">已解锁</em>`
      : `<div class="badge-bar"><i style="width:${pctValue.toFixed(1)}%"></i></div><em class="badge-state">${Number(row.current).toFixed(0)}/${Number(row.target).toFixed(0)}${escapeHtml(row.unit)}</em>`;
    return `<div class="badge-card ${unlocked ? "" : "locked"} badge-${escapeHtml(row.tier)}" title="${escapeHtml(row.desc)}">
      <div class="badge-icon">${row.icon}</div>
      <b>${escapeHtml(row.name)}</b>
      <span>${escapeHtml(row.desc)}</span>
      ${state}
    </div>`;
  });
  return `<div class="badge-grid">${cards.join("")}</div>`;
}

export function renderAchievementFlash(rows) {
  if (!Array.isArray(rows) || !rows.length) return "";
  const names = rows.map((row) => `${row.icon || "🏅"} ${escapeHtml(row.name)}`).join("、");
  return `<div class="banner banner-achv">🏅 解锁成就：${names}</div>`;
}

// ---------------------------------------------------------------------------
// 轻量浏览器 UI 工具（toast / modal / lightbox）

let toastTimer = null;

export function showToast(message, kind = "") {
  const root = document.getElementById("toast-root");
  if (!root) return;
  root.textContent = message;
  root.className = `toast show ${kind}`.trim();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    root.className = "toast";
  }, 2800);
}

export function showModal(html, { wide = false, sheet = true } = {}) {
  const root = document.getElementById("modal-root");
  if (!root) return;
  root.innerHTML = `<div class="modal-backdrop">
    <div class="modal ${wide ? "modal-wide" : ""} ${sheet ? "modal-sheet" : ""}" role="dialog" aria-modal="true">
      <button class="icon-btn modal-close" type="button" data-close-modal="1" aria-label="关闭">✕</button>
      ${html}
    </div>
  </div>`;
  root.hidden = false;
  document.body.classList.add("no-scroll");
}

export function closeModal() {
  const root = document.getElementById("modal-root");
  if (!root) return;
  root.hidden = true;
  root.innerHTML = "";
  document.body.classList.remove("no-scroll");
}

export function openLightbox(src, alt = "", caption = "") {
  const root = document.getElementById("lightbox-root");
  if (!root) return;
  root.innerHTML = `<button class="icon-btn lightbox-close" type="button" data-close-lightbox="1" aria-label="关闭大图">✕</button>
    <figure><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"><figcaption>${escapeHtml(caption)}</figcaption></figure>`;
  root.hidden = false;
  document.body.classList.add("no-scroll");
}

export function closeLightbox() {
  const root = document.getElementById("lightbox-root");
  if (!root) return;
  root.hidden = true;
  root.innerHTML = "";
  const modal = document.getElementById("modal-root");
  if (!modal || modal.hidden) document.body.classList.remove("no-scroll");
}

// ---- 音效 ----
const audioCache = new Map();
export function makeSound(getMuted) {
  function play(name) {
    if (getMuted()) return;
    try {
      let audio = audioCache.get(name);
      if (!audio) {
        audio = new Audio(`./sfx/${name}.wav`);
        audio.preload = "auto";
        audioCache.set(name, audio);
      }
      audio.currentTime = 0;
      const promise = audio.play();
      if (promise && typeof promise.catch === "function") promise.catch(() => {});
    } catch (error) {
      // 浏览器禁止自动播放时忽略。
    }
  }
  return { play };
}

export function downloadText(filename, text, type = "application/json") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
