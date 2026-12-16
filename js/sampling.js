// 抽题与跨局历史 —— 与 src/sampling.py 的 pick_rounds / choose_part_sequence 对齐。
// 图片难度在构建期由 Python 预计算并写入每道题的 difficulty 字段。

export const RECENT_ID_WINDOW = 20;
export const HISTORY_MAX_GAMES = 50;
export const PART_STREAK = 3;
export const DIFFICULTY_MIN = 1.0;
export const DIFFICULTY_MAX = 1.5;
export const PARTS = ["nose", "wing", "tail"];

export const SAMPLE_WEIGHT = { hot: 1.7, medium: 1.0, cool: 0.55 };
export const MANUFACTURER_SAMPLE_WEIGHT = { Boeing: 1.2, Airbus: 1.2 };
export const MODEL_DIFF_PENALTY = { hot: 0.0, medium: 0.14, cool: 0.3 };
export const AIRLINE_DIFF_PENALTY = { hot: 0.0, medium: 0.08, cool: 0.18 };

export const MODEL_TIERS = {
  "Airbus A320ceo": "hot",
  "Airbus A320neo": "hot",
  "Airbus A321neo": "hot",
  "Airbus A350-900": "hot",
  "Airbus A350-1000": "hot",
  "Airbus A380-800": "hot",
  "Boeing 737-800": "hot",
  "Boeing 737 MAX 8": "hot",
  "Boeing 747-400": "hot",
  "Boeing 747-8": "hot",
  "Boeing 777-300ER": "hot",
  "Boeing 787-8": "hot",
  "Boeing 787-9": "hot",
  "Airbus A319": "medium",
  "Airbus A321ceo": "medium",
  "Airbus A330-200": "medium",
  "Airbus A330-900": "medium",
  "Airbus A340-300": "medium",
  "Airbus A340-600": "medium",
  "Boeing 707": "medium",
  "Boeing 737-200": "medium",
  "Boeing 737-400": "medium",
  "Boeing 747-400F": "medium",
  "Boeing 757-200": "medium",
  "Boeing 767-300": "medium",
  "Boeing 777-200": "medium",
  "Boeing 777F": "medium",
  "Douglas DC-3": "medium",
  "ATR 72-600": "medium",
  "Embraer E190": "medium",
  "Bombardier CRJ900": "medium",
  "De Havilland Dash 8 Q400": "medium",
  "McDonnell Douglas MD-11F": "medium",
  "Airbus A300": "cool",
  "Airbus A310": "cool",
  "Airbus A318": "cool",
  "Airbus A330-200F": "cool",
  "Boeing 717-200": "cool",
  "Tupolev Tu-154": "cool",
};

export const AIRLINE_HOT = new Set([
  "Air France",
  "British Airways",
  "Lufthansa",
  "Emirates",
  "Qatar Airways",
  "American Airlines",
  "United Airlines",
  "Delta Air Lines",
  "Southwest Airlines",
  "Singapore Airlines",
  "KLM",
  "Qantas",
  "ANA",
  "Japan Airlines",
  "Cathay Pacific",
  "Korean Air",
  "Turkish Airlines",
  "easyJet",
  "Ryanair",
  "Air Canada",
  "Air China",
  "China Southern Airlines",
  "China Eastern Airlines",
  "FedEx Express",
  "UPS Airlines",
]);

export const AIRLINE_COOL = new Set([
  "Air Mauritius",
  "Air Koryo",
  "Interflug",
  "Belavia",
  "Wings Air",
  "Silver Airways",
  "Cebgo",
  "US-Bangla Airlines",
  "Uganda Airlines",
  "Air Senegal",
  "Corsair",
  "Air Belgium",
  "Western Global Airlines",
  "China Express Airlines",
  "Binter Canarias",
  "Widerøe",
  "Flybe",
  "AirTran Airways",
  "Eastern Air Lines",
  "Pan Am",
  "TWA",
  "Northwest Airlines",
  "CSA Czech Airlines",
  "Luxair",
  "Air Transat",
  "Frontier Airlines",
  "TAROM",
  "US Airways",
  "Sun Country Airlines",
  "Air India",
  "Thai Airways",
]);

export function modelTier(model) {
  return MODEL_TIERS[model || ""] || "medium";
}

export function airlineTier(airline) {
  if (AIRLINE_HOT.has(airline)) return "hot";
  if (AIRLINE_COOL.has(airline)) return "cool";
  return "medium";
}

