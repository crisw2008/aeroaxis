// AeroAxis 手机网页版：状态机、界面与交互。
// 所有题目数据来自构建期预计算的静态 JSON；进度保存在浏览器 localStorage。

import * as scoring from "./scoring.js";
import * as sampling from "./sampling.js";
import * as player from "./player.js";
import * as flavor from "./flavor.js";
import * as store from "./store.js";
import * as ui from "./ui.js";
import { countryFor } from "./geo.js";
import { initPlayMap, initResultMap, destroyMap } from "./map.js";
import {
  WARN_BEFORE_MS,
  dayKey,
  formatRemaining,
  formatUntilReset,
  isSaturday,
  limitMsForDate,
  msUntilNextMidnight,
  normalizeDailyUsage,
} from "./playtime.js";

const {
  escapeHtml,
  fmt,
  pct,
  niceDate,
  clamp,
  pickRandom,
  fullImage,
  cropImage,
  thumbImage,
  engineImage,
  brandLogo,
  airlineLogo,
  countryLabel,
  countryBadge,
  renderRankBlock,
  renderDiagnostics,
  renderAchievementWall,
  renderAchievementFlash,
  showToast,
  showModal,
  closeModal,
  openLightbox,
  closeLightbox,
  downloadText,
  allianceLabel,
  renderSpecCard,
} = ui;

const {
  PARTS,
  PART_LABELS,
  BRAND_LABELS_ZH,
  ALLIANCE_ORDER,
  BODY_LABELS,
  BODY_COLORS,
  TIER_LABELS,
  ENGINE_TIER_LABELS,
  AIRLINE_TIER_LABELS,
} = {
  PARTS: sampling.PARTS,
  PART_LABELS: ui.PART_LABELS,
  BRAND_LABELS_ZH: ui.BRAND_LABELS_ZH,
  ALLIANCE_ORDER: ui.ALLIANCE_ORDER,
  BODY_LABELS: ui.BODY_LABELS,
  BODY_COLORS: ui.BODY_COLORS,
  TIER_LABELS: ui.TIER_LABELS,
  ENGINE_TIER_LABELS: ui.ENGINE_TIER_LABELS,
  AIRLINE_TIER_LABELS: ui.AIRLINE_TIER_LABELS,
};

const ROUNDS_MIN = 1;
const ROUNDS_MAX = 10;
const MODEL_GROUP_THRESHOLD = 12;
const YEAR_SPAN_GUARD = 5;
const CHART_COLORS = [
  "#1B4F8C",
  "#3F7CB6",
  "#6FA3CF",
  "#9CC3DE",
  "#C9DDEB",
  "#E8A33D",
  "#C97B3D",
  "#7A8FA6",
  "#B8C4CE",
];

// 与 dataset.py 保持一致的展示顺序。
const FAMILY_ORDER = [
  "707", "717", "727", "737", "747", "757", "767", "777", "787",
  "A300", "A310", "A320", "A330", "A340", "A350", "A380",
  "MD-11", "DC-3", "Tu-154", "ATR 72", "E-Jet", "CRJ", "Dash 8",
];
const VARIANT_ORDER = {
  "707": ["Boeing 707"],
  "717": ["Boeing 717-200"],
  "727": ["Boeing 727-200"],
  "737": ["Boeing 737-200", "Boeing 737-400", "Boeing 737-800", "Boeing 737 MAX 8"],
  "747": ["Boeing 747-400", "Boeing 747-400F", "Boeing 747-8"],
  "757": ["Boeing 757-200"],
  "767": ["Boeing 767-300"],
  "777": ["Boeing 777-200", "Boeing 777-300ER", "Boeing 777F"],
  "787": ["Boeing 787-8", "Boeing 787-9"],
  "A300": ["Airbus A300"],
  "A310": ["Airbus A310"],
  A320: [
    "Airbus A318",
    "Airbus A319",
    "Airbus A320ceo",
    "Airbus A320neo",
    "Airbus A321ceo",
    "Airbus A321neo",
  ],
  A330: ["Airbus A330-200", "Airbus A330-200F", "Airbus A330-900"],
  A340: ["Airbus A340-300", "Airbus A340-600"],
  A350: ["Airbus A350-900", "Airbus A350-1000"],
  A380: ["Airbus A380-800"],
  "MD-11": ["McDonnell Douglas MD-11F"],
  "DC-3": ["Douglas DC-3"],
  "Tu-154": ["Tupolev Tu-154"],
  "ATR 72": ["ATR 72-600"],
  "E-Jet": ["Embraer E190"],
  CRJ: ["Bombardier CRJ900"],
  "Dash 8": ["De Havilland Dash 8 Q400"],
};

let D = null;
let sound = null;
let submitting = false;
let persistTimer = null;
let playtime = null;

const state = {
  phase: "setup",
  settings: store.defaultSettings(),
  profile: player.newProfile(),
  history: { games: [] },
  game: null,
  ui: { airlineQuery: "", airlineAlliance: "all" },
  collectionReturn: "setup",
  deferredInstallPrompt: null,
};

// ---------------------------------------------------------------------------
// 小工具

function textCompare(a, b) {
  const sa = String(a);
  const sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function naturalKey(text) {
  const tokens = String(text || "").match(/\d+|[^\d]+/g) || [];
  return tokens.map((token) => (/^\d+$/.test(token) ? Number(token) : token.toLowerCase()));
}

function compareNatural(a, b) {
  const left = naturalKey(a);
  const right = naturalKey(b);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    if (left[i] === undefined) return -1;
    if (right[i] === undefined) return 1;
    if (typeof left[i] === "number" && typeof right[i] === "number") {
      if (left[i] !== right[i]) return left[i] - right[i];
    } else {
      const diff = textCompare(left[i], right[i]);
      if (diff) return diff;
    }
  }
  return 0;
}

function compareManufacturerModels(a, b, family) {
  const order = VARIANT_ORDER[family] || [];
  const indexA = order.indexOf(a);
  const indexB = order.indexOf(b);
  if (indexA >= 0 && indexB >= 0) return indexA - indexB;
  if (indexA >= 0) return -1;
  if (indexB >= 0) return 1;
  return compareNatural(a, b);
}

function familyOrderIndex(family) {
  const index = FAMILY_ORDER.indexOf(family);
  return index >= 0 ? index : null;
}

function familyCompare(a, b) {
  const ia = familyOrderIndex(a);
  const ib = familyOrderIndex(b);
  if (ia !== null && ib !== null) return ia - ib;
  if (ia !== null) return -1;
  if (ib !== null) return 1;
  return textCompare(a, b);
}

function defaultGuess() {
  return {
    manufacturer: null,
    model: null,
    engineMaker: null,
    engine: null,
    airline: null,
    year: D ? D.yearMid : 1976,
    yearTouched: false,
    lat: null,
    lng: null,
  };
}

function clampInt(value, low, high) {
  const number = Number(value);
  if (!Number.isFinite(number)) return low;
  return Math.min(high, Math.max(low, Math.round(number)));
}

// ---------------------------------------------------------------------------
// 数据派生

function buildDerived(data) {
  const { records, airlines, countriesMeta, meta } = data;
  const catalog = sampling.buildModelCatalog(records);
  const uniqueModels = Object.values(catalog);
  const byId = new Map(records.map((record) => [record.id, record]));
  const years = records.map((record) => Number(record.year)).filter(Number.isFinite);
  const yearMin = Math.min(...years);
  const yearMax = Math.max(...years);
  const yearLow = yearMin === yearMax ? yearMin - YEAR_SPAN_GUARD : yearMin;
  const yearHigh = yearMin === yearMax ? yearMax + YEAR_SPAN_GUARD : yearMax;
  const yearMid = Math.floor((yearMin + yearMax) / 2);

  // 厂商选项卡：图片多的在前。
  const manufacturerCounts = new Map();
  for (const record of records) {
    manufacturerCounts.set(record.manufacturer, (manufacturerCounts.get(record.manufacturer) || 0) + 1);
  }
  const brandOptions = [...manufacturerCounts.entries()]
    .sort((a, b) => b[1] - a[1] || textCompare(a[0], b[0]))
    .map(([name, count]) => ({
      name,
      count,
      zh: BRAND_LABELS_ZH[name] || name,
      logo: brandLogo(name),
    }));

  const modelLayout = {};
  for (const brand of brandOptions) {
    const names = [
      ...new Set(
        records.filter((record) => record.manufacturer === brand.name).map((record) => record.model)
      ),
    ];
    const familyMap = new Map();
    for (const model of names) {
      const family = catalog[model]?.family || "其他";
      if (!familyMap.has(family)) familyMap.set(family, []);
      familyMap.get(family).push(model);
    }
    const families = [...familyMap.keys()].sort(familyCompare);
    const groups = families.map((family) => [
      family,
      [...familyMap.get(family)].sort((a, b) => compareManufacturerModels(a, b, family)),
    ]);
    const flat = groups.flatMap(([, models]) => models);
    modelLayout[brand.name] = {
      models: flat,
      groups,
      grouped: flat.length > MODEL_GROUP_THRESHOLD,
    };
  }

  // 发动机：按 ENGINE_MAKER 的登记顺序。
  const presentEngines = new Set();
  for (const record of records) {
    for (const engine of record.engine_families || []) presentEngines.add(engine);
  }
  const engineOptions = Object.keys(scoring.ENGINE_MAKER)
    .filter((engine) => presentEngines.has(engine))
    .concat(
      [...presentEngines]
        .filter((engine) => !(engine in scoring.ENGINE_MAKER))
        .sort(textCompare)
    );
  const engineMakers = [];
  for (const engine of engineOptions) {
    const maker = scoring.engineMaker(engine);
    if (maker && !engineMakers.includes(maker)) engineMakers.push(maker);
  }
  const enginesByMaker = {};
  for (const maker of engineMakers) {
    enginesByMaker[maker] = engineOptions.filter(
      (engine) => scoring.engineMaker(engine) === maker
    );
  }

  // 航司选项：按照片数从多到少。
  const airlineCounts = new Map();
  for (const record of records) {
    if (!record.airline) continue;
    airlineCounts.set(record.airline, (airlineCounts.get(record.airline) || 0) + 1);
  }
  const airlineNames = [...airlineCounts.keys()].sort(
    (a, b) => airlineCounts.get(b) - airlineCounts.get(a) || textCompare(a, b)
  );
  const airlineByKey = {};
  const airlineOptions = airlineNames.map((name) => {
    const raw = airlines[name] || {};
    const alliance = raw.alliance || "独立";
    const item = {
      key: name,
      name,
      count: airlineCounts.get(name) || 0,
      logo: raw.logo || "",
      logo_kind: raw.logo_kind || "monogram",
      alliance,
      allianceLabel: allianceLabel(alliance),
      country: raw.country || "",
      country_zh: raw.country_zh || "",
      hubs: Array.isArray(raw.hubs) ? raw.hubs : [],
    };
    airlineByKey[name] = item;
    return item;
  });

  const specsByModel = {};
  const firstRecordByModel = {};
  for (const record of records) {
    if (!record.model) continue;
    if (!firstRecordByModel[record.model]) firstRecordByModel[record.model] = record;
    if (record.specs && !specsByModel[record.model]) specsByModel[record.model] = record.specs;
  }

  // 开始页统计（厂商按图片数，体级/年代按机型数）。
  const byManufacturer = {};
  for (const [name, count] of [...manufacturerCounts.entries()].sort(
    (a, b) => b[1] - a[1] || textCompare(a[0], b[0])
  )) {
    byManufacturer[name] = count;
  }
  const modelsByBody = { narrowbody: 0, widebody: 0, regional: 0, freighter: 0 };
  const decadeCounts = new Map();
  for (const model of uniqueModels) {
    if (model.body_class in modelsByBody) modelsByBody[model.body_class] += 1;
    const year = Number(model.year);
    if (Number.isFinite(year)) {
      const key = `${Math.floor(year / 10) * 10}s`;
      decadeCounts.set(key, (decadeCounts.get(key) || 0) + 1);
    }
  }
  const modelsByDecade = [...decadeCounts.entries()]
    .sort((a, b) => Number.parseInt(a[0], 10) - Number.parseInt(b[0], 10))
    .reduce((result, [key, value]) => {
      result[key] = value;
      return result;
    }, {});

  return {
    records,
    airlines,
    countriesMeta,
    meta,
    catalog,
    byId,
    uniqueModels,
    brandOptions,
    modelLayout,
    brandNames: new Set(brandOptions.map((brand) => brand.name)),
    engineOptions,
    engineMakers,
    enginesByMaker,
    airlineOptions,
    airlineByKey,
    airlineNames: [...airlineNames].sort(textCompare),
    airlineCounts,
    specsByModel,
    firstRecordByModel,
    yearMin,
    yearMax,
    yearLow,
    yearHigh,
    yearMid,
    modelCount: uniqueModels.length,
    engineCount: records.filter((record) => (record.engine_families || []).length).length,
    stats: {
      images: records.length,
      models: uniqueModels.length,
      manufacturers: manufacturerCounts.size,
      year_min: yearMin,
      year_max: yearMax,
      by_manufacturer: byManufacturer,
      models_by_body_class: modelsByBody,
      models_by_decade: modelsByDecade,
    },
    difficulty: sampling.difficultyTable(records),
    popularity: sampling.modelPopularityTable(records),
  };
}

// ---------------------------------------------------------------------------
// 档案与对局持久化

function refreshProfile() {
  const raw = store.loadProfileRaw();
  state.profile = player.normalizeProfile(raw || player.newProfile());
  return state.profile;
}

