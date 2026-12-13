// 朝焼け・夕焼けの目安（画面には触れません。入力 → 結果を返すだけ）
//
//   pathPoints(lat, lon, { rise, set }, config)
//     … 光の通り道として雲を見る地点。日の出・日の入りの方位角（度）に、config.glow.pathKm だけ進んだところ
//       → [{ event: 'rise'|'set', km, azimuth, lat, lon }]
//
//   glowAt({ site, path }, config)
//     … ある時刻（日の出・日の入り）の目安。
//       site … 撮影地の値 { cloud_cover_high, cloud_cover_mid, cloud_cover_low, precipitation, precipitation_probability }
//       path … 光の通り道の値 [{ km, low, mid }]（取れなかったときは null）
//       aod  … エアロゾルの量（大気質。無ければ null）。多いと色がくすむので、点数を少しだけ下げる（config.haze.glowAod）
//     → { score(0〜100), level: { key, label }, canvas(上空の雲 %), block(光の通り道の雲 %), factors: [...] }
//       factors … 根拠の一覧 [{ key, label, value, effect(-2〜+2), text }]
//
//   glowForEvent(siteData, pathData, event, time, config, airData)
//     … 天気のデータ（js/api/weather.js の形）から、time にいちばん近い毎正時の値を取り出して glowAt を呼ぶ
//       airData … 大気質（js/api/air.js の形。無くてもよい）
//
// 考え方（README「朝焼け・夕焼けの目安」にも図つきで説明しています）
//   1. 焼けるのは主に中層・高層の雲。日の出前・日の入り後に、地平線の下の太陽が下から照らす
//      → 上空の雲が「ほどよく」ある（3〜7割）ほど点が高い。全く無いと焼ける雲が無く、一面だとすき間から光が入りにくい
//   2. 撮影地の低い雲が多いと、上空の雲が隠れて見えない
//   3. 太陽の側（日の出・日の入りの方角）の地平線近くに厚い雲があると、光が上空の雲まで届かない（光の通り道）
//   4. 雨が降っていると暗くなりやすい
// 点数とその段階の境目は js/config.js の glow で変えられます。

import { destination } from './geo.js';
import { nearestHourIndex } from './weather.js';

// [x, y] の表を直線でつないで、x のときの y を返す
export function interp(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i];
    if (x <= x1) {
      const [x0, y0] = table[i - 1];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return table[table.length - 1][1];
}

// 高層と中層を合わせた「上空の雲」の量（%）。重なりを考えて 1−(1−高)(1−中)
export function upperCloud(high, mid) {
  if (high == null && mid == null) return null;
  const h = (high ?? 0) / 100;
  const m = (mid ?? 0) / 100;
  return (1 - (1 - h) * (1 - m)) * 100;
}

const roundTo = (v, step) => Math.round(v / step) * step;

export function pathPoints(lat, lon, azimuths, config) {
  const g = config.glow;
  const out = [];
  for (const event of ['rise', 'set']) {
    const az = azimuths?.[event];
    if (az == null || !Number.isFinite(az)) continue;
    const azimuth = ((roundTo(az, g.pathAzimuthStepDeg) % 360) + 360) % 360;
    for (const km of g.pathKm) {
      const p = destination(lat, lon, azimuth, km * 1000);
      const d = 10 ** g.pathCoordDigits;
      out.push({ event, km, azimuth, lat: Math.round(p.lat * d) / d, lon: Math.round(p.lon * d) / d });
    }
  }
  return out;
}

// 光の通り道の雲（%）：いちばんさえぎる地点の値。近い地点（最初の距離）だけ中層も一部数える
export function pathBlock(path, config) {
  if (!path?.length) return null;
  const nearKm = Math.min(...path.map((p) => p.km));
  let worst = null;
  for (const p of path) {
    if (p.low == null) continue;
    const midPart = p.km === nearKm && p.mid != null ? p.mid * config.glow.pathMidWeight : 0;
    const v = Math.max(p.low, midPart);
    worst = worst == null ? v : Math.max(worst, v);
  }
  return worst;
}

export function levelOf(score, config) {
  const lv = config.glow.levels.find((l) => score >= l.min) ?? config.glow.levels[config.glow.levels.length - 1];
  return { key: lv.key, label: lv.label };
}

const r = (v) => Math.round(v);

