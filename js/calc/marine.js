// 海辺の潮位・波の読み取り（画面には触れません。入力 → 結果を返すだけ）
//
//   gridDistanceKm(location, grid) … 地点から、値を取った海の格子点までの距離（km）
//   valueAt(times, arr, date, { smooth }) … 1時間ごとの値を、その時刻へつないだ値（前後のどちらかが無ければ null）。
//                                    smooth: true で図の曲線と同じなめらかなつなぎ方（潮位）、省略時は直線
//   tideExtremes(times, levels, config)
//     … 潮位の並びから満潮・干潮を探す → [{ time, height, kind: 'high' | 'low' }]（時刻の順）
//       1時間ごとの値の山・谷を、前後3点を通る放物線で分の単位まで詰めます
//   tideTrend(times, levels, date) … { kind: 'rising' | 'falling' | 'slack', rateM（1時間あたりの変化 m） } または null
//   nextExtreme(extremes, date)   … date より後の、いちばん近い満潮・干潮
//   lunarDay(date, config)        … 旧暦の日（1〜30）。朔（新月）を含む日を 1日とする。天文ライブラリを使う
//   tideName(date, config)        … { name: '大潮' など, lunarDay }。天文ライブラリを使う
//   waveLevel(heightM, config)    … 波の高さの呼び方（WMO の海面状態の区分）{ label, tone, max }
//
// 考え方
//   - 潮位は Open-Meteo の sea_level_height_msl（平均海面からの高さ）。潮汐のほか、気圧（吸い上げ）や海水の膨張などの
//     ゆっくりした変化も入っている。潮位表（潮位表基準面＝大潮の平均的な干潮面が 0）とは基準が違うので、
//     数字そのものより「満潮・干潮の時刻」と「上がり下がり・潮位の差」を見るためのもの
//   - 潮名は月の満ち欠け（旧暦の日付）だけで決まる呼び方で、計算値ではない
// しきい値は js/config.js の marine。

import { searchMoonPhase } from './astro-engine.js';
import { inverse } from './geo.js';
import { dayRange } from '../core/time.js';

const DAY = 86400000;

export function gridDistanceKm(location, grid) {
  if (!location || !grid) return null;
  return inverse(location.lat, location.lon, grid.lat, grid.lon).distanceM / 1000;
}

export function valueAt(times, arr, date, { smooth = false } = {}) {
  if (!times?.length || !arr) return null;
  const t = date.getTime();
  const step = times.length > 1 ? times[1] - times[0] : DAY;
  const k = Math.floor((t - times[0]) / step);
  if (k < 0 || k >= times.length) return null;
  const a = arr[k];
  if (t === times[k].getTime()) return a;
  const b = arr[k + 1];
  if (a == null || b == null) return null;
  const r = (t - times[k]) / (times[k + 1] - times[k]);
  if (smooth) {
    // 図の曲線（js/ui/marine-figure.js の Catmull-Rom）と同じつなぎ方。前後の値が無い端は直線と同じ扱い
    const p0 = arr[k - 1] ?? a;
    const p3 = arr[k + 2] ?? b;
    const r2 = r * r;
    const r3 = r2 * r;
    return 0.5 * (2 * a + (-p0 + b) * r + (2 * p0 - 5 * a + 4 * b - p3) * r2 + (-p0 + 3 * a - 3 * b + p3) * r3);
  }
  return a + (b - a) * r;
}

// 1時間ごとの山・谷の候補（放物線で詰める）
function rawExtremes(times, levels) {
  const out = [];
  for (let i = 1; i < times.length - 1; i++) {
    const a = levels[i - 1];
    const b = levels[i];
    const c = levels[i + 1];
    if (a == null || b == null || c == null) continue;
    let kind = null;
    if (b > a && b >= c) kind = 'high';
    else if (b < a && b <= c) kind = 'low';
    if (!kind) continue;
    // 平らに続くとき（b == c）は、平らな区間の真ん中を山・谷とする
    let j = i;
    while (j + 1 < times.length && levels[j + 1] === b) j++;
    const after = levels[j + 1];
    if (after == null || (kind === 'high' ? after > b : after < b)) continue;
    const step = times[i + 1] - times[i];
    let time;
    let height = b;
    if (j > i) {
      time = new Date((times[i].getTime() + times[j].getTime()) / 2);
    } else {
      const denom = a - 2 * b + c;
      const off = denom !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0;
      time = new Date(times[i].getTime() + off * step);
      height = b - 0.25 * (a - c) * off;
    }
    out.push({ time, height, kind });
    i = j;
  }
  return out;
}

// 同じ種類が近くで続いたら、より高い（低い）ほうを残す（値の抜けで間の山・谷が見つからなかったときは、離れているので両方残す）
const MERGE_WITHIN_MS = 6 * 3600000;
function alternate(list) {
  const out = [];
  for (const e of list) {
    const last = out[out.length - 1];
    if (last && last.kind === e.kind && e.time - last.time < MERGE_WITHIN_MS) {
      if ((e.kind === 'high' && e.height > last.height) || (e.kind === 'low' && e.height < last.height)) out[out.length - 1] = e;
    } else out.push(e);
  }
  return out;
}

export function tideExtremes(times, levels, config) {
  if (!times?.length || !levels) return [];
  const min = config.marine.minTideSwingM;
  let list = alternate(rawExtremes(times, levels));
  // 小さな揺れ（前後との差が min 未満の山と谷の組）を取り除く
  for (let guard = 0; guard < 500; guard++) {
    let k = -1;
    for (let i = 0; i < list.length - 1; i++) {
      if (list[i].kind !== list[i + 1].kind && Math.abs(list[i].height - list[i + 1].height) < min) {
        k = i;
        break;
      }
    }
    if (k < 0) break;
    list.splice(k, 2);
    list = alternate(list);
  }
  return list;
}

export function tideTrend(times, levels, date) {
  const a = valueAt(times, levels, new Date(date.getTime() - 30 * 60000), { smooth: true });
  const b = valueAt(times, levels, new Date(date.getTime() + 30 * 60000), { smooth: true });
  if (a == null || b == null) return null;
  const rateM = b - a; // 1時間あたり
  const kind = Math.abs(rateM) < 0.02 ? 'slack' : rateM > 0 ? 'rising' : 'falling';
  return { kind, rateM };
}

export function nextExtreme(extremes, date) {
  return extremes.find((e) => e.time > date) ?? null;
}

export function lunarDay(date, config) {
  const tz = config.timeZone;
  const day = dayRange(date, tz);
  // その日の終わりより前で、いちばん新しい朔
  const nm = searchMoonPhase(0, new Date(day.end.getTime() - 1), -35);
  if (!nm) return null;
  const nmDay = dayRange(nm, tz).start;
  return Math.round((day.start - nmDay) / DAY) + 1;
}

export function tideName(date, config) {
  const d = lunarDay(date, config);
  if (d == null) return null;
  for (const [name, days] of Object.entries(config.marine.tideNames)) {
    if (days.includes(d)) return { name, lunarDay: d };
  }
  return { name: null, lunarDay: d };
}

export function waveLevel(heightM, config) {
  if (heightM == null) return null;
  return config.marine.waveLevels.find((l) => heightM <= l.max) ?? config.marine.waveLevels[config.marine.waveLevels.length - 1];
}