function persistProfile(profile) {
  state.profile = profile;
  store.saveProfile(profile);
}

function currentRecord() {
  const game = state.game;
  if (!game || !game.orderIds || !game.orderIds[game.roundIdx]) return null;
  return D.byId.get(game.orderIds[game.roundIdx]) || null;
}

function sanitizeGuess(raw) {
  const guess = defaultGuess();
  if (!raw || typeof raw !== "object") return guess;
  if (typeof raw.manufacturer === "string" && D.brandNames.has(raw.manufacturer)) {
    guess.manufacturer = raw.manufacturer;
  }
  if (typeof raw.model === "string" && D.catalog[raw.model]) {
    guess.model = raw.model;
    guess.manufacturer = D.catalog[raw.model].manufacturer;
  }
  if (typeof raw.engineMaker === "string" && D.engineMakers.includes(raw.engineMaker)) {
    guess.engineMaker = raw.engineMaker;
  }
  if (typeof raw.engine === "string" && scoring.ENGINE_MAKER[raw.engine]) {
    guess.engine = raw.engine;
    guess.engineMaker = scoring.engineMaker(raw.engine);
  }
  if (typeof raw.airline === "string" && D.airlineByKey[raw.airline]) {
    guess.airline = raw.airline;
  }
  const year = Number(raw.year);
  if (Number.isFinite(year)) guess.year = clampInt(year, D.yearLow, D.yearHigh);
  guess.yearTouched = Boolean(raw.yearTouched);
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  if (
    raw.lat !== null &&
    raw.lng !== null &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  ) {
    guess.lat = lat;
    guess.lng = lng;
  }
  return guess;
}

function sanitizeRevealed(raw, game) {
  const list = Array.isArray(raw) ? raw.filter((part) => PARTS.includes(part)) : [];
  const unique = [...new Set(list)];
  if (!unique.length && game.parts[game.roundIdx]) unique.push(game.parts[game.roundIdx]);
  return unique;
}

function hydrateGame(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (!Array.isArray(raw.orderIds) || !raw.orderIds.length) return null;
  if (!raw.orderIds.every((id) => typeof id === "string" && D.byId.has(id))) return null;
  const orderIds = [...raw.orderIds];
  const rawResults = Array.isArray(raw.results) ? raw.results : [];
  const results = rawResults.filter((item) => item && typeof item === "object");
  if (results.length > orderIds.length) return null;
  for (let i = 0; i < results.length; i += 1) {
    if (results[i].record_id && results[i].record_id !== orderIds[i]) return null;
  }
  let parts = Array.isArray(raw.parts)
    ? raw.parts.filter((part) => PARTS.includes(part)).slice(0, orderIds.length)
    : [];
  while (parts.length < orderIds.length) parts.push(pickRandom(PARTS));

  let roundIdx = clampInt(raw.roundIdx, 0, orderIds.length - 1);
  let reviewIdx = clampInt(raw.reviewIdx, 0, Math.max(0, results.length - 1));
  let phase = ["playing", "result", "review", "summary"].includes(raw.phase)
    ? raw.phase
    : "playing";
  if (!results.length && phase !== "playing") phase = "playing";
  if (phase === "result" && !results[roundIdx]) phase = results.length ? "summary" : "playing";
  if (phase === "review" && !results[reviewIdx]) phase = results.length ? "summary" : "playing";
  if (phase === "summary" && !results.length) return null;
  if (roundIdx >= results.length && (phase === "result" || phase === "review")) {
    roundIdx = Math.max(0, results.length - 1);
  }
  const game = {
    version: 1,
    token: raw.token ?? Date.now(),
    orderIds,
    parts,
    roundIdx,
    mode: {
      expert: Boolean(raw.mode && raw.mode.expert),
      airline: Boolean(raw.mode && raw.mode.airline),
      flavor: !raw.mode || raw.mode.flavor !== false,
    },
    checkride: Boolean(raw.checkride),
    hintsLeft: raw.checkride ? 0 : clampInt(raw.hintsLeft ?? 1, 0, 1),
    roundFreeReveals: clampInt(raw.roundFreeReveals ?? 0, 0, 3),
    revealed: [],
    guess: sanitizeGuess(raw.guess),
    results,
    phase,
    reviewIdx,
    achievementsFlash: Array.isArray(raw.achievementsFlash) ? raw.achievementsFlash : [],
    summary: raw.summary && typeof raw.summary === "object" ? raw.summary : null,
    endedEarly: Boolean(raw.endedEarly),
    paused: Boolean(raw.paused),
  };
  game.revealed = sanitizeRevealed(raw.revealed, game);
  if (phase === "summary" && game.summary && !game.summary.recorded) game.summary = null;
  return game;
}

function serializeGame(game) {
  return {
    version: 1,
    token: game.token,
    orderIds: [...game.orderIds],
    parts: [...game.parts],
    roundIdx: game.roundIdx,
    mode: { ...game.mode },
    checkride: Boolean(game.checkride),
    hintsLeft: game.hintsLeft,
    roundFreeReveals: game.roundFreeReveals,
    revealed: [...game.revealed],
    guess: { ...game.guess },
    results: game.results,
    phase: game.phase,
    reviewIdx: game.reviewIdx,
    achievementsFlash: game.achievementsFlash || [],
    summary: game.summary || null,
    endedEarly: Boolean(game.endedEarly),
    paused: Boolean(game.paused),
  };
}

function saveActiveGame() {
  if (!state.game) return;
  store.saveActive(serializeGame(state.game));
}

function persistSoon() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    saveActiveGame();
  }, 100);
}

function flushPersist() {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  saveActiveGame();
}

// ---------------------------------------------------------------------------
// 开局 / 提交 / 推进

function resetRoundState(game) {
  game.guess = defaultGuess();
  game.revealed = game.parts[game.roundIdx] ? [game.parts[game.roundIdx]] : [];
  game.roundFreeReveals = 0;
  state.ui.airlineQuery = "";
  state.ui.airlineAlliance = "all";
}

function startNewGame({ rounds = null, checkride = false } = {}) {
  const settings = state.settings;
  const expertMode = Boolean(settings.expertMode && D.engineCount > 0);
  if (settings.expertMode && D.engineCount === 0) settings.expertMode = false;
  const eligible = expertMode
    ? new Set(D.records.filter((record) => (record.engine_families || []).length).map((record) => record.id))
    : null;
  const poolSize = eligible ? eligible.size : D.records.length;
  if (!poolSize) {
    showToast("题库为空，无法开始游戏。", "error");
    return;
  }
  let target = checkride ? player.CHECKRIDE_ROUNDS : Number(rounds ?? settings.rounds);
  target = clampInt(target, 1, ROUNDS_MAX);
  target = Math.max(1, Math.min(target, poolSize));

  const order = sampling.pickRounds(D.records, target, {
    history: state.history,
    difficulty: D.difficulty,
    popularity: D.popularity,
    eligibleIds: eligible,
  });
  if (!order.length) {
    showToast("抽题失败，请刷新页面重试。", "error");
    return;
  }
  const parts = sampling.choosePartSequence(order.length);
  state.history = sampling.recordGame(state.history, D.records, order, { parts });
  store.saveHistory(state.history);

  const game = {
    version: 1,
    token: Date.now(),
    orderIds: order.map((index) => D.records[index].id),
    parts,
    roundIdx: 0,
    mode: {
      expert: expertMode,
      airline: Boolean(settings.airlineMode),
      flavor: settings.flavor !== false,
    },
    checkride: Boolean(checkride),
    hintsLeft: checkride ? 0 : 1,
    roundFreeReveals: 0,
    revealed: [],
    guess: defaultGuess(),
    results: [],
    phase: "playing",
    reviewIdx: 0,
    achievementsFlash: [],
    summary: null,
    endedEarly: false,
    paused: false,
  };
  state.game = game;
  resetRoundState(game);
  state.phase = "playing";
  saveActiveGame();
  render();
  window.scrollTo({ top: 0, behavior: "auto" });
  sound.play("page");
}

function advanceRound() {
  const game = state.game;
  if (!game) return;
  if (game.roundIdx + 1 >= game.orderIds.length) {
    enterSummary();
    return;
  }
  game.roundIdx += 1;
  game.revealed = game.parts[game.roundIdx] ? [game.parts[game.roundIdx]] : [];
  resetRoundState(game);
  game.achievementsFlash = [];
  game.phase = "playing";
  game.paused = false;
  state.phase = "playing";
  saveActiveGame();
  render();
  window.scrollTo({ top: 0, behavior: "auto" });
  sound.play("page");
}

function enterSummary() {
  const game = state.game;
  if (!game) return;
  if (!game.results.length) {
    showToast("还没有已提交的回合。");
    return;
  }
  game.endedEarly = game.endedEarly || false;
  game.phase = "summary";
  game.paused = false;
  state.phase = "summary";
  saveActiveGame();
  sound.play("page");
  render();
  window.scrollTo({ top: 0, behavior: "auto" });
}

function endEarly() {
  const game = state.game;
  if (!game || !game.results.length) return;
  const finished = game.results.length;
  const total = game.orderIds.length;
  const ok = window.confirm(
    `已提交 ${finished} / ${total} 回合。提前结束只结算这 ${finished} 个已猜回合，未提交的回合不计分。确定结算吗？`
  );
  if (!ok) return;
  game.endedEarly = true;
  enterSummary();
}

function recordSummaryIfNeeded() {
  const game = state.game;
  if (!game || !game.results.length) return;
  if (game.summary && game.summary.recorded) return;
  let profile = player.normalizeProfile(store.loadProfileRaw() || player.newProfile());
  const beforeRank = player.rankFor(profile);
  const beforeBest = Number((profile.bests && profile.bests.total && profile.bests.total.value) || 0);
  profile = player.applyGame(profile, game.results, null, Boolean(game.checkride));
  const synced = player.syncAchievements(profile, D.records);
  profile = synced.profile;
  persistProfile(profile);
  const afterRank = player.rankFor(profile);
  const total = game.results.reduce((sum, result) => sum + Number(result.total || 0), 0);
  const average = total / game.results.length;
  game.summary = {
    recorded: true,
    best: Number(profile.bests.total.value) > beforeBest,
    rankup:
      afterRank.index > beforeRank.index || afterRank.prestige > beforeRank.prestige,
    pass: Boolean(
      game.checkride &&
        game.results.length >= player.CHECKRIDE_ROUNDS &&
        average >= player.CHECKRIDE_PASS_AVG
    ),
    achievements: synced.newly,
    endedEarly: Boolean(game.endedEarly),
  };
  saveActiveGame();
  if (game.summary.best) sound.play("best");
  else if (game.summary.rankup) sound.play("rankup");
}

function submitGuess() {
  if (submitting) return;
  const game = state.game;
  if (!game || state.phase !== "playing") return;
  const record = currentRecord();
  if (!record) return;
  const guess = game.guess;
  if (!guess.model) {
    showToast("请选择具体机型。", "warn");
    focusSection("model-section");
    return;
  }
  if (!guess.yearTouched) {
    showToast("请拖动年份滑杆或输入首飞年份。", "warn");
    focusSection("year-section");
    return;
  }
  if (game.mode.expert && !guess.engine) {
    showToast("请选择发动机厂商与系列。", "warn");
    focusSection("engine-section");
    return;
  }
  if (game.mode.airline && !guess.airline) {
    showToast("请选择涂装所属航司。", "warn");
    focusSection("airline-section");
    return;
  }
  if (!Number.isFinite(guess.lat) || !Number.isFinite(guess.lng)) {
    showToast("请在地图上点击选择地点。", "warn");
    focusSection("map-section");
    return;
  }
  const guessMeta = D.catalog[guess.model];
  if (!guessMeta) {
    showToast("所选题型不在题库中，请重新选择。", "error");
    return;
  }
  submitting = true;
  try {
    const freeReveals = Number(game.roundFreeReveals || 0);
    const paidParts = Math.max(1, game.revealed.length - freeReveals);
    const guessAlliance = guess.airline ? D.airlineByKey[guess.airline]?.alliance ?? "独立" : null;
    const trueAlliance = D.airlineByKey[record.airline]?.alliance ?? "独立";
    const trueCountry = record.true_country || countryFor(record.latitude, record.longitude);
    const guessCountry = countryFor(guess.lat, guess.lng);
    const result = scoring.scoreRound({
      guessMeta,
      guessYear: guess.year,
      guessLat: guess.lat,
      guessLng: guess.lng,
      truth: record,
      revealedParts: paidParts,
      guessCountry,
      trueCountry,
      guessEngine: game.mode.expert ? guess.engine : null,
      expert: Boolean(game.mode.expert),
      guessAirline: game.mode.airline ? guess.airline : null,
      airlineMode: Boolean(game.mode.airline),
      guessAlliance,
      trueAlliance,
      difficulty: Number(record.difficulty ?? D.difficulty[record.id] ?? 1.0),
    });
    result.record_id = record.id;
    result.guess_model = guess.model;
    result.guess_year = guess.year;
    result.guess_latlng = { lat: guess.lat, lng: guess.lng };
    result.revealed_parts = game.revealed.length;
    result.free_reveals = freeReveals;
    result.hint_used = freeReveals > 0;

    game.results.push(result);
    let profile = player.normalizeProfile(store.loadProfileRaw() || player.newProfile());
    profile = player.applyRound(profile, record, result);
    const synced = player.syncAchievements(profile, D.records);
    profile = synced.profile;
    persistProfile(profile);
    game.achievementsFlash = synced.newly;
    game.phase = "result";
    game.paused = false;
    state.phase = "result";
    saveActiveGame();
    render();
    window.scrollTo({ top: 0, behavior: "auto" });
    if (result.model_tier === "exact" && result.total >= 80) sound.play("exact");
    else if (result.total >= 60) sound.play("partial");
    else sound.play("wrong");
  } catch (error) {
    console.error(error);
    showToast(`提交失败：${error.message}`, "error");
  } finally {
    submitting = false;
  }
}

