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
//   kearashiAt({ sst, airT, wind, sunAlt }, config)
//     … けあらし（蒸気霧）の目安 → { score, level: { key, label }, diff, factors: [{ label, value, effect, text }] }（0.19.0〜）
//   mirrorChances({ extremes, sunEvents, windAt, waveAt }, config)
//     … 水鏡の時間帯（干潮の前後 × 日の出・日の入りの前後 × 弱い風）
//       → [{ start, end, kind: 'morning' | 'evening', sunTime, low, windMax, wave, grade: 'best' | 'ok' | 'windy' }]（0.19.0〜）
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

// ---- けあらし（蒸気霧）の目安（0.19.0〜）
//   冷えた空気が、それより暖かい海の上に出ると、海面から蒸発した水蒸気がすぐに冷やされて湯気のような霧になる。
//   差が大きいほど濃く立つ。風が強いと吹き飛ばされ、日差しで空気が暖まると消える
export function kearashiAt({ sst, airT, wind = null, sunAlt = null }, config) {
  const k = config.marine.kearashi;
  const levelOf = (score) => k.levels.find((l) => score >= l.min) ?? k.levels[k.levels.length - 1];
  if (sst == null || airT == null) {
    return { score: -99, level: levelOf(-99), diff: null, factors: [{ label: '海面水温・気温', value: '—', effect: 0, text: '海面水温か気温の計算値が無いため、判定できません' }] };
  }
  const diff = sst - airT;
  const factors = [];
  const step = [...k.diffSteps].reverse().find((d) => diff >= d.min);
  let score = step ? step.score : 0;
  factors.push({
    label: '海面水温 − 気温',
    value: `${diff.toFixed(1)}℃`,
    effect: score,
    text: step
      ? `海が空気より ${Math.round(diff)}℃ 暖かい。差が大きいほど湯気が濃く立つ`
      : diff > 0
        ? `海と空気の差が ${k.diffSteps[0].min}℃ に届かない`
        : '空気のほうが海より暖かい（けあらしは出ない）',
  });
  if (wind != null) {
    if (wind >= k.windGaleMs) {
      score = Math.min(score, 0);
      factors.push({ label: '風', value: `${wind.toFixed(1)}m/s`, effect: -9, text: '風が強く、霧はすぐ吹き飛ばされる' });
    } else if (wind >= k.windStrongMs) {
      score -= 1;
      factors.push({ label: '風', value: `${wind.toFixed(1)}m/s`, effect: -1, text: '風がやや強く、霧が流されて薄くなる' });
    } else if (wind < k.windCalmMs) {
      score -= 0.5;
      factors.push({ label: '風', value: `${wind.toFixed(1)}m/s`, effect: -0.5, text: 'ほぼ無風。霧は海面の近くに薄くたまりやすい' });
    } else {
      factors.push({ label: '風', value: `${wind.toFixed(1)}m/s`, effect: 0, text: '弱い風。冷たい空気が海の上へ流れ出る' });
    }
  }
  if (airT > k.airWarmC && step) {
    score -= 1;
    factors.push({ label: '気温', value: `${airT.toFixed(1)}℃`, effect: -1, text: `気温が ${k.airWarmC}℃ より高く、湯気が見えにくい` });
  }
  if (sunAlt != null && sunAlt > k.sunHighDeg && step) {
    score -= 1;
    factors.push({ label: '日差し', value: `太陽の高さ ${Math.round(sunAlt)}°`, effect: -1, text: '日差しで空気が暖まり、霧は消えやすい' });
  }
  return { score, level: levelOf(score), diff, factors };
}

// ---- 水鏡の時間帯（0.19.0〜）
//   extremes … tideExtremes の結果（干潮だけを使う）
//   sunEvents … [{ kind: 'morning' | 'evening', time }]（日の出・日の入り）
//   windAt(time) / waveAt(time) … その時刻の風（m/s）・波の高さ（m）。値が無ければ null
export function mirrorChances({ extremes, sunEvents, windAt, waveAt = () => null }, config) {
  const m = config.marine.mirror;
  const H = 3600000;
  const out = [];
  for (const ev of sunEvents) {
    if (!ev?.time) continue;
    const a0 = ev.time.getTime() - m.lightMin * 60000;
    const a1 = ev.time.getTime() + m.lightMin * 60000;
    // 光の時間帯に、前後 lowTideHours 時間が重なる干潮のうち、いちばん近いもの
    let best = null;
    for (const e of extremes) {
      if (e.kind !== 'low') continue;
      const b0 = e.time.getTime() - m.lowTideHours * H;
      const b1 = e.time.getTime() + m.lowTideHours * H;
      const s = Math.max(a0, b0);
      const t = Math.min(a1, b1);
      if (t - s < 10 * 60000) continue; // 重なりが10分未満は数えない
      const gap = Math.abs(e.time - ev.time);
      if (!best || gap < best.gap) best = { e, s, t, gap };
    }
    if (!best) continue;
    // 重なった時間の中の、風・波のいちばん強い値（15分ごとに見る）
    let windMax = null;
    let wave = null;
    for (let x = best.s; x <= best.t; x += 15 * 60000) {
      const w = windAt(new Date(x));
      if (w != null) windMax = Math.max(windMax ?? 0, w);
      const h = waveAt(new Date(x));
      if (h != null) wave = Math.max(wave ?? 0, h);
    }
    let grade = windMax == null ? 'ok' : windMax <= m.windBestMs ? 'best' : windMax <= m.windOkMs ? 'ok' : 'windy';
    if (wave != null && wave > m.waveMaxM) grade = grade === 'best' ? 'ok' : 'windy';
    out.push({ start: new Date(best.s), end: new Date(best.t), kind: ev.kind, sunTime: ev.time, low: best.e, windMax, wave, grade });
  }
  return out.sort((x, y) => x.start - y.start);
}
