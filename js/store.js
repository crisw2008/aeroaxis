// 浏览器本地存储：档案、抽题历史、设置与进行中的对局。
// 手机网页版没有服务器，所有进度保存在当前浏览器（每台手机各自独立）。

const PREFIX = "aeroaxis.web.v1.";
export const KEYS = {
  profile: `${PREFIX}profile`,
  history: `${PREFIX}history`,
  active: `${PREFIX}active`,
  settings: `${PREFIX}settings`,
  playtime: `${PREFIX}playtime`,
};

const memory = new Map();

function storage() {
  try {
    if (typeof localStorage !== "undefined") {
      const probe = `${PREFIX}probe`;
      localStorage.setItem(probe, "1");
      localStorage.removeItem(probe);
      return localStorage;
    }
  } catch (error) {
    // 隐私模式 / 文件被禁用时退回内存存储：本局仍可玩，只是不持久化。
  }
  return null;
}

export function storagePersistent() {
  return storage() !== null;
}

function readRaw(key) {
  const real = storage();
  try {
    if (real) return real.getItem(key);
  } catch (error) {
    // ignore
  }
  return memory.has(key) ? memory.get(key) : null;
}

function writeRaw(key, value) {
  const real = storage();
  if (real) {
    try {
      real.setItem(key, value);
      return true;
    } catch (error) {
      // 配额满 / 隐私模式：退回内存，不阻断游戏。
    }
  }
  memory.set(key, value);
  return false;
}

function removeRaw(key) {
  const real = storage();
  if (real) {
    try {
      real.removeItem(key);
    } catch (error) {
      // ignore
    }
  }
  memory.delete(key);
}

export function readJSON(key, fallback = null) {
  const raw = readRaw(key);
  if (raw === null || raw === undefined) return fallback;
  try {
    return JSON.parse(raw);
  } catch (error) {
    return fallback;
  }
}

export function writeJSON(key, value) {
  try {
    return writeRaw(key, JSON.stringify(value));
  } catch (error) {
    return false;
  }
}

export function removeJSON(key) {
  removeRaw(key);
}

export function defaultSettings() {
  return {
    expertMode: false,
    airlineMode: false,
    flavor: true,
    muted: false,
    rounds: 5,
  };
}

export function loadSettings() {
  const raw = readJSON(KEYS.settings, null);
  const base = defaultSettings();
  if (!raw || typeof raw !== "object") return base;
  base.expertMode = Boolean(raw.expertMode);
  base.airlineMode = Boolean(raw.airlineMode);
  base.flavor = raw.flavor === undefined ? true : Boolean(raw.flavor);
  base.muted = Boolean(raw.muted);
  const rounds = Number(raw.rounds);
  base.rounds = Number.isFinite(rounds) ? Math.max(1, Math.min(10, Math.round(rounds))) : 5;
  return base;
}

export function saveSettings(settings) {
  return writeJSON(KEYS.settings, settings);
}

export function loadProfileRaw() {
  return readJSON(KEYS.profile, null);
}

export function saveProfile(profile) {
  return writeJSON(KEYS.profile, profile);
}

export function loadHistory() {
  const raw = readJSON(KEYS.history, null);
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.games)) {
    return { games: [] };
  }
  const games = raw.games
    .filter((game) => game && typeof game === "object")
    .slice(-50);
  return { games };
}

export function saveHistory(history) {
  return writeJSON(KEYS.history, history);
}

export function loadActive() {
  const raw = readJSON(KEYS.active, null);
  return raw && typeof raw === "object" ? raw : null;
}

export function saveActive(game) {
  return writeJSON(KEYS.active, game);
}

export function clearActive() {
  removeJSON(KEYS.active);
}