function focusSection(id) {
  const target = document.getElementById(id);
  if (!target) return;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.classList.add("attention");
  setTimeout(() => target.classList.remove("attention"), 1200);
}

// ---------------------------------------------------------------------------
// 顶部栏与全局导航

function updateSoundIcon() {
  const button = document.getElementById("sound-toggle");
  if (!button) return;
  const muted = Boolean(state.settings.muted);
  button.textContent = muted ? "🔇" : "🔈";
  button.title = muted ? "开启音效" : "关闭音效";
  button.setAttribute("aria-label", muted ? "开启音效" : "关闭音效");
  button.classList.toggle("muted", muted);
}

function updateTopbar() {
  const home = document.getElementById("home-btn");
  if (home) home.hidden = state.phase === "setup";
  updateSoundIcon();
  document.title =
    state.phase === "setup"
      ? "AeroAxis · 飞机三轴猜谜"
      : state.phase === "playing"
        ? `回合 ${state.game ? state.game.roundIdx + 1 : ""}/${state.game ? state.game.orderIds.length : ""} · AeroAxis`
        : state.phase === "result"
          ? "答案揭晓 · AeroAxis"
          : state.phase === "review"
            ? "复盘 · AeroAxis"
            : state.phase === "summary"
              ? "本局复盘 · AeroAxis"
              : state.phase === "collection"
                ? "我的机库 · AeroAxis"
                : "AeroAxis";
}

function scrollTop() {
  window.scrollTo({ top: 0, behavior: "auto" });
}

function goHome() {
  if (state.game && ["playing", "result", "review", "summary"].includes(state.phase)) {
    state.game.paused = true;
    saveActiveGame();
  } else if (state.phase === "collection" && state.game && !state.phase.startsWith("summary")) {
    // 从记录册回首页：如果上局还在，保持暂停。
    if (state.game.phase !== "playing" && state.game.phase !== "result" && state.game.phase !== "review" && state.game.phase !== "summary") {
      state.game.paused = true;
      saveActiveGame();
    }
  }
  state.phase = "setup";
  destroyMap();
  render();
  scrollTop();
}

function resumePausedGame() {
  const game = state.game;
  if (!game) return;
  game.paused = false;
  if (!["playing", "result", "review", "summary"].includes(game.phase)) game.phase = "playing";
  if (game.phase === "summary" && !game.results.length) {
    game.phase = "playing";
  }
  state.phase = game.phase;
  saveActiveGame();
  render();
  scrollTop();
}

function clearActiveGame() {
  flushPersist();
  state.game = null;
  store.clearActive();
}

// ---------------------------------------------------------------------------
// 设置页

function updateHomeDynamicUi() {
  const settings = state.settings;
  const actual = Math.max(
    1,
    Math.min(
      settings.rounds,
      settings.expertMode ? D.engineCount : D.records.length
    )
  );
  const readout = document.getElementById("rounds-readout");
  if (readout) readout.textContent = `${settings.rounds} 回合`;
  const note = document.getElementById("rounds-note");
  if (note) {
    note.innerHTML = `本局实际 <b>${actual}</b> 回合；按图片数量与热门度加权，空客/波音出现更多，同一局不重复系列。`;
  }
  const range = document.getElementById("rounds-range");
  if (range) range.value = String(settings.rounds);
}

function renderChartsHtml() {
  const stats = D.stats;
  const items = Object.entries(stats.by_manufacturer);
  const total = items.reduce((sum, [, count]) => sum + count, 0) || 1;
  let cursor = 0;
  const stops = [];
  items.forEach(([, count], index) => {
    const width = (count / total) * 100;
    stops.push(`${CHART_COLORS[index % CHART_COLORS.length]} ${cursor.toFixed(3)}% ${(cursor + width).toFixed(3)}%`);
    cursor += width;
  });
  const legend = items
    .map(
      ([name, count], index) =>
        `<li><i style="background:${CHART_COLORS[index % CHART_COLORS.length]}"></i><span>${escapeHtml(name)}</span><b>${count}</b><em>${((count / total) * 100).toFixed(1)}%</em></li>`
    )
    .join("");
  const donut = `<div class="chart-block">
    <p class="eyebrow">题库构成 · 厂商（按照片数）</p>
    <div class="donut-wrap">
      <div class="donut" style="background: conic-gradient(${stops.join(", ")})"><div class="donut-hole"><b>${stats.images}</b><span>张照片</span></div></div>
      <ul class="legend">${legend}</ul>
    </div>
  </div>`;

  const bodyCounts = stats.models_by_body_class;
  const bodyTop = Math.max(1, ...Object.values(bodyCounts));
  const bodyBars = `<div class="chart-block">
    <p class="eyebrow">机型体级</p>
    <div class="bars">${["narrowbody", "widebody", "regional", "freighter"]
      .map(
        (key) =>
          `<div class="bar-row"><span>${BODY_LABELS[key]}</span><div class="bar-track"><i style="width:${((bodyCounts[key] || 0) / bodyTop * 100).toFixed(1)}%;background:${BODY_COLORS[key]}"></i></div><b>${bodyCounts[key] || 0}</b></div>`
      )
      .join("")}</div>
    <p class="chart-foot">“每款 ≥8 张”让同一机型可换航司反复出现，但同局不会重复系列。</p>
  </div>`;

  const decades = [];
  for (let decade = 1930; decade <= 2010; decade += 10) decades.push(`${decade}s`);
  const decadeCounts = stats.models_by_decade;
  const decadeTop = Math.max(1, ...Object.values(decadeCounts));
  const decadeBars = `<div class="chart-block chart-span">
    <p class="eyebrow">首飞年代分布 · 机型数</p>
    <div class="decades">${decades
      .map((decade) => {
        const count = decadeCounts[decade] || 0;
        return `<div class="decade"><b>${count}</b><i style="height:${Math.max(4, (count / decadeTop) * 100).toFixed(1)}%"></i><span>${decade}</span></div>`;
      })
      .join("")}</div>
  </div>`;

  return `<div class="chart-grid">${donut}${bodyBars}${decadeBars}</div>`;
}

function rulesHtml() {
  return `<div class="rules">
    <div class="rule"><b>型号 = 具体机型</b><p>如 A320ceo、737-800，不是“空客”“波音”这样的厂商名，也不是系列名。</p></div>
    <div class="rule"><b>年份 = 该型号首飞年</b><p>不是单机出厂年、拍摄年或退役年；滑杆范围由题库首飞年自动生成。</p></div>
    <div class="rule"><b>地点 = 涂装航司总部</b><p>不是拍摄地、注册地，也不是制造商总部；制造商总部只作降权补偿。</p></div>
    <p class="note">权重：型号 ${Math.round(scoring.W_MODEL * 100)}% · 年份 ${Math.round(scoring.W_YEAR * 100)}% · 地点 ${Math.round(scoring.W_PLACE * 100)}%；多看一个部位会让整回合总分打折（×${scoring.REVEAL_FACTORS[2].toFixed(2)} / ×${scoring.REVEAL_FACTORS[3].toFixed(2)}）。开启专家 / 涂装模式会追加发动机 / 涂装轴并自动重分配权重；机长执照检查固定 ${player.CHECKRIDE_ROUNDS} 回合、禁用提示券、平均 ${player.CHECKRIDE_PASS_AVG.toFixed(0)} 分及格。</p>
  </div>`;
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.navigator.standalone === true
  );
}

function installHelpHtml() {
  return `<p class="eyebrow">安装到手机主屏幕</p>
    <h2 class="modal-title">像 App 一样打开 AeroAxis</h2>
    <div class="help-steps">
      <p><b>iPhone / iPad（Safari）</b><br>点浏览器的「分享」按钮，选择「添加到主屏幕」。</p>
      <p><b>Android（Chrome / Edge）</b><br>打开浏览器菜单（⋮），选择「安装应用」或「添加到主屏幕」。</p>
      <p><b>微信 / QQ 内置浏览器</b><br>先点右上角「在浏览器中打开」，再按上面的方法添加。</p>
    </div>
    <p class="note">安装后可以全屏游玩；已访问过的图片和页面会尽量离线保存，但重新开局时仍需要联网加载新图片与地图瓦片。</p>
    <p class="note">注意：如果你是通过临时公网链接（*.trycloudflare.com）打开的，安装后的图标会在电脑上的启动窗口关闭后失效。想长期像 App 一样使用，请先把 <code>web/</code> 部署到免费静态托管，再从固定网址安装。</p>`;
}

function resumeCardHtml() {
  const game = state.game;
  if (!game || !game.paused) return "";
  const label =
    game.phase === "summary"
      ? "上一局复盘还在"
      : game.phase === "review"
        ? "上一局复盘还没看完"
        : `未完成的对局 · 第 ${game.roundIdx + 1} / ${game.orderIds.length} 回合`;
  return `<div class="resume-card">
    <div><p class="eyebrow">继续上局</p><b>${escapeHtml(label)}</b><span>${game.checkride ? "机长执照检查" : "普通对局"} · ${game.results.length} 回合已提交</span></div>
    <div class="resume-actions">
      <button type="button" class="btn btn-primary btn-small" data-action="resume-game">继续</button>
      <button type="button" class="btn btn-ghost btn-small" data-action="discard-paused">放弃</button>
    </div>
  </div>`;
}

function renderSetup(app) {
  refreshProfile();
  const settings = state.settings;
  settings.rounds = clamp(Number(settings.rounds) || 5, ROUNDS_MIN, ROUNDS_MAX);
  settings.expertMode = Boolean(settings.expertMode && D.engineCount > 0);
  settings.airlineMode = Boolean(settings.airlineMode && D.airlineCounts.size > 0);
  const stats = D.stats;
  const expertAvailable = D.engineCount > 0;
  const airlineAvailable = D.airlineCounts.size > 0;
  const poolSize = settings.expertMode ? D.engineCount : D.records.length;
  const actual = Math.max(1, Math.min(settings.rounds, poolSize));
  const check = state.profile.checkride || {};
  const attempts = Number(check.attempts || 0);
  const passed = Number(check.passed || 0);
  const bestAvg = Number(check.best_avg || 0);
  const checkStatus = passed
    ? `已通过 · 最佳平均 ${bestAvg.toFixed(1)} 分`
    : attempts
      ? `未通过 · 尝试 ${attempts} 次 · 最佳平均 ${bestAvg.toFixed(1)} 分`
      : "尚未参加";
  const installed = isStandalone();
  const storageNote = store.storagePersistent()
    ? ""
    : `<p class="banner banner-warn">当前浏览器禁止本地存储：可以玩，但刷新后进度不会保存。</p>`;

  const toggle = (key, title, desc, checked, disabled = false) => `
    <label class="toggle-row ${disabled ? "disabled" : ""}">
      <span class="toggle-text"><b>${title}</b><small>${desc}</small></span>
      <input type="checkbox" data-setting="${key}" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}>
      <span class="switch" aria-hidden="true"></span>
    </label>`;

  app.innerHTML = `<section class="screen setup-screen">
    <div class="hero">
      <p class="eyebrow">看局部 · 认机型 · 定年代 · 找总部</p>
      <h1 class="title title-home">AeroAxis</h1>
      <p class="subtitle"><span class="lead">飞机三轴猜谜</span>：每回合只看客机照片的一个局部，猜<span class="lead">具体机型</span>、<span class="lead">该型号首飞年份</span>、<span class="lead">涂装航司总部</span>。</p>
      <div class="hero-actions">
        <button type="button" class="btn btn-secondary btn-small" data-action="open-collection">📖 我的记录册</button>
        <span class="pill">${state.profile.games_played || 0} 局 · ${stats.images} 道题</span>
      </div>
    </div>
    ${storageNote}
    ${renderRankBlock(state.profile, D.records)}
    <div class="chips">
      <div><b>${stats.models}</b><span>款机型</span></div>
      <div><b>${stats.images}</b><span>张照片</span></div>
      <div><b>${stats.manufacturers}</b><span>家厂商</span></div>
      <div><b>${stats.year_min}–${stats.year_max}</b><span>首飞年跨度</span></div>
    </div>
    ${resumeCardHtml()}
    <div class="card settings-card">
      <p class="eyebrow">玩法设置</p>
      ${toggle("expertMode", "专家模式：加试发动机轴", "每回合多猜一项发动机厂商 / 系列；自动重分配权重。", settings.expertMode, !expertAvailable)}
      ${!expertAvailable ? '<p class="note">题库没有发动机数据，专家模式不可用。</p>' : ""}
      ${toggle("airlineMode", "涂装模式：加试航司识别", "每回合从 Logo 选项卡里选出航司；猜中同联盟给部分分。", settings.airlineMode, !airlineAvailable)}
      ${toggle("flavor", "叙事模式：机坪情境文案", "每回合显示天气 / 机位 / 时段等拍机情境，不影响评分。", settings.flavor !== false)}
    </div>
    <div class="card rounds-card">
      <div class="row-between"><p class="eyebrow">每局回合数</p><b id="rounds-readout" class="rounds-value">${settings.rounds} 回合</b></div>
      <input id="rounds-range" class="range" type="range" min="${ROUNDS_MIN}" max="${ROUNDS_MAX}" step="1" value="${settings.rounds}" aria-label="每局回合数">
      <p class="note" id="rounds-note">本局实际 <b>${actual}</b> 回合；按图片数量与热门度加权，空客/波音出现更多，同一局不重复系列。</p>
    </div>
    <button type="button" class="btn btn-primary btn-block btn-lg" data-action="start-game">▶ 开始游戏</button>
    <div class="card checkride-card">
      <p class="eyebrow">机长执照检查</p>
      <p class="note">固定 ${player.CHECKRIDE_ROUNDS} 回合 · 禁用提示券 · 平均 ${player.CHECKRIDE_PASS_AVG.toFixed(0)} 分及格（${checkStatus}）。</p>
      <button type="button" class="btn btn-secondary btn-block" data-action="start-checkride">🎖 开始执照检查</button>
    </div>
    <details class="fold card">
      <summary><span>游戏规则</span><em>点击展开 / 收起</em></summary>
      <div class="fold-body">${rulesHtml()}</div>
    </details>
    <details class="fold card">
      <summary><span>题库一览</span><em>点击展开 / 收起</em></summary>
      <div class="fold-body">${renderChartsHtml()}</div>
    </details>
    <div class="install-card card">
      ${
        installed
          ? '<p class="note">✅ 已安装到主屏幕，可以从桌面图标直接打开。</p>'
          : '<button type="button" class="btn btn-secondary btn-block" data-action="install-app">📲 安装到手机主屏幕</button>'
      }
    </div>
    <p class="note footnote">网页版 · 进度保存在当前浏览器 · 图片来自 Wikimedia Commons，许可与署名见答案页。封面音乐未随网页版分发。<br>每日游玩时间：周日–周五 30 分钟，周六 60 分钟（打开页面并处于前台时计时；剩余 5 分钟会提醒）。</p>
  </section>`;
}