export function sampleWeight(model) {
  return SAMPLE_WEIGHT[modelTier(model)] ?? 1.0;
}

export function modelPopularityTable(records) {
  const table = {};
  for (const record of records) {
    if (!record.model) continue;
    table[record.model] =
      sampleWeight(record.model) *
      (MANUFACTURER_SAMPLE_WEIGHT[record.manufacturer || ""] ?? 1.0);
  }
  return table;
}

/** 构建期已把最终难度写入每条记录；这里只做读取。 */
export function difficultyTable(records) {
  const table = {};
  for (const record of records) {
    const raw = Number(record.difficulty);
    table[record.id] = Number.isFinite(raw)
      ? Math.min(DIFFICULTY_MAX, Math.max(DIFFICULTY_MIN, raw))
      : 1.0;
  }
  return table;
}

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

function roundHalfEven(value) {
  const floor = Math.floor(value);
  const diff = value - floor;
  if (diff > 0.5) return floor + 1;
  if (diff < 0.5) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

export function difficultyStars(difficulty) {
  const clamped = clamp(Number(difficulty) || 1.0, DIFFICULTY_MIN, DIFFICULTY_MAX);
  let stars = 1 + roundHalfEven(((clamped - DIFFICULTY_MIN) / (DIFFICULTY_MAX - DIFFICULTY_MIN)) * 4);
  stars = Math.max(1, Math.min(5, stars));
  return "★".repeat(stars) + "☆".repeat(5 - stars);
}

function weightedChoice(items, weights, rnd) {
  if (!items.length) return null;
  let total = 0;
  for (const weight of weights) total += Math.max(0, Number(weight));
  if (total <= 0) return items[Math.floor(rnd() * items.length)];
  const point = rnd() * total;
  let cursor = 0;
  for (let i = 0; i < items.length; i += 1) {
    cursor += Math.max(0, Number(weights[i]));
    if (point <= cursor) return items[i];
  }
  return items[items.length - 1];
}

function pickRecord(indices, records, usedIds, recentIds, rnd) {
  const available = indices.filter((index) => !usedIds.has(records[index].id));
  if (!available.length) return null;
  const fresh = available.filter((index) => !recentIds.has(records[index].id));
  const pool = fresh.length ? fresh : available;
  return pool[Math.floor(rnd() * pool.length)];
}

function orderByDifficulty(indices, records, table) {
  return [...indices].sort((a, b) => {
    const da = table[records[a].id] ?? DIFFICULTY_MIN;
    const db = table[records[b].id] ?? DIFFICULTY_MIN;
    if (da !== db) return da - db;
    const ia = String(records[a].id);
    const ib = String(records[b].id);
    return ia < ib ? -1 : ia > ib ? 1 : 0;
  });
}

function recentIds(history, window) {
  const ids = [];
  const games = history && Array.isArray(history.games) ? history.games : [];
  for (let gi = games.length - 1; gi >= 0; gi -= 1) {
    const game = games[gi] || {};
    const gameIds = Array.isArray(game.ids) ? game.ids : [];
    for (let ii = gameIds.length - 1; ii >= 0; ii -= 1) {
      ids.push(gameIds[ii]);
      if (ids.length >= window) break;
    }
    if (ids.length >= window) break;
  }
  return new Set(ids.slice(0, window));
}

function corePickRounds(records, rounds, options) {
  const { history = null, rng = Math.random, difficulty = null, popularity = null } = options;
  const n = records.length;
  if (!n) return [];
  const count = Math.max(1, Math.min(Number(rounds) || 1, n));
  const table = difficulty || difficultyTable(records);
  if (count === n) return orderByDifficulty(records.map((_, i) => i), records, table);

  const modelIndices = new Map();
  const modelCounts = new Map();
  const familyModels = new Map();
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    const model = record.model || "";
    const family = record.family || "";
    if (!modelIndices.has(model)) modelIndices.set(model, []);
    modelIndices.get(model).push(index);
    modelCounts.set(model, (modelCounts.get(model) || 0) + 1);
    if (!familyModels.has(family)) familyModels.set(family, []);
    if (!familyModels.get(family).includes(model)) familyModels.get(family).push(model);
  }
  const pop = (model) => (popularity && popularity[model] !== undefined ? Number(popularity[model]) : 1.0);
  const recent = recentIds(history, RECENT_ID_WINDOW);
  const usedFamilies = new Set();
  const usedModels = new Set();
  const usedIds = new Set();
  const chosen = [];

  for (const tier of [0, 1, 2]) {
    while (chosen.length < count) {
      const familyPool = [];
      const familyPoolWeights = [];
      const modelPoolByFamily = new Map();
      for (const [family, models] of familyModels.entries()) {
        if (tier === 0 && usedFamilies.has(family)) continue;
        const eligibleModels = [];
        for (const model of models) {
          if (tier <= 1 && usedModels.has(model)) continue;
          const indices = modelIndices.get(model) || [];
          if (indices.some((index) => !usedIds.has(records[index].id))) {
            eligibleModels.push(model);
          }
        }
        if (!eligibleModels.length) continue;
        familyPool.push(family);
        familyPoolWeights.push(
          eligibleModels.reduce(
            (sum, model) => sum + (modelCounts.get(model) || 0) * pop(model),
            0
          )
        );
        modelPoolByFamily.set(family, eligibleModels);
      }
      if (!familyPool.length) break;
      const family = weightedChoice(familyPool, familyPoolWeights, rng);
      const models = modelPoolByFamily.get(family) || [];
      const modelWeights = models.map((model) => (modelCounts.get(model) || 0) * pop(model));
      const model = weightedChoice(models, modelWeights, rng);
      if (model === null) break;
      const index = pickRecord(modelIndices.get(model) || [], records, usedIds, recent, rng);
      if (index === null) break;
      chosen.push(index);
      usedIds.add(records[index].id);
      usedModels.add(model);
      usedFamilies.add(family);
    }
  }

  if (chosen.length < count) {
    for (const index of orderByDifficulty(records.map((_, i) => i), records, table)) {
      if (chosen.length >= count) break;
      if (!chosen.includes(index)) chosen.push(index);
    }
  }
  return orderByDifficulty(chosen, records, table);
}

