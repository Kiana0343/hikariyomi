// 日時とタイムゾーンの道具です。
// 「その地域の暦の上での1日（0時〜24時）」を求めたり、時刻を「6:32」の形にしたりします。
// タイムゾーンは js/config.js の timeZone（当面は 'Asia/Tokyo'）を渡して使います。

const partsCache = new Map();

function formatter(timeZone) {
  if (!partsCache.has(timeZone)) {
    partsCache.set(
      timeZone,
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
        weekday: 'short',
      }),
    );
  }
  return partsCache.get(timeZone);
}

const WEEKDAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

// その瞬間の、指定タイムゾーンでの年月日・時分秒・曜日（0=日曜）
export function zonedParts(date, timeZone) {
  const p = {};
  for (const { type, value } of formatter(timeZone).formatToParts(date)) p[type] = value;
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour),
    minute: Number(p.minute),
    second: Number(p.second),
    weekday: WEEKDAY_INDEX[p.weekday],
  };
}

// その瞬間における、タイムゾーンと世界時の差（分）。日本なら +540
export function offsetMinutes(date, timeZone) {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

// 指定タイムゾーンの「年・月・日 時:分」を Date（瞬間）に直す
export function zonedDate(year, month, day, hour = 0, minute = 0, timeZone) {
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute));
  const off1 = offsetMinutes(guess, timeZone);
  const first = new Date(guess.getTime() - off1 * 60000);
  const off2 = offsetMinutes(first, timeZone); // 夏時間の切り替わり付近の補正
  return off1 === off2 ? first : new Date(guess.getTime() - off2 * 60000);
}

// date を含む「暦の上の1日」：{ start, end, year, month, day }
export function dayRange(date, timeZone) {
  const p = zonedParts(date, timeZone);
  const start = zonedDate(p.year, p.month, p.day, 0, 0, timeZone);
  const next = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  const end = zonedDate(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 0, 0, timeZone);
  return { start, end, year: p.year, month: p.month, day: p.day };
}

const pad2 = (n) => String(n).padStart(2, '0');

// 「6:32」（秒は四捨五入して分にまとめる）
export function formatTime(date, timeZone, { seconds = false } = {}) {
  if (!date) return '—';
  const rounded = seconds ? date : new Date(Math.round(date.getTime() / 60000) * 60000);
  const p = zonedParts(rounded, timeZone);
  return seconds ? `${p.hour}:${pad2(p.minute)}:${pad2(p.second)}` : `${p.hour}:${pad2(p.minute)}`;
}

const WEEKDAY_JA = ['日', '月', '火', '水', '木', '金', '土'];

// 「2026年12月13日（日）」
export function formatDate(date, timeZone, { year = true, weekday = true } = {}) {
  const p = zonedParts(date, timeZone);
  const y = year ? `${p.year}年` : '';
  const w = weekday ? `（${WEEKDAY_JA[p.weekday]}）` : '';
  return `${y}${p.month}月${p.day}日${w}`;
}

// 「12/24 10:28」
export function formatShortDateTime(date, timeZone) {
  const p = zonedParts(new Date(Math.round(date.getTime() / 60000) * 60000), timeZone);
  return `${p.month}/${p.day} ${p.hour}:${pad2(p.minute)}`;
}

// 分を「9時間47分」に
export function formatDuration(minutes) {
  if (minutes == null || !Number.isFinite(minutes)) return '—';
  const m = Math.round(minutes);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}時間${m % 60}分` : `${m}分`;
}

// 同じ暦の日かどうか
export function sameDay(a, b, timeZone) {
  const x = zonedParts(a, timeZone);
  const y = zonedParts(b, timeZone);
  return x.year === y.year && x.month === y.month && x.day === y.day;
}