// ---------------------------------------------------------------------------
// 回合页：可局部刷新的片段

function yearNote(year, touched) {
  return touched
    ? `猜测：${year} 年`
    : `猜测：${year} 年 · 请拖动滑杆或直接输入年份（初始位置只是年份轴中点）`;
}

function renderCropsHtml() {
  const game = state.game;
  const record = currentRecord();
  if (!game || !record) return "";
  const revealed = game.revealed.filter((part) => PARTS.includes(part));
  if (!revealed.length) return "";
  const cards = revealed
    .map((part) => {
      const label = PART_LABELS[part] || part;
      const src = cropImage(record.id, part);
      return `<figure class="crop-card">
        <button type="button" class="image-button crop-btn" data-action="lightbox" data-src="${src}" data-caption="${escapeHtml(label)}局部 · 点击看大图">
          <img src="${src}" alt="${escapeHtml(label)}局部" loading="eager" decoding="async">
        </button>
        <figcaption><b>${escapeHtml(label)}</b> · 点击看大图</figcaption>
      </figure>`;
    })
    .join("");
  return `<div class="crop-grid ${revealed.length === 1 ? "single" : ""}" style="--cols:${revealed.length}">${cards}</div>`;
}

function renderRevealHtml() {
  const game = state.game;
  if (!game) return "";
  const revealed = game.revealed.filter((part) => PARTS.includes(part));
  const freeReveals = Number(game.roundFreeReveals || 0);
  const hintsLeft = Number(game.hintsLeft || 0);
  const paidParts = Math.max(1, revealed.length - freeReveals);
  const factor = scoring.revealFactor(paidParts);
  let actions = "";
  if (revealed.length < 3) {
    const nextFactor = scoring.revealFactor(Math.min(3, paidParts + 1));
    actions += `<button type="button" class="btn btn-outline btn-small" data-action="reveal-part">🔍 再看一个部位（本回合 ×${nextFactor.toFixed(2)}）</button>`;
    if (!game.checkride) {
      actions += `<button type="button" class="btn btn-outline btn-small" data-action="use-hint" ${hintsLeft <= 0 ? "disabled" : ""}>🎟 提示券：免费揭示一个部位（本局剩 ${hintsLeft} 次）</button>`;
    }
  }
  let hintNote;
  if (hintsLeft <= 0 && freeReveals === 0) {
    hintNote = game.checkride ? "本局禁用提示券。" : "提示券已用完。";
  } else {
    hintNote = "提示券每局 1 次，免费揭示不扣部位系数。";
  }
  const freeNote = freeReveals ? `（含提示券免费 ${freeReveals} 个）` : "";
  return `${actions ? `<div class="reveal-actions">${actions}</div>` : ""}
    <p class="note">当前部位系数 ×${factor.toFixed(2)} · 已揭示 ${revealed.length} / 3${freeNote}　|　${hintNote}</p>`;
}

function modelButtonHtml(model, selected) {
  return `<button type="button" class="chip-btn model-btn ${selected ? "selected" : ""}" data-action="pick-model" data-model="${escapeHtml(model)}">${escapeHtml(model)}</button>`;
}

function modelSelectedNote(guess) {
  return guess.model
    ? `已选：<b>${escapeHtml(guess.model)}</b>`
    : "请选择具体机型。";
}

function renderModelSectionHtml() {
  const game = state.game;
  if (!game) return "";
  const guess = game.guess;
  const brands = D.brandOptions
    .map(
      (brand) => `<button type="button" class="brand-btn ${guess.manufacturer === brand.name ? "selected" : ""}" data-action="pick-manufacturer" data-manufacturer="${escapeHtml(brand.name)}" title="${escapeHtml(brand.zh)}">
        ${brand.logo ? `<img src="${brand.logo}" alt="" loading="lazy">` : `<span class="brand-fallback">${escapeHtml(brand.name.slice(0, 2))}</span>`}
        <span>${escapeHtml(brand.name)}</span>
      </button>`
    )
    .join("");
  let body = "";
  if (!guess.manufacturer) {
    body = `<p class="note">点一个厂商 Logo；只选厂商不选具体机型不能提交。</p>`;
  } else {
    const layout = D.modelLayout[guess.manufacturer];
    if (!layout) {
      body = `<p class="note">该厂商下暂无具体机型。</p>`;
    } else if (layout.grouped) {
      body = layout.groups
        .map(
          ([family, models]) =>
            `<div class="model-group"><p class="group-label">系列 ${escapeHtml(family)}</p><div class="model-grid">${models
              .map((model) => modelButtonHtml(model, guess.model === model))
              .join("")}</div></div>`
        )
        .join("");
    } else {
      body = `<div class="model-grid">${layout.models
        .map((model) => modelButtonHtml(model, guess.model === model))
        .join("")}</div>`;
    }
    body += `<p class="note" id="model-selected">${modelSelectedNote(guess)}</p>`;
  }
  return `<p class="section-label">机型 · 先选厂商，再选具体型号</p>
    <div class="brand-grid">${brands}</div>
    <div class="model-body">${body}</div>`;
}

function renderEngineSectionHtml() {
  const game = state.game;
  const record = currentRecord();
  if (!game || !record) return "";
  const guess = game.guess;
  const makers = D.engineMakers
    .map(
      (maker) =>
        `<button type="button" class="chip-btn ${guess.engineMaker === maker ? "selected" : ""}" data-action="pick-engine-maker" data-maker="${escapeHtml(maker)}">${escapeHtml(maker)}</button>`
    )
    .join("");
  let families = "";
  if (guess.engineMaker) {
    families = `<p class="group-label">${escapeHtml(guess.engineMaker)} 发动机系列</p>
      <div class="model-grid">${(D.enginesByMaker[guess.engineMaker] || [])
        .map(
          (engine) =>
            `<button type="button" class="chip-btn engine-btn ${guess.engine === engine ? "selected" : ""}" data-action="pick-engine" data-engine="${escapeHtml(engine)}">${escapeHtml(engine)}</button>`
        )
        .join("")}</div>`;
  }
  let note;
  if (guess.engine) note = `已选：<b>${escapeHtml(guess.engine)}</b>（${escapeHtml(guess.engineMaker || scoring.engineMaker(guess.engine) || "")}）`;
  else if (!guess.engineMaker) note = "先点一个发动机厂商。";
  else note = "请选择发动机系列。";
  return `<p class="section-label">发动机 · 先选厂商，再选系列</p>
    <figure class="engine-figure">
      <button type="button" class="image-button engine-btn-img" data-action="lightbox" data-src="${engineImage(record.id)}" data-caption="发动机局部 · 点击看大图">
        <img src="${engineImage(record.id)}" alt="发动机局部" loading="lazy" decoding="async">
      </button>
      <figcaption>发动机局部 · 只看短舱与发动机外形</figcaption>
    </figure>
    <div class="model-grid">${makers}</div>
    ${families}
    <p class="note" id="engine-selected">${note}</p>`;
}

function airlineSelectedHtml(guess) {
  if (!guess.airline) return `从上面的 Logo 选项卡里选一个航司。`;
  const item = D.airlineByKey[guess.airline];
  return `已选：<b>${escapeHtml(guess.airline)}</b>${item ? `（${escapeHtml(item.allianceLabel)}）` : ""}`;
}