export function glowAt({ site, path, aod = null }, config) {
  const g = config.glow;
  const canvas = upperCloud(site.cloud_cover_high, site.cloud_cover_mid);
  if (canvas == null) return null;
  const low = site.cloud_cover_low ?? 0;
  const block = pathBlock(path, config);
  const rain = site.precipitation ?? 0;

  const canvasPt = interp(g.canvas, canvas);
  const lowMul = interp(g.lowAtSite, low);
  const pathMul = block == null ? 1 : interp(g.pathBlock, block);
  const rainMul = rain >= g.rainMm ? g.rainFactor : 1;
  const hz = config.haze;
  const aodMul = aod != null && aod >= hz.glowAod ? hz.glowFactor : 1;
  const score = Math.max(0, Math.min(100, canvasPt * lowMul * pathMul * rainMul * aodMul));

  const factors = [];
  // 1. 上空の雲
  let canvasText;
  let canvasEffect;
  if (canvas < 10) [canvasText, canvasEffect] = ['上空に雲がほとんどなく、焼ける雲がない（空の色のグラデーションは見られる）', -1];
  else if (canvas < 30) [canvasText, canvasEffect] = ['上空の雲は少なめ。焼けても一部だけ', 0];
  else if (canvas <= 70) [canvasText, canvasEffect] = ['焼ける雲がほどよくある', 2];
  else if (canvas < 90) [canvasText, canvasEffect] = ['上空の雲が多め。すき間から光が入れば広く焼ける', 1];
  else [canvasText, canvasEffect] = ['上空が雲に覆われている。下から光が入らないと焼けにくい', -1];
  factors.push({
    key: 'canvas',
    label: '上空の雲',
    value: `高層 ${r(site.cloud_cover_high ?? 0)}%・中層 ${r(site.cloud_cover_mid ?? 0)}%`,
    effect: canvasEffect,
    text: canvasText,
  });

  // 2. 撮影地の低い雲
  let lowText;
  let lowEffect;
  if (low <= 20) [lowText, lowEffect] = ['低い雲が少なく、上空の雲がよく見える', 1];
  else if (low <= 50) [lowText, lowEffect] = ['低い雲が上空の雲を少し隠す', -1];
  else if (low <= 80) [lowText, lowEffect] = ['低い雲が上空の雲を隠しやすい', -2];
  else [lowText, lowEffect] = ['低い雲で空がほとんど見えない', -2];
  factors.push({ key: 'low', label: '撮影地の低い雲', value: `低層 ${r(low)}%`, effect: lowEffect, text: lowText });

  // 3. 光の通り道
  if (block == null) {
    factors.push({ key: 'path', label: '光の通り道', value: '—', effect: 0, text: '太陽の方角の雲を取得できなかったので、計算に入れていません' });
  } else {
    let t;
    let e;
    if (block <= 20) [t, e] = ['太陽の方角の地平線近くに雲が少なく、光が上空の雲まで届きやすい', 1];
    else if (block <= 50) [t, e] = ['太陽の方角に雲が少しあり、光が一部さえぎられる', -1];
    else if (block <= 80) [t, e] = ['太陽の方角の雲で、光がさえぎられやすい', -2];
    else [t, e] = ['太陽の方角が雲で厚く覆われ、光がほとんど届かない', -2];
    const value = path
      .map((p) => `${p.km}km 先 低層 ${p.low == null ? '—' : `${r(p.low)}%`}${p.mid != null && p.km === Math.min(...path.map((q) => q.km)) ? `・中層 ${r(p.mid)}%` : ''}`)
      .join('／');
    factors.push({ key: 'path', label: '光の通り道', value, effect: e, text: t });
  }

  // 4. 雨
  const prob = site.precipitation_probability;
  if (rain >= g.rainMm) {
    factors.push({ key: 'rain', label: '雨', value: `${rain.toFixed(1)}mm/時`, effect: -2, text: '雨で暗く、焼けにくい' });
  } else {
    factors.push({
      key: 'rain',
      label: '雨',
      value: prob == null ? `${rain.toFixed(1)}mm/時` : `降水確率 ${r(prob)}%`,
      effect: 0,
      text: prob != null && prob >= 50 ? '降水量は少ないが、降る可能性がある' : '雨の心配は小さい',
    });
  }

  // 5. 空気の濁り（大気質の値があるときだけ）
  if (aod != null) {
    if (aod >= hz.glowAod) factors.push({ key: 'aod', label: '空気の濁り', value: `AOD ${aod.toFixed(2)}`, effect: -1, text: '霞が濃く、色がくすみやすい' });
    else if (aod < hz.aod[0]) factors.push({ key: 'aod', label: '空気の濁り', value: `AOD ${aod.toFixed(2)}`, effect: 0, text: '空気が澄んでいて、雲の色がくっきり出やすい' });
    else factors.push({ key: 'aod', label: '空気の濁り', value: `AOD ${aod.toFixed(2)}`, effect: 0, text: '濁りはふつう。色への影響は小さい' });
  }

  return { score, level: levelOf(score, config), canvas, low, block, rain, aod, factors };
}

// 天気のデータの i 番目の時刻の値（撮影地）
function siteAt(data, i) {
  const v = data.values;
  const pick = (k) => v[k]?.[i] ?? null;
  return {
    cloud_cover_high: pick('cloud_cover_high'),
    cloud_cover_mid: pick('cloud_cover_mid'),
    cloud_cover_low: pick('cloud_cover_low'),
    precipitation: pick('precipitation'),
    precipitation_probability: pick('precipitation_probability'),
  };
}

// event（'rise' か 'set'）の時刻 time の目安。天気の値が無い時刻なら null
//   pathData … api の fetchPathClouds の points（無ければ null）
export function glowForEvent(siteData, pathData, event, time, config, airData = null) {
  if (!siteData || !time) return null;
  const i = nearestHourIndex(siteData.times, time);
  if (i < 0) return null;
  const site = siteAt(siteData, i);
  if (site.cloud_cover_high == null && site.cloud_cover_mid == null) return null;
  let path = null;
  const pts = pathData?.filter((p) => p.event === event) ?? [];
  if (pts.length) {
    path = pts
      .map((p) => {
        const k = nearestHourIndex(p.times, time);
        return {
          km: p.km,
          azimuth: p.azimuth,
          lat: p.lat,
          lon: p.lon,
          low: k < 0 ? null : p.values.cloud_cover_low?.[k] ?? null,
          mid: k < 0 ? null : p.values.cloud_cover_mid?.[k] ?? null,
        };
      })
      .filter((p) => p.low != null);
    if (!path.length) path = null;
  }
  let aod = null;
  if (airData) {
    const k = nearestHourIndex(airData.times, time);
    aod = k < 0 ? null : airData.values.aerosol_optical_depth?.[k] ?? null;
  }
  const result = glowAt({ site, path, aod }, config);
  return result ? { ...result, event, time, hourTime: siteData.times[i], site, path } : null;
}
