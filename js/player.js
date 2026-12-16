// 玩家档案：记录册、段位、能力诊断、成就、机长执照。
// 与 src/player.py 的口径一致；存储改由浏览器 localStorage 负责（见 store.js）。

export const PROFILE_VERSION = 1;
export const AIRLINE_IDENT_THRESHOLD = 0.9;
export const HISTORY_LIMIT = 50;
export const AXES = ["model", "year", "place", "engine", "airline"];
export const AXIS_LABELS = {
  model: "型号",
  year: "年份",
  place: "地点",
  engine: "发动机",
  airline: "涂装",
};
export const RANK_TABLE = [
  ["见习飞友", 0],
  ["飞行学员", 400],
  ["副驾驶", 1000],
  ["机长", 2000],
  ["资深机长", 3500],
  ["总飞行师", 5500],
  ["教练机长", 8000],
  ["检查员", 12000],
  ["功勋飞行师", 17000],
  ["传奇飞行师", 24000],
];
export const PRESTIGE_STEP = 15000;
export const CHECKRIDE_ROUNDS = 10;
export const CHECKRIDE_PASS_AVG = 80.0;

function pad2(value) {
  return String(value).padStart(2, "0");
}

export function localIsoSeconds(date = new Date()) {
  return (
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` +
    `T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
  );
}

function nowString(now) {
  return now ? String(now) : localIsoSeconds();
}