function airlineFilteredOptions() {
  const query = (state.ui.airlineQuery || "").trim().toLowerCase();
  const alliance = state.ui.airlineAlliance || "all";
  return D.airlineOptions.filter((option) => {
    if (alliance !== "all" && option.alliance !== alliance) return false;
    if (!query) return true;
    const haystack = [
      option.name,
      option.country_zh,
      option.country,
      option.allianceLabel,
      ...(option.hubs || []),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
}

function airlineListHtml() {
  const items = airlineFilteredOptions();
  if (!items.length) return `<p class="note airline-empty">没有匹配的航司，换个关键词或联盟筛选试试。</p>`;
  const guess = state.game ? state.game.guess : { airline: null };
  return items
    .map((option) => {
      const initials =
        option.name
          .split(/\s+/)
          .slice(0, 3)
          .map((word) => word[0] || "")
          .join("")
          .toUpperCase() || "?";
      const media = option.logo
        ? `<img src="${escapeHtml(airlineLogo(option))}" alt="" loading="lazy">`
        : `<span class="airline-fallback">${escapeHtml(initials)}</span>`;
      const meta = [option.country_zh || option.country, option.allianceLabel]
        .filter(Boolean)
        .join(" · ");
      return `<button type="button" class="airline-option ${guess.airline === option.name ? "selected" : ""}" data-action="pick-airline" data-airline="${escapeHtml(option.name)}">
        <span class="airline-logo-box">${media}</span>
        <span class="airline-text"><b>${escapeHtml(option.name)}</b><small>${escapeHtml(meta)}</small></span>
      </button>`;
    })
    .join("");
}

function airlineFiltersHtml() {
  const current = state.ui.airlineAlliance || "all";
  const filters = [
    ["all", "全部"],
    ...ALLIANCE_ORDER.map((code) => [code, allianceLabel(code)]),
  ];
  return filters
    .map(
      ([code, label]) =>
        `<button type="button" class="filter-chip ${current === code ? "selected" : ""}" data-action="airline-alliance" data-alliance="${escapeHtml(code)}">${escapeHtml(label)}</button>`
    )
    .join("");
}

function renderAirlineSectionHtml() {
  if (!state.game) return "";
  const guess = state.game.guess;
  return `<p class="section-label">涂装 · 这是哪家航司</p>
    <p class="note" id="airline-selected">${airlineSelectedHtml(guess)}</p>
    <input id="airline-search" class="search-input" type="search" placeholder="搜索航司 / 国家 / 联盟" value="${escapeHtml(state.ui.airlineQuery || "")}" autocomplete="off" aria-label="搜索航司">
    <div class="filter-row">${airlineFiltersHtml()}</div>
    <div class="airline-list" id="airline-list">${airlineListHtml()}</div>`;
}

function renderYearSectionHtml() {
  const game = state.game;
  if (!game) return "";
  const guess = game.guess;
  const year = clampInt(guess.year, D.yearLow, D.yearHigh);
  return `<p class="section-label">首飞年份</p>
    <div class="card year-card">
      <div class="year-control">
        <button type="button" class="step-btn" data-action="year-step" data-delta="-1" aria-label="年份减一">−</button>
        <div class="year-value">
          <input id="year-number" type="number" inputmode="numeric" min="${D.yearLow}" max="${D.yearHigh}" step="1" value="${year}" aria-label="首飞年份">
          <small>年</small>
        </div>
        <button type="button" class="step-btn" data-action="year-step" data-delta="1" aria-label="年份加一">+</button>
      </div>
      <input id="year-range" class="range" type="range" min="${D.yearLow}" max="${D.yearHigh}" step="1" value="${year}" aria-label="猜测首飞年份">
      <p class="note" id="year-note">${yearNote(year, guess.yearTouched)}</p>
    </div>`;
}

function mapStatusText(guess) {
  if (Number.isFinite(guess.lat) && Number.isFinite(guess.lng)) {
    return `已选：${guess.lat.toFixed(4)}, ${guess.lng.toFixed(4)}（WGS-84）· 点地图可改选`;
  }
  return "尚未选点：请在地图上点击选择地点，选点后才能提交。";
}

function renderPlaying(app) {
  const game = state.game;
  if (!game) {
    state.phase = "setup";
    renderSetup(app);
    return;
  }
  const record = currentRecord();
  if (!record) {
    state.phase = "setup";
    renderSetup(app);
    return;
  }
  const totalRounds = game.orderIds.length;
  const roundNo = game.roundIdx + 1;
  const extras = [];
  if (game.mode.expert) extras.push("发动机");
  if (game.mode.airline) extras.push("涂装航司");
  const extraAxis = extras.length ? `，加试${extras.join("、")}` : "";
  const difficulty = Number(record.difficulty ?? D.difficulty[record.id] ?? 1.0);
  const eyebrow = game.checkride
    ? `机长执照检查 · 回合 ${roundNo} / ${totalRounds}`
    : `回合 ${roundNo} / ${totalRounds} · 观察`;
  const scene =
    game.mode.flavor && game.parts[game.roundIdx]
      ? flavor.scenario(game.token, game.roundIdx, game.parts[game.roundIdx], record)
      : null;
  const progress = (roundNo / totalRounds) * 100;

  app.innerHTML = `<section class="screen playing-screen">
    <p class="eyebrow">${escapeHtml(eyebrow)}</p>
    <h1 class="title">这架飞机，是什么型号？</h1>
    <p class="subtitle">看局部 → 猜具体机型、首飞年份、航司总部${escapeHtml(extraAxis)}</p>
    <div class="progress"><div class="progress-bar" style="width:${progress.toFixed(1)}%"></div></div>
    ${game.checkride ? `<p class="note checkride-note">🎖 执照检查：本局禁用提示券，${player.CHECKRIDE_ROUNDS} 回合平均 ${player.CHECKRIDE_PASS_AVG.toFixed(0)} 分及格。</p>` : ""}
    <div class="round-tools">
      <div class="difficulty-badge">难度 ${sampling.difficultyStars(difficulty)} <b>×${difficulty.toFixed(2)}</b><span> · 难题给分更高</span></div>
      ${
        game.checkride
          ? ""
          : `<button type="button" class="btn btn-ghost btn-small end-btn" data-action="end-early" ${game.results.length ? "" : "disabled"}>⏹ 提前结束</button>`
      }
    </div>
    ${scene ? `<p class="flavor">${escapeHtml(scene.line)}</p>` : ""}
    <section id="crops-section">${renderCropsHtml()}</section>
    <section id="reveal-section">${renderRevealHtml()}</section>
    <section id="model-section">${renderModelSectionHtml()}</section>
    <section id="year-section">${renderYearSectionHtml()}</section>
    ${game.mode.expert ? `<section id="engine-section">${renderEngineSectionHtml()}</section>` : ""}
    ${game.mode.airline ? `<section id="airline-section">${renderAirlineSectionHtml()}</section>` : ""}
    <section id="map-section">
      <p class="section-label">涂装航司总部 · 在地图上点选</p>
      <div class="map-wrap"><div id="map" class="map-box"></div></div>
      <p class="note" id="map-status">${escapeHtml(mapStatusText(game.guess))}</p>
    </section>
    <div class="action-bar">
      <div class="action-inner">
        <button type="button" class="btn btn-primary btn-block btn-lg" data-action="submit-guess">▶ 提交猜测</button>
      </div>
    </div>
  </section>`;

  initPlayingMap();
}

function initPlayingMap() {
  const el = document.getElementById("map");
  if (!el) return;
  const game = state.game;
  try {
    initPlayMap(el, {
      initial:
        game && Number.isFinite(game.guess.lat) && Number.isFinite(game.guess.lng)
          ? { lat: game.guess.lat, lng: game.guess.lng }
          : null,
      onPick: (lat, lng) => {
        const active = state.game;
        if (!active) return;
        active.guess.lat = lat;
        active.guess.lng = lng;
        saveActiveGame();
        const status = document.getElementById("map-status");
        if (status) status.textContent = mapStatusText(active.guess);
      },
    });
  } catch (error) {
    console.error(error);
    el.innerHTML = `<div class="map-error">地图组件载入失败：${escapeHtml(error.message)}</div>`;
  }
}

// 局部刷新：只更新需要变化的区块，地图实例不会重建。
function rerenderCropsAndReveal() {
  const crops = document.getElementById("crops-section");
  if (crops) crops.innerHTML = renderCropsHtml();
  const reveal = document.getElementById("reveal-section");
  if (reveal) reveal.innerHTML = renderRevealHtml();
}

function updateModelSelectionUi() {
  const game = state.game;
  if (!game) return;
  const section = document.getElementById("model-section");
  if (!section) return;
  section.querySelectorAll(".model-btn").forEach((button) => {
    button.classList.toggle("selected", button.dataset.model === game.guess.model);
  });
  const note = document.getElementById("model-selected");
  if (note) note.innerHTML = modelSelectedNote(game.guess);
}

function updateEngineSelectionUi() {
  const game = state.game;
  if (!game) return;
  const section = document.getElementById("engine-section");
  if (!section) return;
  section.querySelectorAll(".engine-btn").forEach((button) => {
    button.classList.toggle("selected", button.dataset.engine === game.guess.engine);
  });
  const note = document.getElementById("engine-selected");
  if (note) {
    const guess = game.guess;
    if (guess.engine) note.innerHTML = `已选：<b>${escapeHtml(guess.engine)}</b>（${escapeHtml(guess.engineMaker || scoring.engineMaker(guess.engine) || "")}）`;
    else if (guess.engineMaker) note.textContent = "请选择发动机系列。";
    else note.textContent = "先点一个发动机厂商。";
  }
}

function updateAirlineList() {
  const list = document.getElementById("airline-list");
  if (list) list.innerHTML = airlineListHtml();
}

function updateAirlineSelectionUi() {
  const game = state.game;
  if (!game) return;
  const list = document.getElementById("airline-list");
  if (list) {
    list.querySelectorAll(".airline-option").forEach((button) => {
      button.classList.toggle("selected", button.dataset.airline === game.guess.airline);
    });
  }
  const note = document.getElementById("airline-selected");
  if (note) note.innerHTML = airlineSelectedHtml(game.guess);
}

function updateYearUi(options = {}) {
  const game = state.game;
  if (!game) return;
  const guess = game.guess;
  const year = clampInt(guess.year, D.yearLow, D.yearHigh);
  const range = document.getElementById("year-range");
  if (range) range.value = String(year);
  if (!options.keepNumberInput) {
    const number = document.getElementById("year-number");
    if (number) number.value = String(year);
  }
  const note = document.getElementById("year-note");
  if (note) note.textContent = yearNote(year, guess.yearTouched);
}

function setYear(year, { fromNumberInput = false } = {}) {
  const game = state.game;
  if (!game) return;
  game.guess.year = clampInt(year, D.yearLow, D.yearHigh);
  game.guess.yearTouched = true;
  updateYearUi({ keepNumberInput: fromNumberInput });
  if (fromNumberInput) persistSoon();
  else saveActiveGame();
}

// ---------------------------------------------------------------------------
// 答案页

function hintSections(hint) {
  const sections = {};
  for (const raw of String(hint || "").split("【")) {
    const segment = raw.trim();
    if (!segment) continue;
    let key;
    let text;
    if (segment.includes("】")) {
      const index = segment.indexOf("】");
      key = segment.slice(0, index).trim();
      text = segment.slice(index + 1).trim();
    } else {
      key = "提示";
      text = segment;
    }
    sections[key] = text;
  }
  return sections;
}

function hintHtml(hint) {
  const segments = String(hint || "")
    .split("【")
    .map((segment) => segment.trim())
    .filter(Boolean);
  const list = segments.length ? segments : [String(hint || "").trim()];
  return `<div class="hint-card">${list.map((segment) => `<p>【${escapeHtml(segment)}</p>`).join("")}</div>`;
}

function learnHtml(record, result) {
  const sections = hintSections(record.visual_hint || "");
  const guessedModel = result.guess_model || "未选择";
  const guessedMeta = D.catalog[result.guess_model || ""];
  const guessedTier = TIER_LABELS[result.model_tier] || "";
  const guessedLine =
    guessedMeta && guessedMeta.model !== record.model
      ? `${escapeHtml(guessedModel)}（${escapeHtml(guessedTier)}）`
      : escapeHtml(guessedModel);
  const guessCountryText = result.guess_country
    ? countryLabel(result.guess_country, D.countriesMeta)
    : "海上/未识别";
  const trueCountryText = result.true_country
    ? countryLabel(result.true_country, D.countriesMeta)
    : "未知";
  const siblings = Object.values(D.catalog)
    .filter((meta) => meta.model !== record.model && meta.family === record.family)
    .sort((a, b) => Number(a.year) - Number(b.year))
    .slice(0, 5);
  const siblingHtml =
    siblings
      .map((meta) => `<span class="learn-chip">${escapeHtml(meta.model)} · ${meta.year}</span>`)
      .join("") || '<span class="learn-chip">同系列暂无其他收录型号</span>';
  const modelBlock =
    escapeHtml(sections["型号识别"]) || "观察机身长度、发动机数量/位置、翼尖形状与舱门布局。";
  const yearBlock =
    escapeHtml(sections["年代推断"]) || "用发动机代际、翼尖与驾驶舱窗形判断设计年代。";
  const airlineBlock =
    escapeHtml(sections["航司推断"]) || "先认尾翼/机身涂装，再把航司对到总部城市。";
  return `<div class="learn-card">
    <div class="learn-compare">
      <div><span>你猜</span><b>${guessedLine}</b><em>${escapeHtml(String(result.guess_year))} 年 · ${escapeHtml(guessCountryText)}</em></div>
      <div><span>正确</span><b>${escapeHtml(record.model)}</b><em>${record.year} 年 · ${escapeHtml(record.airline)} · ${escapeHtml(record.airline_hq_name)} ${countryBadge(result.true_country, D.countriesMeta)}</em></div>
      <p class="learn-tag">地点：${result.country_match ? "国家匹配" : "国家不匹配"} · 距离 ${Math.round(result.d_km).toLocaleString()} km；ΔT ${result.dt} 年。</p>
    </div>
    <div class="learn-grid">
      <div class="learn-block"><b>机型辨识</b><p>${modelBlock}</p></div>
      <div class="learn-block"><b>年代定位</b><p>${yearBlock}</p></div>
      <div class="learn-block"><b>航司与地点</b><p>${airlineBlock}</p></div>
    </div>
    <p class="learn-siblings"><b>同系列易混：</b>${siblingHtml}</p>
  </div>`;
}

function resultScoreCardsHtml(record, result) {
  const weightMap = scoring.weights(Boolean(result.engine_expert), Boolean(result.airline_mode));
  const cards = [];
  cards.push(`<div class="score-card"><p>型号 · ${Math.round(weightMap.model * 100)}%</p><b>${pct(result.model_raw)}</b><span>${escapeHtml(TIER_LABELS[result.model_tier] || "")}</span></div>`);
  cards.push(`<div class="score-card"><p>年份 · ${Math.round(weightMap.year * 100)}%</p><b>${pct(result.year_raw)}</b><span>Δt ${result.dt} 年</span></div>`);
  cards.push(`<div class="score-card"><p>地点 · ${Math.round(weightMap.place * 100)}%</p><b>${pct(result.place_raw)}</b><span>${result.country_match ? "同国" : "错国/未知"} · d ${Math.round(result.d_km).toLocaleString()} km</span></div>`);
  if (result.airline_mode) {
    const trueItem = D.airlineByKey[record.airline];
    const alliance = trueItem ? trueItem.allianceLabel : allianceLabel(D.airlines?.[record.airline]?.alliance || "独立");
    cards.push(`<div class="score-card"><p>涂装 · ${Math.round(weightMap.airline * 100)}%</p><b>${pct(result.airline_raw)}</b><span>${escapeHtml(AIRLINE_TIER_LABELS[result.airline_tier] || "")} · ${escapeHtml(record.airline)}（${escapeHtml(alliance)}）</span></div>`);
  }
  if (result.engine_expert) {
    cards.push(`<div class="score-card"><p>发动机 · ${Math.round(weightMap.engine * 100)}%</p><b>${pct(result.engine_raw)}</b><span>${escapeHtml(ENGINE_TIER_LABELS[result.engine_tier] || "")} · ${escapeHtml((result.true_engines || []).join(" / "))}</span></div>`);
  }
  const difficulty = Number(result.difficulty ?? 1.0);
  cards.push(`<div class="score-card total"><p>本回合总分</p><b>${fmt(result.total)}</b><span>难度 ${sampling.difficultyStars(difficulty)} ×${difficulty.toFixed(2)} · 部位 ×${Number(result.factor).toFixed(2)}</span></div>`);
  return `<div class="scores">${cards.join("")}</div>`;
}

function resultMapHtml(result, record) {
  const guess = result.guess_latlng || {};
  if (!Number.isFinite(Number(guess.lat)) || !Number.isFinite(Number(guess.lng))) return "";
  return `<section class="result-map-section">
    <p class="section-label">地图复盘</p>
    <div class="map-wrap"><div id="result-map" class="map-box result-map"></div></div>
    <div class="map-legend"><span><i style="background:#E8A33D"></i>你的选择</span><span><i style="background:#1B4F8C"></i>正确答案</span></div>
  </section>`;
}

function renderResult(app, { review = false } = {}) {
  const game = state.game;
  const fallback = () => {
    state.phase = game && game.results.length ? "summary" : "setup";
    render();
  };
  if (!game) {
    fallback();
    return;
  }
  const index = review ? game.reviewIdx : game.roundIdx;
  const result = game.results[index];
  if (!result) {
    fallback();
    return;
  }
  const record = D.byId.get(result.record_id || game.orderIds[index]);
  if (!record) {
    fallback();
    return;
  }
  const totalRounds = game.orderIds.length;
  const roundNo = index + 1;
  const isLast = roundNo >= totalRounds;
  const eyebrow = review
    ? `复盘 · 第 ${roundNo} / ${totalRounds} 回合`
    : `第 ${roundNo} / ${totalRounds} 回合 · 揭晓`;
  const flash = review ? "" : renderAchievementFlash(game.achievementsFlash);
  const learnNeeded =
    Number(result.base_total ?? result.total ?? 100) < 60 || result.model_tier !== "exact";
  const author = record.author || "未署名";
  const full = fullImage(record.id);
  const sourceAttribution = record.source_url
    ? `<a href="${escapeHtml(record.source_url)}" target="_blank" rel="noopener">Wikimedia Commons</a>`
    : "Wikimedia Commons";

  app.innerHTML = `<section class="screen result-screen">
    <div class="header-row">
      <div>
        <p class="eyebrow">${escapeHtml(eyebrow)}</p>
        ${review ? `<h1 class="title title-small">答案与复盘</h1>` : ""}
      </div>
      ${review ? `<button type="button" class="btn btn-ghost btn-small" data-action="back-summary">← 返回总复盘</button>` : ""}
    </div>
    ${flash}
    <figure class="result-figure">
      <button type="button" class="image-button result-image-btn" data-action="lightbox" data-src="${full}" data-caption="${escapeHtml(record.model)} · 点击看大图">
        <img class="result-img" src="${full}" alt="${escapeHtml(record.model)}" decoding="async">
      </button>
      <figcaption>整机照片 · 点击看大图</figcaption>
    </figure>
    <div class="answer">
      <div class="fact fact-model"><p class="eyebrow">机型</p><b>${escapeHtml(record.model)}</b></div>
      <div class="fact"><p class="eyebrow">首飞</p><b>${record.year}<span class="unit"> 年</span></b></div>
      <div class="fact"><p class="eyebrow">航司 / 总部</p><b>${escapeHtml(record.airline_hq_name)}</b><span class="fact-meta">${escapeHtml(record.airline)} 涂装 ${countryBadge(result.true_country, D.countriesMeta)}</span></div>
    </div>
    ${renderSpecCard(D.specsByModel[record.model])}
    ${resultScoreCardsHtml(record, result)}
    ${resultMapHtml(result, record)}
    ${
      result.free_reveals
        ? `<p class="note">提示券：其中 ${Number(result.free_reveals)} 个部位免费揭示，不进入部位系数。</p>`
        : ""
    }
    ${
      learnNeeded
        ? `<section><p class="section-label">补课卡 · 这题怎么记</p>${learnHtml(record, result)}</section>`
        : ""
    }
    <section>
      <p class="section-label">推理链 · 下次怎么看出来</p>
      ${hintHtml(record.visual_hint || "")}
    </section>
    <p class="attribution">图片来源：${escapeHtml(author)} · ${escapeHtml(record.license || "许可见原页")} · ${sourceAttribution}</p>
    ${review ? `<button type="button" class="btn btn-secondary btn-block" data-action="back-summary">← 返回总复盘</button>` : ""}
    <div class="action-bar">
      <div class="action-inner">
        ${
          review
            ? `<button type="button" class="btn btn-primary btn-block btn-lg" data-action="back-summary">← 返回总复盘</button>`
            : `<button type="button" class="btn btn-primary btn-block btn-lg" data-action="next-round">${isLast ? "▶ 结束游戏" : "▶ 下一回合"}</button>`
        }
      </div>
    </div>
  </section>`;

  const mapEl = document.getElementById("result-map");
  if (mapEl) {
    try {
      const guess = result.guess_latlng || {};
      initResultMap(mapEl, {
        markers: [
          {
            lat: Number(guess.lat),
            lng: Number(guess.lng),
            color: "#E8A33D",
            popup: "你的选择",
          },
          {
            lat: Number(record.latitude),
            lng: Number(record.longitude),
            color: "#1B4F8C",
            popup: "正确答案",
          },
        ],
        line: [
          [Number(guess.lat), Number(guess.lng)],
          [Number(record.latitude), Number(record.longitude)],
        ],
      });
    } catch (error) {
      console.error(error);
      mapEl.innerHTML = `<div class="map-error">地图载入失败：${escapeHtml(error.message)}</div>`;
    }
  }
}

// ---------------------------------------------------------------------------
// 总复盘

function weightsTextForResults(results) {
  const expert = results.some((result) => result.engine_expert);
  const airline = results.some((result) => result.airline_mode);
  const dict = scoring.weights(expert, airline);
  const parts = [
    `型号 ${Math.round(dict.model * 100)}%`,
    `年份 ${Math.round(dict.year * 100)}%`,
    `地点 ${Math.round(dict.place * 100)}%`,
  ];
  if (dict.engine) parts.push(`发动机 ${Math.round(dict.engine * 100)}%`);
  if (dict.airline) parts.push(`涂装 ${Math.round(dict.airline * 100)}%`);
  return parts.join(" · ");
}

function renderSummary(app) {
  const game = state.game;
  if (!game || !game.results.length) {
    state.phase = "setup";
    if (state.game) clearActiveGame();
    renderSetup(app);
    return;
  }
  recordSummaryIfNeeded();
  refreshProfile();
  const results = game.results;
  const rounds = results.length;
  const total = results.reduce((sum, result) => sum + Number(result.total || 0), 0);
  const average = rounds ? total / rounds : 0;
  const exactCount = results.filter((result) => result.model_tier === "exact").length;
  const summary = game.summary || {};
  const profile = state.profile;
  const rank = player.rankFor(profile);
  const checkride = Boolean(game.checkride);
  const title = checkride ? "机长执照检查" : "本局复盘";
  const eyebrowText = checkride ? "执照检查 · 结果" : "对局结束";
  const weightsText = weightsTextForResults(results);
  let summaryLine;
  if (game.endedEarly) {
    summaryLine = `提前结束 · 已结算 ${rounds} / 原定 ${game.orderIds.length} 回合 · ${weightsText}`;
  } else if (checkride) {
    summaryLine = `${rounds} 回合 · ${weightsText} · 平均 ${player.CHECKRIDE_PASS_AVG.toFixed(0)} 分及格`;
  } else {
    summaryLine = `${rounds} 回合 · ${weightsText} · 部位系数已计入单回合总分`;
  }
  let banner = "";
  if (summary.best) banner = "🎉 新纪录：本局总分刷新了你的个人最佳";
  else if (summary.rankup) banner = `🎖 晋级：${rank.display_name}`;
  const bannerHtml = banner ? `<div class="banner">${escapeHtml(banner)}</div>` : "";
  let checkrideBanner = "";
  if (checkride) {
    if (summary.pass) {
      checkrideBanner = `<div class="banner banner-pass">🎖 机长执照检查：通过！平均 ${average.toFixed(1)} 分（及格线 ${player.CHECKRIDE_PASS_AVG.toFixed(0)}）</div>`;
    } else {
      checkrideBanner = `<div class="banner banner-fail">🎖 机长执照检查：未通过 · 平均 ${average.toFixed(1)} / ${player.CHECKRIDE_PASS_AVG.toFixed(1)}</div>`;
    }
  }
  const narrative = game.mode.flavor
    ? flavor.summaryLine(total, average, exactCount, rounds, rank.display_name)
    : "";
  const narrativeHtml = narrative ? `<p class="flavor">${escapeHtml(narrative)}</p>` : "";
  const achvHtml = renderAchievementFlash(summary.achievements || []);
  const roundCards = results
    .map((result, index) => {
      const record = D.byId.get(result.record_id);
      if (!record) return "";
      const difficulty = Number(result.difficulty ?? 1.0);
      return `<button type="button" class="round-card" data-action="review-round" data-index="${index}">
        <img src="${thumbImage(record.id)}" alt="${escapeHtml(record.model)}" loading="lazy" decoding="async">
        <span class="round-card-body">
          <b>${escapeHtml(record.model)}</b>
          <small>${escapeHtml(record.airline)} · 首飞 ${record.year}</small>
          <small>本回合 <em>${fmt(result.total)}</em> 分 · 难度 ×${difficulty.toFixed(2)} · 部位 ×${Number(result.factor).toFixed(2)}</small>
        </span>
        <span class="round-card-arrow">解析 →</span>
      </button>`;
    })
    .join("");

  const actions = checkride
    ? `<button type="button" class="btn btn-primary" data-action="retry-checkride">🎖 再考一次</button>
       <button type="button" class="btn btn-secondary" data-action="go-home-clear">← 返回开始页</button>
       <button type="button" class="btn btn-secondary" data-action="open-collection">📖 我的记录册</button>`
    : `<button type="button" class="btn btn-primary" data-action="play-again">▶ 再来一局</button>
       <button type="button" class="btn btn-secondary" data-action="adjust-rounds">调整回合数</button>
       <button type="button" class="btn btn-secondary" data-action="open-collection">📖 我的记录册</button>`;

  app.innerHTML = `<section class="screen summary-screen">
    <div class="hero">
      <p class="eyebrow">${eyebrowText}</p>
      <h1 class="title">${title}</h1>
      <p class="subtitle">${escapeHtml(summaryLine)}</p>
    </div>
    <div class="stats-grid">
      <div class="stat-card"><p class="stat-value">${total.toFixed(1)}</p><p class="stat-label">总分（含难度）</p></div>
      <div class="stat-card"><p class="stat-value">${average.toFixed(1)}</p><p class="stat-label">平均分（含难度）</p></div>
      <div class="stat-card"><p class="stat-value">${exactCount}</p><p class="stat-label">机型完全命中</p></div>
      <div class="stat-card"><p class="stat-value">${player.unlockedCount(profile, D.records)}/${D.modelCount}</p><p class="stat-label">机库已收集</p></div>
    </div>
    ${bannerHtml}
    ${checkrideBanner}
    ${achvHtml}
    ${narrativeHtml}
    ${renderRankBlock(profile, D.records)}
    ${renderDiagnostics(profile)}
    <p class="section-label">逐回合 · 点卡片查看解析</p>
    <div class="round-list">${roundCards}</div>
    <div class="summary-actions">${actions}</div>
  </section>`;
}

// ---------------------------------------------------------------------------
// 记录册 / 机库

function profileLooksValid(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  if (raw.profile && typeof raw.profile === "object") return profileLooksValid(raw.profile);
  return ["version", "games_played", "rounds_played", "xp", "models", "bests"].some(
    (key) => key in raw
  );
}

function importProfileObject(raw, sourceLabel) {
  const source = raw && raw.profile && typeof raw.profile === "object" ? raw.profile : raw;
  if (!profileLooksValid(source)) {
    showToast(`${sourceLabel} 不是有效的 AeroAxis 存档。`, "error");
    return false;
  }
  const profile = player.normalizeProfile(source);
  const synced = player.syncAchievements(profile, D.records);
  persistProfile(synced.profile);
  showToast(`已导入${sourceLabel}。`, "ok");
  return true;
}

function exportProfile() {
  refreshProfile();
  const date = new Date();
  const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  downloadText(`AeroAxis-save-${stamp}.json`, JSON.stringify(state.profile, null, 2));
  showToast("存档已导出。");
}

function importProfileFromFile() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json,.json";
  input.onchange = () => {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let parsed;
      try {
        parsed = JSON.parse(String(reader.result || ""));
      } catch (error) {
        showToast("无法读取：文件不是合法 JSON。", "error");
        return;
      }
      const ok = window.confirm("导入存档会覆盖当前记录册进度，确定吗？");
      if (!ok) return;
      if (importProfileObject(parsed, "存档文件")) {
        if (state.phase === "collection") render();
      }
    };
    reader.onerror = () => showToast("读取文件失败。", "error");
    reader.readAsText(file);
  };
  input.click();
}

async function importPcSave() {
  try {
    const response = await fetch(new URL("../data/pc-save.json", import.meta.url), { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const raw = await response.json();
    const ok = window.confirm("导入电脑版存档会覆盖当前记录册进度，确定吗？");
    if (!ok) return;
    if (importProfileObject(raw, "电脑版存档")) {
      if (state.phase === "collection") render();
    }
  } catch (error) {
    showToast("没有找到电脑版存档（data/pc-save.json）。", "error");
  }
}

function resetProfile() {
  const ok = window.confirm(
    "确定重置本机记录册吗？段位、成就、机库与航司图鉴都会清零，进行中的对局也会清除。"
  );
  if (!ok) return;
  store.removeJSON(store.KEYS.profile);
  store.removeJSON(store.KEYS.history);
  store.removeJSON(store.KEYS.active);
  state.profile = player.newProfile();
  state.history = { games: [] };
  state.game = null;
  state.collectionReturn = "setup";
  showToast("本机档案已重置。", "ok");
  if (state.phase === "collection") render();
  else {
    state.phase = "setup";
    render();
  }
}

function renderCollection(app) {
  refreshProfile();
  const profile = state.profile;
  const items = player.collection(profile, D.records);
  const unlocked = items.filter((item) => item.unlocked);
  const collectedRows = player.airlineCollection(profile);
  const collectedMap = Object.fromEntries(collectedRows.map((row) => [row.airline, row.ident]));
  const airlineNames = [...new Set(D.records.map((record) => record.airline).filter(Boolean))].sort(textCompare);
  const badges = player.achievementStatus(profile, D.records);
  const unlockedBadges = badges.filter((row) => row.unlocked).length;
  const hangarHtml = items
    .map((item) => {
      if (item.unlocked) {
        return `<button type="button" class="hangar-card" data-action="open-model" data-model="${escapeHtml(item.model)}">
          <span class="hangar-thumb"><img src="${thumbImage(item.image_id)}" alt="" loading="lazy" decoding="async"></span>
          <span class="hangar-info"><b>${escapeHtml(item.model)}</b><small>${escapeHtml(String(item.manufacturer))} · 首飞 ${item.year}</small><small>认出 <em>${item.exact}</em> 次 · 最高 ${Number(item.best).toFixed(1)} 分</small></span>
        </button>`;
      }
      return `<div class="hangar-card locked">
        <span class="hangar-thumb lock">🔒</span>
        <span class="hangar-info"><b>未识别</b><small>在游戏里认对这款机型即可解锁</small></span>
      </div>`;
    })
    .join("");

  const groups = [];
  for (const code of [...ALLIANCE_ORDER, ...new Set(D.airlineOptions.map((option) => option.alliance))]) {
    if (groups.some(([existing]) => existing === code)) continue;
    const members = D.airlineOptions
      .filter((option) => option.alliance === code)
      .sort((a, b) => textCompare(a.name, b.name));
    if (members.length) groups.push([code, members]);
  }
  const airlineGroupsHtml = groups
    .map(([code, members]) => {
      const have = members.filter((member) => collectedMap[member.name]).length;
      const cards = members
        .map((option) => {
          const ident = collectedMap[option.name] || 0;
          const initials =
            option.name
              .split(/\s+/)
              .slice(0, 3)
              .map((word) => word[0] || "")
              .join("")
              .toUpperCase() || "?";
          const media = option.logo
            ? `<img src="${escapeHtml(airlineLogo(option))}" alt="" loading="lazy">`
            : `<span class="airline-fallback">${escapeHtml(initials)}</span>`;
          const hubs = (option.hubs || []).slice(0, 2).join(" / ");
          const metaLine = `${option.allianceLabel}${option.country_zh ? ` · ${option.country_zh}` : ""}`;
          const detail = ident ? `已收录 ${ident} 次` : "未收录";
          return `<div class="airline-card ${ident ? "" : "locked"}">
            <span class="airline-logo-box">${media}</span>
            <b>${escapeHtml(option.name)}</b>
            <span>${escapeHtml(metaLine)}</span>
            <em>${escapeHtml(detail)}${hubs ? ` · ${escapeHtml(hubs)}` : ""}</em>
          </div>`;
        })
        .join("");
      return `<div class="airline-group">
        <p class="airline-group-head">${escapeHtml(allianceLabel(code))} · ${have}/${members.length}</p>
        <div class="airline-cards">${cards}</div>
      </div>`;
    })
    .join("");

  app.innerHTML = `<section class="screen collection-screen">
    <div class="hero">
      <p class="eyebrow">拍机记录册</p>
      <h1 class="title">我的机库</h1>
      <p class="subtitle">认对过的机型会进入机库 · 已收集 ${unlocked.length} / ${items.length} 款 · 航司图鉴 ${collectedRows.length} / ${airlineNames.length} 家</p>
    </div>
    ${renderRankBlock(profile, D.records)}
    <p class="section-label">能力诊断</p>
    ${renderDiagnostics(profile)}
    <p class="section-label">成就徽章 · ${unlockedBadges}/${badges.length}</p>
    ${renderAchievementWall(profile, D.records)}
    <p class="section-label">机库收藏 · 点卡片看参数</p>
    <div class="hangar-grid">${hangarHtml || '<div class="empty">还没有可选机型。</div>'}</div>
    <p class="section-label">航司图鉴 · ${collectedRows.length}/${airlineNames.length} 家</p>
    ${airlineGroupsHtml || '<div class="empty">题库还没有航司数据。</div>'}
    <details class="fold card">
      <summary><span>存档与跨设备</span><em>点击展开 / 收起</em></summary>
      <div class="fold-body">
        <p class="note">进度保存在当前手机的浏览器中，两台手机各自独立，不会自动同步。可以把存档导出为 JSON 文件，在另一台设备导入。</p>
        <div class="data-actions">
          <button type="button" class="btn btn-secondary btn-small" data-action="export-save">📤 导出存档</button>
          <button type="button" class="btn btn-secondary btn-small" data-action="import-save">📥 导入存档文件</button>
          <button type="button" class="btn btn-secondary btn-small" data-action="import-pc">💻 导入电脑版存档</button>
          <button type="button" class="btn btn-danger btn-small" data-action="reset-profile">♻️ 重置档案</button>
        </div>
        ${store.storagePersistent() ? "" : '<p class="banner banner-warn">当前浏览器禁止本地存储，刷新后进度不会保留。</p>'}
      </div>
    </details>
    <div class="collection-footer">
      <button type="button" class="btn btn-secondary btn-block" data-action="collection-back">← 返回</button>
    </div>
  </section>`;
}

function openModelDetail(model) {
  const record = D.firstRecordByModel[model];
  if (!record) return;
  const items = player.collection(state.profile, D.records);
  const item = items.find((entry) => entry.model === model) || { model };
  const specs = D.specsByModel[model];
  const full = fullImage(record.id);
  showModal(
    `<p class="eyebrow">机库详情</p>
    <h2 class="modal-title">${escapeHtml(model)}</h2>
    <button type="button" class="image-button modal-image-btn" data-action="lightbox" data-src="${full}" data-caption="${escapeHtml(model)} · 点击看大图">
      <img src="${full}" alt="${escapeHtml(model)}" loading="lazy" decoding="async">
    </button>
    ${renderSpecCard(specs)}
    <p class="note">首次认出：${escapeHtml(niceDate(item.first_seen))} · 最近认出：${escapeHtml(niceDate(item.last_seen))} · 共认出 ${item.exact || 0} 次</p>`,
    { wide: true }
  );
}

// ---------------------------------------------------------------------------
// 事件

function handleAction(action, element) {
  switch (action) {
    case "start-game":
      if (state.game && state.game.paused) {
        if (!window.confirm("开始新对局会放弃当前未完成的对局，确定吗？")) return;
      }
      startNewGame({ rounds: state.settings.rounds, checkride: false });
      break;
    case "start-checkride":
      if (state.game && state.game.paused) {
        if (!window.confirm("开始执照检查会放弃当前未完成的对局，确定吗？")) return;
      }
      startNewGame({ rounds: player.CHECKRIDE_ROUNDS, checkride: true });
      break;
    case "resume-game":
      resumePausedGame();
      break;
    case "discard-paused":
      if (state.game && window.confirm("确定放弃这局未完成的进度吗？")) {
        clearActiveGame();
        render();
      }
      break;
    case "open-collection": {
      if (state.phase === "summary") state.collectionReturn = "summary";
      else state.collectionReturn = "setup";
      state.phase = "collection";
      render();
      scrollTop();
      break;
    }
    case "collection-back": {
      const target = state.collectionReturn === "summary" && state.game ? "summary" : "setup";
      state.phase = target;
      if (target === "summary" && state.game) {
        state.game.paused = false;
        saveActiveGame();
      }
      render();
      scrollTop();
      break;
    }
    case "pick-manufacturer": {
      const game = state.game;
      if (!game) return;
      const name = element.dataset.manufacturer;
      if (!name || !D.brandNames.has(name)) return;
      game.guess.manufacturer = name;
      game.guess.model = null;
      saveActiveGame();
      const section = document.getElementById("model-section");
      if (section) section.innerHTML = renderModelSectionHtml();
      break;
    }
    case "pick-model": {
      const game = state.game;
      if (!game) return;
      const model = element.dataset.model;
      const meta = D.catalog[model];
      if (!meta || meta.manufacturer !== game.guess.manufacturer) return;
      game.guess.model = model;
      saveActiveGame();
      updateModelSelectionUi();
      break;
    }
    case "pick-engine-maker": {
      const game = state.game;
      if (!game) return;
      const maker = element.dataset.maker;
      if (!maker || !D.engineMakers.includes(maker)) return;
      game.guess.engineMaker = maker;
      game.guess.engine = null;
      saveActiveGame();
      const section = document.getElementById("engine-section");
      if (section) section.innerHTML = renderEngineSectionHtml();
      break;
    }
    case "pick-engine": {
      const game = state.game;
      if (!game) return;
      const engine = element.dataset.engine;
      if (!engine || scoring.engineMaker(engine) !== game.guess.engineMaker) return;
      game.guess.engine = engine;
      saveActiveGame();
      updateEngineSelectionUi();
      break;
    }
    case "pick-airline": {
      const game = state.game;
      if (!game) return;
      const name = element.dataset.airline;
      if (!name || !D.airlineByKey[name]) return;
      game.guess.airline = name;
      saveActiveGame();
      updateAirlineSelectionUi();
      break;
    }
    case "airline-alliance": {
      state.ui.airlineAlliance = element.dataset.alliance || "all";
      const section = document.getElementById("airline-section");
      if (section) section.innerHTML = renderAirlineSectionHtml();
      break;
    }
    case "reveal-part": {
      const game = state.game;
      if (!game) return;
      const remaining = PARTS.filter((part) => !game.revealed.includes(part));
      if (!remaining.length) return;
      game.revealed.push(pickRandom(remaining));
      saveActiveGame();
      rerenderCropsAndReveal();
      break;
    }
    case "use-hint": {
      const game = state.game;
      if (!game || game.checkride || game.hintsLeft <= 0) return;
      const remaining = PARTS.filter((part) => !game.revealed.includes(part));
      if (!remaining.length) return;
      game.revealed.push(pickRandom(remaining));
      game.hintsLeft -= 1;
      game.roundFreeReveals += 1;
      saveActiveGame();
      rerenderCropsAndReveal();
      sound.play("click");
      break;
    }
    case "year-step": {
      const game = state.game;
      if (!game) return;
      const delta = Number(element.dataset.delta || 0);
      setYear(game.guess.year + delta);
      break;
    }
    case "submit-guess":
      submitGuess();
      break;
    case "end-early":
      endEarly();
      break;
    case "next-round":
      advanceRound();
      break;
    case "back-summary": {
      const game = state.game;
      if (!game) return;
      game.phase = "summary";
      game.paused = false;
      state.phase = "summary";
      saveActiveGame();
      render();
      scrollTop();
      break;
    }
    case "review-round": {
      const game = state.game;
      if (!game) return;
      const index = Number(element.dataset.index);
      if (!Number.isInteger(index) || !game.results[index]) return;
      game.reviewIdx = index;
      game.phase = "review";
      game.paused = false;
      state.phase = "review";
      saveActiveGame();
      render();
      scrollTop();
      break;
    }
    case "play-again": {
      const game = state.game;
      if (!game) return;
      startNewGame({ rounds: game.orderIds.length, checkride: false });
      break;
    }
    case "retry-checkride":
      startNewGame({ rounds: player.CHECKRIDE_ROUNDS, checkride: true });
      break;
    case "adjust-rounds":
    case "go-home-clear":
      clearActiveGame();
      state.phase = "setup";
      render();
      scrollTop();
      break;
    case "open-model":
      openModelDetail(element.dataset.model);
      break;
    case "export-save":
      exportProfile();
      break;
    case "import-save":
      importProfileFromFile();
      break;
    case "import-pc":
      importPcSave();
      break;
    case "reset-profile":
      resetProfile();
      break;
    case "install-app":
      installApp();
      break;
    case "lightbox":
      openLightbox(element.dataset.src || "", element.dataset.caption || "", element.dataset.caption || "");
      break;
    case "go-home":
      goHome();
      break;
    case "toggle-sound":
      state.settings.muted = !state.settings.muted;
      store.saveSettings(state.settings);
      updateSoundIcon();
      if (!state.settings.muted) sound.play("click");
      break;
    case "dismiss-time-warning":
      hideTimeWarning();
      break;
    default:
      break;
  }
}

function installApp() {
  const prompt = state.deferredInstallPrompt;
  if (prompt && typeof prompt.prompt === "function") {
    prompt.prompt();
    const choice = prompt.userChoice;
    if (choice && typeof choice.then === "function") {
      choice.then(() => {
        state.deferredInstallPrompt = null;
      }).catch(() => {});
    } else {
      state.deferredInstallPrompt = null;
    }
    return;
  }
  showModal(installHelpHtml());
}

function handleDocumentClick(event) {
  const closeLightboxEl = event.target.closest("[data-close-lightbox]");
  if (closeLightboxEl || event.target.id === "lightbox-root") {
    closeLightbox();
    return;
  }
  if (event.target.classList && event.target.classList.contains("modal-backdrop")) {
    closeModal();
    return;
  }
  const closeModalEl = event.target.closest("[data-close-modal]");
  if (closeModalEl) {
    closeModal();
    return;
  }
  const actionEl = event.target.closest("[data-action]");
  if (!actionEl) return;
  if (actionEl.disabled) return;
  if (actionEl.tagName === "A") event.preventDefault();
  handleAction(actionEl.dataset.action, actionEl, event);
}

function handleInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.id === "rounds-range" && state.phase === "setup") {
    state.settings.rounds = clampInt(target.value, ROUNDS_MIN, ROUNDS_MAX);
    updateHomeDynamicUi();
    return;
  }
  if (target.id === "year-range" && state.phase === "playing" && state.game) {
    state.game.guess.year = clampInt(target.value, D.yearLow, D.yearHigh);
    state.game.guess.yearTouched = true;
    updateYearUi();
    persistSoon();
    return;
  }
  if (target.id === "year-number" && state.phase === "playing" && state.game) {
    const raw = target.value.trim();
    if (!raw) return;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed)) return;
    if (parsed < D.yearLow || parsed > D.yearHigh) return;
    setYear(parsed, { fromNumberInput: true });
    return;
  }
  if (target.id === "airline-search" && state.phase === "playing") {
    state.ui.airlineQuery = target.value;
    updateAirlineList();
  }
}