/**
 * 抽出一局：返回按难度升序排列的原始下标列表。
 * eligibleIds 为 null 时在全题库抽；给定时只在对应记录中抽（专家模式）。
 */
export function pickRounds(
  records,
  rounds,
  { history = null, rng = Math.random, difficulty = null, eligibleIds = null, popularity = null } = {}
) {
  if (eligibleIds === null || eligibleIds === undefined) {
    return corePickRounds(records, rounds, { history, rng, difficulty, popularity });
  }
  const pool = [];
  for (let index = 0; index < records.length; index += 1) {
    if (eligibleIds.has(records[index].id)) pool.push(index);
  }
  if (!pool.length) return [];
  const subset = pool.map((index) => records[index]);
  const local = corePickRounds(subset, rounds, { history, rng, difficulty, popularity });
  return local.map((index) => pool[index]);
}

export function choosePartSequence(count, { rng = Math.random } = {}) {
  const sequence = [];
  const total = Math.max(0, Number(count) || 0);
  for (let i = 0; i < total; i += 1) {
    const pool = [...PARTS];
    if (
      sequence.length >= PART_STREAK - 1 &&
      new Set(sequence.slice(-(PART_STREAK - 1))).size === 1
    ) {
      const remove = sequence[sequence.length - 1];
      const index = pool.indexOf(remove);
      if (index >= 0) pool.splice(index, 1);
    }
    sequence.push(pool[Math.floor(rng() * pool.length)]);
  }
  return sequence;
}

export function newHistory() {
  return { games: [] };
}

function localIsoSeconds(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/** 把刚开局的一局写入历史（不修改入参），保留最近 maxGames 局。 */
export function recordGame(
  history,
  records,
  indices,
  { parts = [], timestamp = null, maxGames = HISTORY_MAX_GAMES } = {}
) {
  const games = history && Array.isArray(history.games) ? [...history.games] : [];
  const rows = indices.map((index) => records[index]).filter(Boolean);
  games.push({
    ts: timestamp || localIsoSeconds(),
    ids: rows.map((record) => record.id),
    manufacturers: Array.from(new Set(rows.map((record) => record.manufacturer || ""))).sort(),
    families: Array.from(new Set(rows.map((record) => record.family || ""))).sort(),
    parts: [...parts],
  });
  return { games: games.slice(-maxGames) };
}

/** 模型目录：机型名 → 评分/展示所需元数据。 */
export function buildModelCatalog(records) {
  const catalog = {};
  for (const record of records) {
    if (!record.model) continue;
    catalog[record.model] = {
      model: record.model,
      manufacturer: record.manufacturer,
      family: record.family,
      body_class: record.body_class,
      year: record.year,
    };
  }
  return catalog;
}