function num(value, fallback = 0) {
  if (typeof value === "boolean" || typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Number(value);
}

function int(value, fallback = 0) {
  if (typeof value === "boolean") return fallback;
  if (typeof value === "number" && Number.isInteger(value)) return value;
  return fallback;
}

function textOrNone(value) {
  return typeof value === "string" && value.trim() ? value : null;
}

function deepCopy(value) {
  return JSON.parse(JSON.stringify(value));
}

export function newProfile() {
  const axes = {};
  for (const axis of AXES) axes[axis] = { sum: 0, count: 0 };
  return {
    version: PROFILE_VERSION,
    updated_at: null,
    games_played: 0,
    rounds_played: 0,
    xp: 0,
    bests: {
      total: { value: 0, rounds: 0, date: null },
      avg: { value: 0, rounds: 0, date: null },
    },
    models: {},
    airlines: {},
    axes,
    streak: 0,
    max_streak: 0,
    perfect_games: 0,
    engine_exact: 0,
    airline_exact: 0,
    hints_used: 0,
    license_passed: 0,
    checkride: { attempts: 0, passed: 0, best_avg: 0, last_date: null },
    achievements: {},
    history: [],
  };
}

function normalizeAxisEntry(raw) {
  const entry = raw && typeof raw === "object" ? raw : {};
  return {
    sum: Math.max(0, num(entry.sum)),
    count: Math.max(0, int(entry.count)),
  };
}

function normalizeAxes(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const result = {};
  for (const axis of AXES) result[axis] = normalizeAxisEntry(source[axis]);
  return result;
}

function normalizeAchievements(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const result = {};
  for (const [name, value] of Object.entries(source)) {
    if (typeof name === "string" && name.trim()) {
      result[String(name)] = textOrNone(value);
    }
  }
  return result;
}

function normalizeCheckride(raw) {
  const entry = raw && typeof raw === "object" ? raw : {};
  return {
    attempts: Math.max(0, int(entry.attempts)),
    passed: Math.max(0, int(entry.passed)),
    best_avg: Math.max(0, num(entry.best_avg)),
    last_date: textOrNone(entry.last_date),
  };
}

function normalizeModelEntry(raw) {
  const entry = raw && typeof raw === "object" ? raw : {};
  return {
    seen: Math.max(0, int(entry.seen)),
    exact: Math.max(0, int(entry.exact)),
    best: Math.max(0, num(entry.best)),
    first_seen: textOrNone(entry.first_seen),
    last_seen: textOrNone(entry.last_seen),
  };
}

function normalizeAirlineEntry(raw) {
  const entry = raw && typeof raw === "object" ? raw : {};
  return {
    ident: Math.max(0, int(entry.ident)),
    last_seen: textOrNone(entry.last_seen),
  };
}

function normalizeBest(raw) {
  if (raw && typeof raw === "object") {
    return {
      value: Math.max(0, num(raw.value)),
      rounds: Math.max(0, int(raw.rounds)),
      date: textOrNone(raw.date),
    };
  }
  return { value: Math.max(0, num(raw)), rounds: 0, date: null };
}

/** 把任意形状的存档规整为当前版本；坏字段退回默认值，不抛异常。 */
export function normalizeProfile(raw) {
  const profile = newProfile();
  if (!raw || typeof raw !== "object") return profile;

  profile.games_played = Math.max(0, int(raw.games_played));
  profile.rounds_played = Math.max(0, int(raw.rounds_played));
  profile.xp = Math.max(0, num(raw.xp));
  profile.updated_at = textOrNone(raw.updated_at);

  const bests = raw.bests && typeof raw.bests === "object" ? raw.bests : {};
  profile.bests = {
    total: normalizeBest(bests.total),
    avg: normalizeBest(bests.avg),
  };

  const models = raw.models && typeof raw.models === "object" ? raw.models : {};
  for (const [name, entry] of Object.entries(models)) {
    if (typeof name === "string" && name.trim()) {
      profile.models[name] = normalizeModelEntry(entry);
    }
  }

  const airlines = raw.airlines && typeof raw.airlines === "object" ? raw.airlines : {};
  for (const [name, entry] of Object.entries(airlines)) {
    if (typeof name === "string" && name.trim()) {
      profile.airlines[name] = normalizeAirlineEntry(entry);
    }
  }

  profile.axes = normalizeAxes(raw.axes);
  profile.streak = Math.max(0, int(raw.streak));
  profile.max_streak = Math.max(profile.streak, Math.max(0, int(raw.max_streak)));
  profile.perfect_games = Math.max(0, int(raw.perfect_games));
  profile.engine_exact = Math.max(0, int(raw.engine_exact));
  profile.airline_exact = Math.max(0, int(raw.airline_exact));
  profile.hints_used = Math.max(0, int(raw.hints_used));
  profile.license_passed = Math.max(0, int(raw.license_passed));
  profile.checkride = normalizeCheckride(raw.checkride);
  profile.achievements = normalizeAchievements(raw.achievements);

  const history = Array.isArray(raw.history) ? raw.history : [];
  const cleanHistory = [];
  for (const item of history) {
    if (!item || typeof item !== "object") continue;
    const axesRaw = item.axes && typeof item.axes === "object" ? item.axes : {};
    const axes = {};
    for (const axis of AXES) {
      const value = axesRaw[axis];
      axes[axis] =
        typeof value === "number" && !Number.isNaN(value) ? value : null;
    }
    cleanHistory.push({
      ts: textOrNone(item.ts),
      total: Math.max(0, num(item.total)),
      avg: Math.max(0, num(item.avg)),
      rounds: Math.max(0, int(item.rounds)),
      axes,
    });
  }
  profile.history = cleanHistory.slice(-HISTORY_LIMIT);
  return profile;
}

export function applyRound(profile, record, result, now = null) {
  const updated = normalizeProfile(deepCopy(profile));
  const timestamp = nowString(now);
  const model = record.model || result.record_model || "";
  const total = Math.max(0, num(result.total));
  const tier = result.model_tier;
  const placeRaw = num(result.place_raw);

  updated.rounds_played += 1;
  updated.xp += total;
  updated.updated_at = timestamp;

  const axisValues = {
    model: num(result.model_raw),
    year: num(result.year_raw),
    place: num(result.place_raw),
  };
  if (result.engine_expert && result.engine_raw !== null && result.engine_raw !== undefined) {
    axisValues.engine = num(result.engine_raw);
  }
  if (result.airline_mode && result.airline_raw !== null && result.airline_raw !== undefined) {
    axisValues.airline = num(result.airline_raw);
  }
  for (const [axis, value] of Object.entries(axisValues)) {
    if (!updated.axes[axis]) updated.axes[axis] = { sum: 0, count: 0 };
    const bucket = updated.axes[axis];
    bucket.sum += Math.max(0, Math.min(1, value));
    bucket.count += 1;
  }

  if (tier === "exact") {
    updated.streak += 1;
    updated.max_streak = Math.max(updated.max_streak, updated.streak);
  } else {
    updated.streak = 0;
  }
  if (result.engine_expert && result.engine_tier === "exact") updated.engine_exact += 1;
  if (result.airline_mode && result.airline_tier === "exact") updated.airline_exact += 1;
  updated.hints_used += Math.max(0, int(result.free_reveals));

  if (model) {
    const entry = updated.models[model] || normalizeModelEntry({});
    entry.seen += 1;
    entry.best = Math.max(entry.best, total);
    entry.first_seen = entry.first_seen || timestamp;
    entry.last_seen = timestamp;
    if (tier === "exact") entry.exact += 1;
    updated.models[model] = entry;
  }

  const airline = record.airline;
  const airlineIdent = Boolean(
    airline &&
      ((result.airline_mode && result.airline_tier === "exact") ||
        (tier === "exact" && placeRaw >= AIRLINE_IDENT_THRESHOLD))
  );
  if (airlineIdent) {
    const entry = updated.airlines[airline] || normalizeAirlineEntry({});
    entry.ident += 1;
    entry.last_seen = timestamp;
    updated.airlines[airline] = entry;
  }

  return updated;
}

export function applyGame(profile, results, now = null, checkride = false) {
  const updated = normalizeProfile(deepCopy(profile));
  const timestamp = nowString(now);
  const dictResults = (Array.isArray(results) ? results : []).filter(
    (item) => item && typeof item === "object"
  );
  const totals = dictResults.map((item) => Math.max(0, num(item.total)));
  const rounds = totals.length;
  if (rounds === 0) return updated;

  const total = totals.reduce((sum, value) => sum + value, 0);
  const average = total / rounds;
  updated.games_played += 1;
  updated.updated_at = timestamp;

  const bestTotal = updated.bests.total;
  if (total > bestTotal.value) {
    bestTotal.value = total;
    bestTotal.rounds = rounds;
    bestTotal.date = timestamp;
  }
  const bestAvg = updated.bests.avg;
  if (average > bestAvg.value) {
    bestAvg.value = average;
    bestAvg.rounds = rounds;
    bestAvg.date = timestamp;
  }

  const axisMeans = {};
  for (const axis of ["model", "year", "place"]) {
    const values = dictResults.map((item) => num(item[`${axis}_raw`]));
    axisMeans[axis] = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  }
  const engineValues = dictResults
    .filter(
      (item) =>
        item.engine_expert &&
        item.engine_raw !== null &&
        item.engine_raw !== undefined
    )
    .map((item) => num(item.engine_raw));
  axisMeans.engine = engineValues.length
    ? engineValues.reduce((a, b) => a + b, 0) / engineValues.length
    : null;
  const airlineValues = dictResults
    .filter(
      (item) =>
        item.airline_mode &&
        item.airline_raw !== null &&
        item.airline_raw !== undefined
    )
    .map((item) => num(item.airline_raw));
  axisMeans.airline = airlineValues.length
    ? airlineValues.reduce((a, b) => a + b, 0) / airlineValues.length
    : null;

  const allResultsExact =
    (Array.isArray(results) ? results : []).length > 0 &&
    results.every((item) => item && typeof item === "object" && item.model_tier === "exact");
  if (allResultsExact && Math.abs(total - rounds * 100.0) < 0.01) {
    updated.perfect_games += 1;
  }

  if (checkride) {
    const check = updated.checkride;
    check.attempts += 1;
    check.best_avg = Math.max(Number(check.best_avg), average);
    check.last_date = timestamp;
    if (rounds >= CHECKRIDE_ROUNDS && average >= CHECKRIDE_PASS_AVG) {
      check.passed += 1;
      updated.license_passed = 1;
    }
  }

  updated.history.push({
    ts: timestamp,
    total,
    avg: average,
    rounds,
    axes: axisMeans,
    checkride: Boolean(checkride),
  });
  updated.history = updated.history.slice(-HISTORY_LIMIT);
  return updated;
}

export function rankFor(profile) {
  const xp = Math.max(0, num(profile.xp));
  let index = 0;
  for (let candidate = 0; candidate < RANK_TABLE.length; candidate += 1) {
    if (xp >= RANK_TABLE[candidate][1]) index = candidate;
  }
  const [name, currentThreshold] = RANK_TABLE[index];
  let prestige = 0;
  let nextName;
  let nextThreshold;
  let progress;
  if (index + 1 < RANK_TABLE.length) {
    [, nextThreshold] = RANK_TABLE[index + 1];
    nextName = RANK_TABLE[index + 1][0];
    const span = nextThreshold - currentThreshold;
    progress = span > 0 ? Math.min(1, Math.max(0, (xp - currentThreshold) / span)) : 1;
  } else {
    const span = PRESTIGE_STEP;
    prestige = Math.floor(Math.max(0, xp - currentThreshold) / span);
    nextName = name + "★".repeat(prestige + 1);
    nextThreshold = currentThreshold + (prestige + 1) * span;
    progress = Math.min(
      1,
      Math.max(0, (xp - currentThreshold - prestige * span) / span)
    );
  }
  return {
    index,
    name,
    display_name: name + "★".repeat(prestige),
    prestige,
    xp,
    current_xp: currentThreshold,
    next_name: nextName,
    next_xp: nextThreshold,
    progress,
  };
}

export function collection(profile, records) {
  const models = profile && profile.models && typeof profile.models === "object" ? profile.models : {};
  const seenModels = {};
  for (const record of records) {
    if (!record.model || Object.prototype.hasOwnProperty.call(seenModels, record.model)) continue;
    seenModels[record.model] = record;
  }
  return Object.values(seenModels).map((record) => {
    const entry = normalizeModelEntry(models[record.model]);
    return {
      model: record.model,
      manufacturer: record.manufacturer,
      family: record.family,
      year: record.year,
      body_class: record.body_class,
      image_id: record.id,
      image_file: record.image_file,
      unlocked: entry.exact > 0,
      exact: entry.exact,
      seen: entry.seen,
      best: entry.best,
      first_seen: entry.first_seen,
      last_seen: entry.last_seen,
    };
  });
}

export function airlineCollection(profile) {
  const airlines =
    profile && profile.airlines && typeof profile.airlines === "object"
      ? profile.airlines
      : {};
  const rows = [];
  for (const [name, raw] of Object.entries(airlines)) {
    const entry = normalizeAirlineEntry(raw);
    if (entry.ident > 0) rows.push({ airline: name, ...entry });
  }
  return rows.sort((a, b) =>
    b.ident !== a.ident ? b.ident - a.ident : a.airline.localeCompare(b.airline)
  );
}

export function unlockedCount(profile, records) {
  return collection(profile, records).filter((item) => item.unlocked).length;
}

export function axisDiagnostics(profile, window = 10) {
  const span = Math.max(1, Number(window) || 10);
  const history = Array.isArray(profile.history)
    ? profile.history.filter((item) => item && typeof item === "object")
    : [];
  const recent = history.slice(-span);
  const result = {};
  for (const axis of AXES) {
    const values = [];
    for (const item of recent) {
      const axesRaw = item.axes && typeof item.axes === "object" ? item.axes : {};
      const value = axesRaw[axis];
      if (typeof value === "number" && !Number.isNaN(value)) values.push(value);
    }
    if (values.length) {
      const value = values.reduce((a, b) => a + b, 0) / values.length;
      const half = Math.floor(values.length / 2);
      let trend = null;
      if (half) {
        const newer = values.slice(-half).reduce((a, b) => a + b, 0) / half;
        const older = values.slice(0, half).reduce((a, b) => a + b, 0) / half;
        trend = newer - older;
      }
      result[axis] = { value, games: values.length, trend };
      continue;
    }
    const cumulative = (profile.axes && profile.axes[axis]) || {};
    const count = int(cumulative.count);
    if (count) {
      result[axis] = {
        value: num(cumulative.sum) / count,
        games: count,
        trend: null,
      };
    } else {
      result[axis] = null;
    }
  }
  return result;
}

export const ACHIEVEMENTS = [
  {
    id: "first_spot",
    name: "第一次拍机",
    desc: "认出任意一款机型",
    icon: "🛫",
    tier: "bronze",
    kind: "models",
    target: 1,
    unit: "款",
  },
  {
    id: "hangar_10",
    name: "机库起步",
    desc: "机库收集 10 款机型",
    icon: "🛩️",
    tier: "bronze",
    kind: "models",
    target: 10,
    unit: "款",
  },
  {
    id: "hangar_20",
    name: "半个机库",
    desc: "机库收集 20 款机型",
    icon: "🏛️",
    tier: "silver",
    kind: "models",
    target: 20,
    unit: "款",
  },
  {
    id: "hangar_40",
    name: "全部机型",
    desc: "机库收集全部 40 款机型",
    icon: "🏆",
    tier: "gold",
    kind: "models",
    target: 40,
    unit: "款",
  },
  {
    id: "all_boeing",
    name: "波音全系",
    desc: "认出全部波音机型",
    icon: "✈️",
    tier: "silver",
    kind: "models",
    filter: { manufacturer: "Boeing" },
    unit: "款",
  },
  {
    id: "all_airbus",
    name: "空客全系",
    desc: "认出全部空客机型",
    icon: "🛬",
    tier: "silver",
    kind: "models",
    filter: { manufacturer: "Airbus" },
    unit: "款",
  },
  {
    id: "all_widebody",
    name: "宽体专家",
    desc: "认出全部宽体机型",
    icon: "🌍",
    tier: "silver",
    kind: "models",
    filter: { body_class: "widebody" },
    unit: "款",
  },
  {
    id: "all_freighter",
    name: "货机行家",
    desc: "认出全部货机机型",
    icon: "📦",
    tier: "silver",
    kind: "models",
    filter: { body_class: "freighter" },
    unit: "款",
  },
  {
    id: "classic_trio",
    name: "经典三件套",
    desc: "认出 DC-3、Tu-154、707",
    icon: "🕰️",
    tier: "gold",
    kind: "specific",
    models: ["Douglas DC-3", "Tupolev Tu-154", "Boeing 707"],
    unit: "款",
  },
  {
    id: "perfect_game",
    name: "完美一局",
    desc: "单局全部回合完全命中",
    icon: "🎯",
    tier: "gold",
    kind: "profile",
    field: "perfect_games",
    target: 1,
    unit: "局",
  },
  {
    id: "streak_10",
    name: "十连中",
    desc: "连续 10 回合完全命中",
    icon: "🔥",
    tier: "silver",
    kind: "profile",
    field: "max_streak",
    target: 10,
    unit: "回合",
  },
  {
    id: "engine_ace",
    name: "发动机达人",
    desc: "专家模式发动机轴命中 5 次",
    icon: "⚙️",
    tier: "silver",
    kind: "profile",
    field: "engine_exact",
    target: 5,
    unit: "次",
  },
  {
    id: "airline_5",
    name: "涂装猎人",
    desc: "收录 5 家航司涂装",
    icon: "🎨",
    tier: "bronze",
    kind: "airlines",
    target: 5,
    unit: "家",
  },
  {
    id: "airline_ace",
    name: "涂装专家",
    desc: "涂装轴命中 10 次",
    icon: "🎯",
    tier: "silver",
    kind: "profile",
    field: "airline_exact",
    target: 10,
    unit: "次",
  },
  {
    id: "rank_captain",
    name: "机长",
    desc: "达到「机长」段位",
    icon: "🧑‍✈️",
    tier: "silver",
    kind: "rank",
    target: 3,
    unit: "",
  },
  {
    id: "license_captain",
    name: "机长执照",
    desc: "通过 10 回合机长执照检查",
    icon: "📜",
    tier: "gold",
    kind: "profile",
    field: "license_passed",
    target: 1,
    unit: "",
  },
  {
    id: "rank_legend",
    name: "传奇飞行师",
    desc: "达到最高段位「传奇飞行师」",
    icon: "👑",
    tier: "gold",
    kind: "rank",
    target: 9,
    unit: "",
  },
  {
    id: "xp_1000",
    name: "千分飞友",
    desc: "累计经验达到 1000",
    icon: "📈",
    tier: "bronze",
    kind: "profile",
    field: "xp",
    target: 1000,
    unit: "经验",
  },
];

function modelsMeta(records) {
  const meta = {};
  for (const record of records) {
    if (record.model && !meta[record.model]) meta[record.model] = record;
  }
  return meta;
}

function unlockedModels(profile, records) {
  const entries = profile && profile.models && typeof profile.models === "object" ? profile.models : {};
  const unlocked = new Set();
  for (const model of Object.keys(modelsMeta(records))) {
    if (normalizeModelEntry(entries[model]).exact > 0) unlocked.add(model);
  }
  return unlocked;
}

function matchesFilter(record, filters) {
  return Object.entries(filters || {}).every(([key, value]) => record[key] === value);
}

function evaluateAchievement(spec, profile, records) {
  switch (spec.kind) {
    case "models": {
      const meta = modelsMeta(records);
      const unlocked = unlockedModels(profile, records);
      const filters = spec.filter || {};
      const matched = new Set(
        Object.entries(meta)
          .filter(([, record]) => matchesFilter(record, filters))
          .map(([model]) => model)
      );
      let target = spec.target;
      if (target === undefined || target === null) target = Math.max(1, matched.size);
      let current = 0;
      for (const model of matched) if (unlocked.has(model)) current += 1;
      return [Math.min(current, target), target];
    }
    case "specific": {
      const names = spec.models || [];
      const unlocked = unlockedModels(profile, records);
      const current = names.filter((name) => unlocked.has(name)).length;
      return [current, Math.max(1, names.length)];
    }
    case "profile":
      return [num(profile[spec.field]), spec.target || 1];
    case "airlines":
      return [airlineCollection(profile).length, spec.target || 1];
    case "rank":
      return [rankFor(profile).index, spec.target || 1];
    default:
      return [0, 1];
  }
}

export function achievementStatus(profile, records) {
  const stored =
    profile && profile.achievements && typeof profile.achievements === "object"
      ? profile.achievements
      : {};
  return ACHIEVEMENTS.map((spec) => {
    const [current, target] = evaluateAchievement(spec, profile, records);
    return {
      id: spec.id,
      name: spec.name,
      desc: spec.desc,
      icon: spec.icon,
      tier: spec.tier,
      unit: spec.unit || "",
      current,
      target,
      unlocked: current >= target || Object.prototype.hasOwnProperty.call(stored, spec.id),
      unlocked_at: Object.prototype.hasOwnProperty.call(stored, spec.id) ? stored[spec.id] : null,
    };
  });
}

export function syncAchievements(profile, records, now = null) {
  const updated = normalizeProfile(deepCopy(profile));
  const stored = updated.achievements;
  const newly = [];
  for (const row of achievementStatus(updated, records)) {
    if (row.unlocked && !Object.prototype.hasOwnProperty.call(stored, row.id)) {
      stored[row.id] = nowString(now);
      row.unlocked_at = stored[row.id];
      newly.push(row);
    }
  }
  if (newly.length) updated.updated_at = nowString(now);
  return { profile: updated, newly };
}
