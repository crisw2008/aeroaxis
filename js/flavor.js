// 情境化文案：机坪蹲守的叙事包装，不影响评分、不泄露答案。

export const TIME_POOL = [
  "清晨 06:20",
  "上午 09:40",
  "正午 12:10",
  "午后 15:30",
  "黄昏 17:50",
  "傍晚 18:40",
];
export const WEATHER_POOL = [
  "晴，能见度 12 km",
  "薄霾，能见度 8 km",
  "低云 900 ft",
  "侧风 4 级",
  "雨后地面积水",
  "逆光，机身发白",
  "晴间多云",
];
export const SPOT_POOL = [
  "T2 观景台",
  "17L 跑道头围栏",
  "远机位围栏外",
  "停机坪外的土坡",
  "航站楼落地窗边",
  "机库旁的通道口",
  "滑行道边的草坡",
];
export const PART_POOL = {
  nose: "机头正对镜头，驾驶舱窗和雷达罩轮廓很清楚。",
  wing: "机翼后缘的襟翼滑轨和翼梢装置都露出来了。",
  tail: "尾翼涂装完整，垂直尾翼的线条很干净。",
};
export const BODY_POOL = {
  narrowbody: "单通道窄体，机身紧凑，发动机挂在翼下或尾部。",
  widebody: "宽体双通道，机身宽、机翼展弦比大，远看很有分量。",
  freighter: "货机没有舷窗，机腹的货舱门和加强地板比客舱更显眼。",
  regional: "支线小飞机，机身短、离地近，停在远机位像一只小鸟。",
};
export const ERA_POOL = [
  [1960, "活塞与早期喷气的年代感还在，圆形舷窗和铆钉线条很明显。"],
  [1990, "经典喷气时代的轮廓：细长机身、早期高涵道比发动机。"],
  [9999, "新一代电传客机：干净机翼、翼尖装置和现代驾驶舱。"],
];

function hashString(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return function random() {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rngFor(...parts) {
  return mulberry32(hashString(parts.join(":")));
}

function choice(pool, rng) {
  return pool[Math.floor(rng() * pool.length)];
}

function eraLine(year) {
  if (typeof year !== "number") return "";
  for (const [limit, line] of ERA_POOL) {
    if (year < limit) return line;
  }
  return ERA_POOL[ERA_POOL.length - 1][1];
}

export function scenario(gameToken, roundIndex, part, record = {}) {
  const rng = rngFor(String(gameToken), String(roundIndex), String(part));
  const moment = choice(TIME_POOL, rng);
  const weather = choice(WEATHER_POOL, rng);
  const spot = choice(SPOT_POOL, rng);
  const partLine = PART_POOL[part] || "镜头对准机身局部。";
  const lines = [`${moment} · ${weather} · ${spot}。`];
  const bodyLine = BODY_POOL[record.body_class];
  if (bodyLine) lines.push(bodyLine);
  const era = eraLine(record.year);
  if (era) lines.push(era);
  lines.push(partLine);
  return { moment, weather, spot, line: lines.join(" ") };
}

export function summaryLine(total, average, exactCount, rounds, rankName) {
  if (rounds <= 0) return "";
  return `今天在围栏边守了 ${rounds} 个回合，认对了 ${exactCount} 架；总分 ${total.toFixed(1)}（平均 ${average.toFixed(1)}）。当前段位：${rankName}。`;
}

export function setupLine(day = null) {
  const key = day || new Date().toISOString().slice(0, 10);
  const rng = rngFor("setup", key);
  return `今日机坪：${choice(WEATHER_POOL, rng)}，${choice(SPOT_POOL, rng)}。`;
}