function handleChange(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.id === "rounds-range" && state.phase === "setup") {
    state.settings.rounds = clampInt(target.value, ROUNDS_MIN, ROUNDS_MAX);
    store.saveSettings(state.settings);
    updateHomeDynamicUi();
    return;
  }
  if (target.matches("input[data-setting]")) {
    const key = target.dataset.setting;
    const value = target.checked;
    if (key === "expertMode" && value && D.engineCount === 0) {
      target.checked = false;
      showToast("题库没有发动机数据，专家模式不可用。");
      return;
    }
    if (key === "airlineMode" && value && D.airlineCounts.size === 0) {
      target.checked = false;
      showToast("题库没有航司数据，涂装模式不可用。");
      return;
    }
    if (key in state.settings) {
      state.settings[key] = value;
      store.saveSettings(state.settings);
      updateHomeDynamicUi();
    }
  }
}

function handleFocusOut(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.id === "year-number" && state.phase === "playing" && state.game) {
    const parsed = Number(target.value.trim());
    if (Number.isFinite(parsed)) {
      const next = clampInt(parsed, D.yearLow, D.yearHigh);
      state.game.guess.year = next;
      state.game.guess.yearTouched = true;
      target.value = String(next);
      updateYearUi();
      saveActiveGame();
    } else {
      target.value = String(state.game.guess.year);
    }
  }
}

