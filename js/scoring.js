// 三轴 / 专家 / 涂装 / 五轴评分 —— 与 src/scoring.py 保持一致的纯函数实现。
// 所有坐标均为 WGS-84；国家判定由 geo.js 完成。

export const W_MODEL = 0.45;
export const W_YEAR = 0.25;
export const W_PLACE = 0.3;

export const MODEL_EXACT = 1.0;
export const MODEL_SAME_FAMILY = 0.6;
export const MODEL_SAME_BODY = 0.3;
export const MODEL_SAME_MAKER = 0.15;
export const MODEL_NONE = 0.0;

export const TAU_YEAR_EARLY = 12.0;
export const TAU_YEAR_CLASSIC = 7.0;
export const TAU_YEAR_MODERN = 5.0;
export const YEAR_CLASSIC_START = 1970;
export const YEAR_MODERN_START = 2000;

export const TAU_PLACE = 750.0;
export const EARTH_RADIUS_KM = 6371.0088;
export const SAME_COUNTRY_BASE = 0.85;
export const SAME_COUNTRY_CITY_MAX = 0.15;
export const CITY_BONUS_TAU = 150.0;
export const WRONG_COUNTRY_MAX = 0.25;
export const WRONG_COUNTRY_TAU = 1500.0;
export const UNKNOWN_COUNTRY_MAX = 0.3;
export const NEAR_SAME_COUNTRY_KM = 50.0;
export const DIFFICULTY_MIN = 1.0;
export const DIFFICULTY_MAX = 1.5;
export const RELATED_MANUFACTURER = 0.5;
export const RELATED_HUB = 0.6;
export const REVEAL_FACTORS = { 1: 1.0, 2: 0.85, 3: 0.6 };

export const ENGINE_MAKER = {
  CFM56: "CFM",
  "LEAP-1A": "CFM",
  "LEAP-1B": "CFM",
  "IAE V2500": "IAE",
  PW6000: "Pratt & Whitney",
  PW1100G: "Pratt & Whitney",
  PW2000: "Pratt & Whitney",
  PW4000: "Pratt & Whitney",
  PW127: "Pratt & Whitney",
  PW150: "Pratt & Whitney",
  JT3D: "Pratt & Whitney",
  JT8D: "Pratt & Whitney",
  "R-1830": "Pratt & Whitney",
  CF34: "GE",
  CF6: "GE",
  GE90: "GE",
  GEnx: "GE",
  GP7200: "Engine Alliance",
  "Trent 500": "Rolls-Royce",
  "Trent 700": "Rolls-Royce",
  "Trent 800": "Rolls-Royce",
  "Trent 900": "Rolls-Royce",
  "Trent 1000": "Rolls-Royce",
  "Trent 7000": "Rolls-Royce",
  "Trent XWB": "Rolls-Royce",
  RB211: "Rolls-Royce",
  BR715: "Rolls-Royce",
  "NK-8": "Kuznetsov",
  "D-30KU": "Soloviev",
};

export const DEFAULT_WEIGHTS = { model: W_MODEL, year: W_YEAR, place: W_PLACE };
export const EXPERT_WEIGHTS = { model: 0.4, year: 0.2, place: 0.2, engine: 0.2 };
export const AIRLINE_WEIGHTS = { model: 0.4, year: 0.2, place: 0.2, airline: 0.2 };
export const EXPERT_AIRLINE_WEIGHTS = {
  model: 0.38,
  year: 0.18,
  place: 0.16,
  engine: 0.14,
  airline: 0.14,
};
export const NON_ALLIANCE = new Set(["独立", "历史", "其他", ""]);

export const ENGINE_TIER_EXACT = 1.0;
export const ENGINE_TIER_MAKER = 0.4;
export const ENGINE_TIER_NONE = 0.0;

export const AIRLINE_TIER_EXACT = 1.0;
export const AIRLINE_TIER_ALLIANCE = 0.5;
export const AIRLINE_TIER_NONE = 0.0;

