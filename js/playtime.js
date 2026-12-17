// 每日游玩时长限制的纯计算。时间按浏览器本地日历日计算。
// 规则：周日–周五每天 30 分钟；周六 60 分钟；每天本地 00:00 重置。

export const WEEKDAY_LIMIT_MINUTES = 30;
export const SATURDAY_LIMIT_MINUTES = 60;
export const WARN_BEFORE_MS = 5 * 60 * 1000;

export function dayKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isSaturday(date = new Date()) {
  return date.getDay() === 6;
}

export function limitMinutesForDate(date = new Date()) {
  return isSaturday(date) ? SATURDAY_LIMIT_MINUTES : WEEKDAY_LIMIT_MINUTES;
}

export function limitMsForDate(date = new Date()) {
  return limitMinutesForDate(date) * 60 * 1000;
}

export function normalizeDailyUsage(raw, now = new Date()) {
  const key = dayKey(now);
  const limitMs = limitMsForDate(now);
  if (!raw || typeof raw !== "object" || raw.date !== key) {
    return { date: key, usedMs: 0, warned: false };
  }
  const used = Number(raw.usedMs);
  return {
    date: key,
    usedMs: Number.isFinite(used)
      ? Math.min(limitMs, Math.max(0, used))
      : 0,
    warned: Boolean(raw.warned),
  };
}

export function msUntilNextMidnight(now = new Date()) {
  const next = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    0
  );
  return Math.max(0, next.getTime() - now.getTime());
}

/** 剩余时间，显示为 MM:SS（例如 29:59、60:00）。 */
export function formatRemaining(ms) {
  const totalSeconds = Math.max(0, Math.ceil(Number(ms) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/** 距离重置的倒计时，显示为 HH:MM:SS。 */
export function formatUntilReset(ms) {
  const totalSeconds = Math.max(0, Math.floor(Number(ms) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