function handleKeydown(event) {
  if (event.key === "Escape") {
    closeLightbox();
    closeModal();
  }
  if (event.key === "Enter" && event.target instanceof HTMLElement && event.target.id === "year-number") {
    event.target.blur();
  }
}

function initInstallPrompt() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.deferredInstallPrompt = event;
  });
  window.addEventListener("appinstalled", () => {
    state.deferredInstallPrompt = null;
    if (state.phase === "setup") render();
  });
  window.addEventListener("pagehide", flushPersist);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushPersist();
  });
}

// ---------------------------------------------------------------------------
// 每日游玩时长限制

const PLAYTIME_TICK_MS = 1000;

function playtimeSnapshot() {
  if (!playtime) return null;
  return {
    date: playtime.date,
    usedMs: playtime.usedMs,
    limitMs: playtime.limitMs,
    warned: playtime.warned,
    locked: playtime.locked,
    remainingMs: Math.max(0, playtime.limitMs - playtime.usedMs),
  };
}

function remainingPlaytimeMs() {
  if (!playtime) return 0;
  return Math.max(0, playtime.limitMs - playtime.usedMs);
}

function savePlaytimeState() {
  if (!playtime) return;
  store.writeJSON(store.KEYS.playtime, {
    date: playtime.date,
    usedMs: Math.round(playtime.usedMs),
    warned: Boolean(playtime.warned),
  });
}