export function clampDifficulty(value) {
  const number = Number(value);
  return Math.min(DIFFICULTY_MAX, Math.max(DIFFICULTY_MIN, Number.isFinite(number) ? number : 1.0));
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dphi = ((lat2 - lat1) * Math.PI) / 180;
  const dlambda = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dphi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dlambda / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

export function yearTau(year) {
  if (year < YEAR_CLASSIC_START) return TAU_YEAR_EARLY;
  if (year < YEAR_MODERN_START) return TAU_YEAR_CLASSIC;
  return TAU_YEAR_MODERN;
}

export function scoreYear(trueYear, guessYear) {
  const tau = yearTau(Number(trueYear));
  return Math.exp(-Math.abs(Number(guessYear) - Number(trueYear)) / tau);
}

export function scorePlace(dKm) {
  return Math.exp(-Number(dKm) / TAU_PLACE);
}

export function scorePlaceCountry(dKm, guessCountry, trueCountry) {
  const distance = Number(dKm);
  if (!guessCountry || !trueCountry) {
    return Math.min(UNKNOWN_COUNTRY_MAX, Math.exp(-distance / TAU_PLACE));
  }
  if (String(guessCountry).trim().toUpperCase() === String(trueCountry).trim().toUpperCase()) {
    return SAME_COUNTRY_BASE + SAME_COUNTRY_CITY_MAX * Math.exp(-distance / CITY_BONUS_TAU);
  }
  return WRONG_COUNTRY_MAX * Math.exp(-distance / WRONG_COUNTRY_TAU);
}

export function modelTier(guessMeta, trueMeta) {
  if (!guessMeta || !trueMeta) return [MODEL_NONE, "empty"];
  if (!guessMeta.model || !trueMeta.model) return [MODEL_NONE, "empty"];
  if (guessMeta.model === trueMeta.model) return [MODEL_EXACT, "exact"];
  if (guessMeta.manufacturer !== trueMeta.manufacturer) return [MODEL_NONE, "none"];
  if (guessMeta.family && guessMeta.family === trueMeta.family) {
    return [MODEL_SAME_FAMILY, "family"];
  }
  if (guessMeta.body_class && guessMeta.body_class === trueMeta.body_class) {
    return [MODEL_SAME_BODY, "body_class"];
  }
  return [MODEL_SAME_MAKER, "manufacturer"];
}

export function weights(expert = false, airline = false) {
  if (expert && airline) return { ...EXPERT_AIRLINE_WEIGHTS };
  if (expert) return { ...EXPERT_WEIGHTS };
  if (airline) return { ...AIRLINE_WEIGHTS };
  return { ...DEFAULT_WEIGHTS };
}

export function engineMaker(engineFamily) {
  if (!engineFamily) return null;
  return ENGINE_MAKER[engineFamily] ?? null;
}

export function engineTier(guessEngine, trueEngines) {
  if (!guessEngine || !trueEngines || !trueEngines.length) return [ENGINE_TIER_NONE, "empty"];
  if (trueEngines.includes(guessEngine)) return [ENGINE_TIER_EXACT, "exact"];
  const maker = engineMaker(guessEngine);
  if (maker && trueEngines.some((family) => engineMaker(family) === maker)) {
    return [ENGINE_TIER_MAKER, "maker"];
  }
  return [ENGINE_TIER_NONE, "none"];
}

export function airlineTier(guessAirline, trueAirline, guessAlliance = null, trueAlliance = null) {
  if (!guessAirline || !trueAirline) return [AIRLINE_TIER_NONE, "empty"];
  if (guessAirline === trueAirline) return [AIRLINE_TIER_EXACT, "exact"];
  if (
    guessAlliance &&
    trueAlliance &&
    guessAlliance === trueAlliance &&
    !NON_ALLIANCE.has(guessAlliance)
  ) {
    return [AIRLINE_TIER_ALLIANCE, "alliance"];
  }
  return [AIRLINE_TIER_NONE, "none"];
}

export function scorePlaceWithRelated(dKm, related = [], guessCountry = undefined, trueCountry = undefined) {
  let base;
  if (guessCountry === undefined && trueCountry === undefined) {
    base = scorePlace(dKm);
  } else {
    base = scorePlaceCountry(dKm, guessCountry, trueCountry);
  }
  let best = null;
  for (const item of related || []) {
    const role = item.role;
    let weight;
    if (role === "manufacturer") weight = RELATED_MANUFACTURER;
    else if (role === "hub") weight = RELATED_HUB;
    else continue;
    const candidate = weight * scorePlace(Number(item.d_km));
    if (candidate > base) {
      base = candidate;
      best = {
        name: item.name || "",
        role,
        d_km: Number(item.d_km),
        candidate,
      };
    }
  }
  return [base, best];
}

export function revealFactor(revealedParts) {
  const factor = REVEAL_FACTORS[Number(revealedParts)];
  if (factor === undefined) {
    throw new Error(`revealed_parts 只能是 1/2/3，当前为 ${revealedParts}`);
  }
  return factor;
}

export function roundTotal(
  modelRaw,
  yearRaw,
  placeRaw,
  revealedParts = 1,
  {
    expert = false,
    engineRaw = null,
    airline = false,
    airlineRaw = null,
    difficulty = 1.0,
  } = {}
) {
  const useEngine = expert && engineRaw !== null && engineRaw !== undefined;
  const useAirline = airline && airlineRaw !== null && airlineRaw !== undefined;
  let base;
  if (useEngine && useAirline) {
    base =
      EXPERT_AIRLINE_WEIGHTS.model * modelRaw +
      EXPERT_AIRLINE_WEIGHTS.year * yearRaw +
      EXPERT_AIRLINE_WEIGHTS.place * placeRaw +
      EXPERT_AIRLINE_WEIGHTS.engine * Number(engineRaw) +
      EXPERT_AIRLINE_WEIGHTS.airline * Number(airlineRaw);
  } else if (useEngine) {
    base =
      EXPERT_WEIGHTS.model * modelRaw +
      EXPERT_WEIGHTS.year * yearRaw +
      EXPERT_WEIGHTS.place * placeRaw +
      EXPERT_WEIGHTS.engine * Number(engineRaw);
  } else if (useAirline) {
    base =
      AIRLINE_WEIGHTS.model * modelRaw +
      AIRLINE_WEIGHTS.year * yearRaw +
      AIRLINE_WEIGHTS.place * placeRaw +
      AIRLINE_WEIGHTS.airline * Number(airlineRaw);
  } else {
    base = W_MODEL * modelRaw + W_YEAR * yearRaw + W_PLACE * placeRaw;
  }
  return base * 100.0 * revealFactor(revealedParts) * Number(difficulty);
}

export function scoreRound({
  guessMeta,
  guessYear,
  guessLat,
  guessLng,
  truth,
  revealedParts,
  guessCountry = null,
  trueCountry = null,
  guessEngine = null,
  expert = false,
  guessAirline = null,
  airlineMode = false,
  guessAlliance = null,
  trueAlliance = null,
  difficulty = 1.0,
}) {
  const trueYear = Number(truth.year);
  const trueLat = Number(truth.latitude);
  const trueLng = Number(truth.longitude);
  const trueEngines = Array.isArray(truth.engine_families) ? [...truth.engine_families] : [];
  const engineExpert = Boolean(expert && trueEngines.length);
  let engineRaw, engineTierLabel;
  if (engineExpert) {
    [engineRaw, engineTierLabel] = engineTier(guessEngine, trueEngines);
  } else {
    engineRaw = null;
    engineTierLabel = "skipped";
  }

  const trueAirline = truth.airline || "";
  const airlineActive = Boolean(airlineMode && trueAirline);
  let airlineRaw, airlineTierLabel;
  if (airlineActive) {
    [airlineRaw, airlineTierLabel] = airlineTier(
      guessAirline,
      trueAirline,
      guessAlliance,
      trueAlliance
    );
  } else {
    airlineRaw = null;
    airlineTierLabel = "skipped";
  }

  const dKm = haversineKm(guessLat, guessLng, trueLat, trueLng);
  const related = [];
  for (const place of truth.related_places || []) {
    related.push({
      name: place.name || "",
      role: place.role || "",
      d_km: haversineKm(guessLat, guessLng, Number(place.latitude), Number(place.longitude)),
    });
  }

  const [modelRaw, tier] = modelTier(guessMeta, truth);
  const yearRaw = scoreYear(trueYear, guessYear);
  let countryMatch = Boolean(
    guessCountry &&
      trueCountry &&
      String(guessCountry).trim().toUpperCase() === String(trueCountry).trim().toUpperCase()
  );
  const nearSameCountry = Boolean(dKm <= NEAR_SAME_COUNTRY_KM);
  let scoringGuessCountry = guessCountry;
  let scoringTrueCountry = trueCountry;
  if (nearSameCountry) {
    countryMatch = true;
    scoringGuessCountry = "__near_same_country__";
    scoringTrueCountry = "__near_same_country__";
  }
  const [placeRaw, relatedBest] = scorePlaceWithRelated(
    dKm,
    related,
    scoringGuessCountry,
    scoringTrueCountry
  );
  const placeBase =
    scoringGuessCountry === null && scoringTrueCountry === null
      ? scorePlace(dKm)
      : scorePlaceCountry(dKm, scoringGuessCountry, scoringTrueCountry);
  const factor = revealFactor(revealedParts);
  const clampedDifficulty = clampDifficulty(difficulty);

  const baseTotal = roundTotal(modelRaw, yearRaw, placeRaw, revealedParts, {
    expert: engineExpert,
    engineRaw,
    airline: airlineActive,
    airlineRaw,
  });
  const total = roundTotal(modelRaw, yearRaw, placeRaw, revealedParts, {
    expert: engineExpert,
    engineRaw,
    airline: airlineActive,
    airlineRaw,
    difficulty: clampedDifficulty,
  });

  return {
    model_raw: modelRaw,
    model_tier: tier,
    year_raw: yearRaw,
    place_raw: placeRaw,
    place_base_raw: placeBase,
    related_best: relatedBest,
    guess_country: guessCountry,
    true_country: trueCountry,
    country_match: countryMatch,
    near_same_country: nearSameCountry,
    engine_raw: engineRaw,
    engine_tier: engineTierLabel,
    true_engines: trueEngines,
    guess_engine: guessEngine,
    engine_expert: engineExpert,
    airline_raw: airlineRaw,
    airline_tier: airlineTierLabel,
    guess_airline: guessAirline,
    true_airline: trueAirline,
    airline_mode: airlineActive,
    guess_alliance: guessAlliance,
    true_alliance: trueAlliance,
    dt: Math.abs(Number(guessYear) - trueYear),
    d_km: dKm,
    tau: yearTau(trueYear),
    factor,
    difficulty: clampedDifficulty,
    base_total: baseTotal,
    total,
  };
}