function updatePlaytimeUi(now = new Date()) {
  if (!playtime) return;
  const bar = document.getElementById("playtime-bar");
  const dayLabel = document.getElementById("playtime-day-label");
  const left = document.getElementById("playtime-left");
  const fill = document.getElementById("playtime-fill");
  const limitOverlay = document.getElementById("limit-overlay");
  const limitLeft = document.getElementById("limit-countdown");
  const remaining = remainingPlaytimeMs();
  const fraction = playtime.limitMs > 0 ? remaining / playtime.limitMs : 0;
  const clampedFraction = Math.max(0, Math.min(1, fraction));
  if (bar) {
    bar.classList.toggle("warn", remaining <= WARN_BEFORE_MS && remaining > 0);
    bar.classList.toggle("danger", remaining <= 60 * 1000);
    bar.setAttribute("aria-valuenow", String(Math.round(clampedFraction * 100)));
    bar.setAttribute("aria-valuetext", `每日限额 ${Math.round(playtime.limitMs / 60000)} 分钟，剩余 ${formatRemaining(remaining)}`);
    bar.title = `每日游玩时间：周日–周五 30 分钟，周六 60 分钟。今日剩余 ${formatRemaining(remaining)}。`;
  }
  if (dayLabel) dayLabel.textContent = isSaturday(now) ? "周六" : "今日";
  if (left) left.textContent = formatRemaining(remaining);
  if (fill) fill.style.width = `${(clampedFraction * 100).toFixed(2)}%`;
  if (limitLeft && limitOverlay && !limitOverlay.hidden) {
    limitLeft.textContent = formatUntilReset(msUntilNextMidnight(now));
  }
}

function hideTimeWarning() {
  const warning = document.getElementById("time-warning");
  if (warning) warning.hidden = true;
}

function showTimeWarningIfNeeded(now = new Date()) {
  if (!playtime || playtime.warned || playtime.locked) return;
  const remaining = remainingPlaytimeMs();
  if (remaining <= 0 || remaining > WARN_BEFORE_MS) return;
  if (document.visibilityState === "hidden") return;
  playtime.warned = true;
  const left = document.getElementById("time-warning-left");
  if (left) left.textContent = formatRemaining(remaining);
  const warning = document.getElementById("time-warning");
  if (warning) {
    warning.hidden = false;
    const button = warning.querySelector('[data-action="dismiss-time-warning"]');
    if (button) {
      window.setTimeout(() => {
        if (!warning.hidden) button.focus({ preventScroll: true });
      }, 0);
    }
  }
  savePlaytimeState();
}

function setPlaytimeLocked(locked) {
  if (!playtime) return;
  const overlay = document.getElementById("limit-overlay");
  const app = document.getElementById("app");
  const topbar = document.querySelector(".topbar");
  if (locked) {
    if (playtime.locked) return;
    playtime.locked = true;
    hideTimeWarning();
    closeModal();
    closeLightbox();
    if (overlay) overlay.hidden = false;
    if (app) app.inert = true;
    if (topbar) topbar.inert = true;
    document.body.classList.add("limit-locked");
    updatePlaytimeUi(new Date());
  } else {
    if (!playtime.locked) return;
    playtime.locked = false;
    if (overlay) overlay.hidden = true;
    if (app) app.inert = false;
    if (topbar) topbar.inert = false;
    document.body.classList.remove("limit-locked");
  }
}

function resetPlaytimeForDay(now = new Date()) {
  if (!playtime) return;
  playtime.date = dayKey(now);
  playtime.limitMs = limitMsForDate(now);
  playtime.usedMs = 0;
  playtime.warned = false;
  playtime.lastTick = Date.now();
  savePlaytimeState();
  hideTimeWarning();
  if (playtime.locked) setPlaytimeLocked(false);
}

function ensurePlaytimeDay(now = new Date()) {
  if (!playtime) return false;
  if (playtime.date === dayKey(now)) return false;
  resetPlaytimeForDay(now);
  showToast("新的一天，可以继续玩了。", "ok");
  return true;
}

function syncPlaytimeFromStorage(now = new Date()) {
  if (!playtime) return;
  if (playtime.date !== dayKey(now)) return;
  const raw = store.readJSON(store.KEYS.playtime, null);
  if (!raw || typeof raw !== "object" || raw.date !== playtime.date) return;
  const used = Number(raw.usedMs);
  if (Number.isFinite(used)) {
    playtime.usedMs = Math.max(
      playtime.usedMs,
      Math.min(playtime.limitMs, Math.max(0, used))
    );
  }
  if (raw.warned) playtime.warned = true;
}

function refreshPlaytimeStatus(now = new Date()) {
  if (!playtime) return;
  ensurePlaytimeDay(now);
  if (playtime.usedMs >= playtime.limitMs) {
    playtime.usedMs = playtime.limitMs;
    savePlaytimeState();
    updatePlaytimeUi(now);
    setPlaytimeLocked(true);
    return;
  }
  if (!playtime.warned && remainingPlaytimeMs() <= WARN_BEFORE_MS) {
    showTimeWarningIfNeeded(now);
  }
  updatePlaytimeUi(now);
}

function playtimeTick() {
  if (!playtime) return;
  const nowMs = Date.now();
  const now = new Date(nowMs);
  const dayChanged = ensurePlaytimeDay(now);
  if (dayChanged) playtime.lastTick = nowMs;
  const visible = document.visibilityState !== "hidden";
  if (visible && !playtime.locked) {
    const delta = Math.max(0, nowMs - playtime.lastTick);
    if (delta > 0) {
      playtime.usedMs = Math.min(playtime.limitMs, playtime.usedMs + delta);
      savePlaytimeState();
    }
  }
  playtime.lastTick = nowMs;
  if (playtime.usedMs >= playtime.limitMs) {
    updatePlaytimeUi(now);
    setPlaytimeLocked(true);
    return;
  }
  if (visible && !playtime.warned && remainingPlaytimeMs() <= WARN_BEFORE_MS) {
    showTimeWarningIfNeeded(now);
  }
  updatePlaytimeUi(now);
}

function flushPlaytime() {
  if (!playtime) return;
  const nowMs = Date.now();
  if (!playtime.locked && document.visibilityState !== "hidden") {
    const delta = Math.max(0, nowMs - playtime.lastTick);
    if (delta > 0) {
      playtime.usedMs = Math.min(playtime.limitMs, playtime.usedMs + delta);
    }
  }
  playtime.lastTick = nowMs;
  savePlaytimeState();
}

function handlePlaytimeVisibilityChange() {
  if (!playtime) return;
  const nowMs = Date.now();
  const now = new Date(nowMs);
  ensurePlaytimeDay(now);
  if (document.visibilityState === "visible") {
    syncPlaytimeFromStorage(now);
    playtime.lastTick = nowMs;
    refreshPlaytimeStatus(now);
  } else {
    if (!playtime.locked) {
      const delta = Math.max(0, nowMs - playtime.lastTick);
      if (delta > 0) {
        playtime.usedMs = Math.min(playtime.limitMs, playtime.usedMs + delta);
      }
    }
    playtime.lastTick = nowMs;
    savePlaytimeState();
    updatePlaytimeUi(now);
  }
}

function handlePlaytimeStorage(event) {
  if (!playtime || event.key !== store.KEYS.playtime) return;
  const now = new Date();
  if (playtime.date !== dayKey(now)) {
    resetPlaytimeForDay(now);
  }
  syncPlaytimeFromStorage(now);
  refreshPlaytimeStatus(now);
}

function initPlaytimeTracking() {
  const now = new Date();
  const raw = store.readJSON(store.KEYS.playtime, null);
  const normalized = normalizeDailyUsage(raw, now);
  playtime = {
    date: normalized.date,
    limitMs: limitMsForDate(now),
    usedMs: normalized.usedMs,
    warned: normalized.warned,
    locked: false,
    lastTick: Date.now(),
    timer: null,
  };
  if (!raw || raw.date !== normalized.date) savePlaytimeState();
  document.addEventListener("visibilitychange", handlePlaytimeVisibilityChange);
  window.addEventListener("storage", handlePlaytimeStorage);
  window.addEventListener("pagehide", flushPlaytime);
  window.addEventListener("beforeunload", flushPlaytime);
  playtime.timer = window.setInterval(playtimeTick, PLAYTIME_TICK_MS);
  refreshPlaytimeStatus(now);
}

// ---------------------------------------------------------------------------
// 渲染入口

function render() {
  destroyMap();
  closeModal();
  closeLightbox();
  const app = document.getElementById("app");
  if (!app) return;
  app.classList.toggle(
    "has-actionbar",
    state.phase === "playing" || state.phase === "result" || state.phase === "review"
  );
  try {
    if (state.phase === "setup") {
      renderSetup(app);
    } else if (state.phase === "playing") {
      renderPlaying(app);
    } else if (state.phase === "result") {
      renderResult(app, { review: false });
    } else if (state.phase === "review") {
      renderResult(app, { review: true });
    } else if (state.phase === "summary") {
      renderSummary(app);
    } else if (state.phase === "collection") {
      renderCollection(app);
    } else {
      state.phase = "setup";
      renderSetup(app);
    }
  } catch (error) {
    console.error(error);
    app.innerHTML = `<section class="screen"><div class="card"><p class="eyebrow">页面出错了</p><h1 class="title">AeroAxis</h1><p class="note">${escapeHtml(error.message || String(error))}</p><button type="button" class="btn btn-primary" data-action="go-home">返回首页</button></div></section>`;
  }
  updateTopbar();
}

// ---------------------------------------------------------------------------
// 启动

export function initApp(data) {
  D = buildDerived(data);
  state.settings = store.loadSettings();
  state.settings.rounds = clamp(state.settings.rounds, ROUNDS_MIN, ROUNDS_MAX);
  state.profile = player.normalizeProfile(store.loadProfileRaw() || player.newProfile());
  state.history = store.loadHistory();
  state.phase = "setup";
  state.ui = { airlineQuery: "", airlineAlliance: "all" };
  sound = ui.makeSound(() => state.settings.muted);

  const rawActive = store.loadActive();
  if (rawActive) {
    const game = hydrateGame(rawActive);
    if (game) {
      state.game = game;
      state.phase = game.paused ? "setup" : game.phase;
    } else {
      store.clearActive();
    }
  }

  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("input", handleInput);
  document.addEventListener("change", handleChange);
  document.addEventListener("focusout", handleFocusOut);
  document.addEventListener("keydown", handleKeydown);
  initInstallPrompt();

  render();
  initPlaytimeTracking();
  const boot = document.getElementById("boot");
  if (boot) {
    boot.classList.add("boot-done");
    setTimeout(() => boot.remove(), 500);
  }
  window.__aeroaxis = {
    getState: () => state,
    getData: () => D,
    recordById: (id) => D.byId.get(id),
    getPlaytime: playtimeSnapshot,
  };
}
