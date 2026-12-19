// 山の稜線（地平線のプロファイル）と、山に隠れる「実際の」日の出・日の入り・月の出・月の入りの計算です。
// 画面には触れません。入力 → 結果を返すだけ。
//
//   horizonProfile(terrain, config)
//     … 地点から 360° の方向ごとに、いちばん高く見える地形の角度（見上げる角度。下を見下ろすときは負）と、その地形までの距離。
//       terrain は js/api/elevation.js の fetchTerrain の結果（標高を引く道具）
//       → { lat, lon, siteZ, eyeZ, step, angles: Float32Array（度）, dists: Float32Array（m）, maxAngle, minAngle }
//   horizonAt(profile, azimuth)          … その方位の稜線の角度（度。刻みの間は直線で補う）
//   ridgePoints(profile)                 … 稜線になっている地形の位置 [{ azimuth, lat, lon, distanceM }]（地図に描く）
//   peaks(profile, count)                … 高く見える山（まわりより高い方向）を高い順に [{ azimuth, angle, distanceM }]
//   bodyDay(profile, 'sun'|'moon', date, config)
//     … その日の太陽・月が、山の上に見えている時間帯・山に隠れている時間帯と、実際の出・入り
//   stateAt(profile, body, date, config) … その瞬間に見えているか（天体の高さ・稜線の高さ）
//
// ほかのパネル（光の色帯・被写体の向き・朝焼け）で山の影を使うとき（0.13.1〜）
//   profileKey({ lat, lon })            … 稜線を覚えておく地点の目印（約10m に丸めた座標）
//   shadeFor(state, config)             … 山の稜線パネルが計算済みなら、表示中の日の太陽（bodyDay の結果）。無ければ null
//       山の稜線パネルが store の horizon に { key, profile } を入れる。標高の読み込みは、そのパネルを開いたときだけ
//   inSpans(spans, time)                … その時刻が時間帯の一覧 [{ start, end }] のどれかに入っているか
//   splitRuns(runs, hidden, extra)      … 時間帯の一覧から、山に隠れている部分を切り出して { ...extra } に置き換える
//       extra は関数でもよい（extra(h) → 隠れている時間帯 h ごとの中身。山と建物の影を分けるとき。js/calc/shade.js）
//
// ダイヤモンド富士・パール富士の検索（js/calc/alignment.js、0.15.0〜）とも分け合う
//   refraction(g, config)               … 大気差（度）。大気差を含まない高さ g（度）→ 見かけで持ち上がる量
//   semiDiameter('sun'|'moon', distanceKm, config) … 見かけの半径（度）
//
// 見え方の決め方
//   - 地形の見かけの角度 = atan((地形の高さ − 目の高さ − 地球の丸みで下がる分) / 距離)
//     地球の丸みで下がる分は 距離² ÷ (2 × 地球の半径) × (1 − k)。k は地上の景色の光の曲がり（config.horizon.refractionK）
//   - 天体は「見かけの高さ」（大気差込み）で比べる。大気差は見かけの高さ0°で暦と同じ 35分8秒になる式（下の refraction）
//   - 出・入りの決め方は国立天文台の暦と同じ：太陽は上の縁、月は中心が稜線に重なる瞬間。
//     だから山が無い（海の上の平らな地平線）ところでは、暦の日の出入りとほぼ同じ時刻になります（目の高さの分だけ少し早い・遅い）

import { BODY, observer, position } from './astro-engine.js';
import { destination } from './geo.js';
import { dayRange } from '../core/time.js';
import { sunDay } from './sun.js';
import { moonDay } from './moon.js';

const RAD = Math.PI / 180;
const TILE = 256;
const EARTH_CIRCUMFERENCE_M = 40075016.686;
const MOON_RADIUS_KM = 1737.4;

const norm = (a) => ((a % 360) + 360) % 360;

function mercator(lat, lon) {
  const rad = lat * RAD;
  return { mx: (lon + 180) / 360, my: (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 };
}

// ===== ほかのパネルと分け合う =====

export function profileKey(loc) {
  return loc ? `${loc.lat.toFixed(4)},${loc.lon.toFixed(4)}` : null;
}

// 稜線ごと・日ごとの太陽の計算を覚えておく（いくつものパネルが同じものを使うため）
const sunMemo = new WeakMap();
export function shadeFor(state, config) {
  const h = state.horizon;
  if (!h?.profile || !state.location || h.key !== profileKey(state.location)) return null;
  const { start } = dayRange(state.datetime, config.timeZone);
  let byDay = sunMemo.get(h.profile);
  if (!byDay) sunMemo.set(h.profile, (byDay = new Map()));
  const k = start.getTime();
  if (!byDay.has(k)) {
    if (byDay.size > 8) byDay.clear();
    byDay.set(k, bodyDay(h.profile, 'sun', state.datetime, config));
  }
  return byDay.get(k);
}

export function inSpans(spans, time) {
  return Boolean(spans?.some((s) => time >= s.start && time < s.end));
}

export function splitRuns(runs, hidden, extra) {
  if (!hidden?.length) return runs;
  const out = [];
  for (const r of runs) {
    let pieces = [{ ...r }];
    for (const h of hidden) {
      const next = [];
      for (const p of pieces) {
        if (p.shade || h.end <= p.start || h.start >= p.end) {
          next.push(p);
          continue;
        }
        if (h.start > p.start) next.push({ ...p, end: h.start });
        next.push({ ...p, ...(typeof extra === 'function' ? extra(h) : extra), start: h.start > p.start ? h.start : p.start, end: h.end < p.end ? h.end : p.end, shade: true });
        if (h.end < p.end) next.push({ ...p, start: h.end });
      }
      pieces = next;
    }
    for (const p of pieces) {
      // 隣り合う同じ影（元の時間帯の区切りで分かれたもの）は1つにつなぐ
      const last = out[out.length - 1];
      if (p.shade && last?.shade && last.label === p.label && last.end.getTime() === p.start.getTime()) out[out.length - 1] = { ...last, end: p.end };
      else out.push(p);
    }
  }
  return out;
}

// ===== 稜線 =====

export function horizonProfile(terrain, config) {
  const cfg = config.horizon;
  const { lat, lon } = terrain;
  const R = cfg.earthRadiusM;
  const curv = (1 - cfg.refractionK) / (2 * R);
  const eyeZ = (terrain.siteZ ?? 0) + cfg.eyeHeightM;
  const maxZ = Math.max(terrain.maxZ ?? 4000, eyeZ);
  const n = Math.round(360 / cfg.azStepDeg);
  const step = 360 / n;
  const angles = new Float32Array(n);
  const dists = new Float32Array(n);
  const bands = cfg.bands;
  const maxM = bands[bands.length - 1].toM;
  const cosLat = Math.cos(lat * RAD);
  // 帯ごとの、1歩の長さ（m）と、メルカトルの座標をその帯のズームの画素に直す倍率
  const bandInfo = bands.map((b) => ({
    zoom: b.zoom,
    toM: b.toM,
    stepM: ((EARTH_CIRCUMFERENCE_M * cosLat) / (TILE * 2 ** b.zoom)) * cfg.stepPx,
    world: TILE * 2 ** b.zoom,
  }));
  // 方向線の上の点の位置は、KNOT_M ごとに正しく（大円で）求め、その間は直線で補う
  const KNOT_M = 5000;
  const knots = Math.ceil(maxM / KNOT_M) + 1;
  const kx = new Float64Array(knots);
  const ky = new Float64Array(knots);

  for (let i = 0; i < n; i++) {
    const az = i * step;
    for (let k = 0; k < knots; k++) {
      const p = k === 0 ? { lat, lon } : destination(lat, lon, az, k * KNOT_M);
      const m = mercator(p.lat, p.lon);
      // 経度 180° をまたぐことは日本では無いので、そのまま
      kx[k] = m.mx;
      ky[k] = m.my;
    }
    let best = -Infinity; // 見かけの角度の tan
    let bestD = 0;
    let d = cfg.startM;
    for (const b of bandInfo) {
      for (; d <= b.toM; d += b.stepM) {
        // ここから先、どんなに高い山があっても今の最大を超えないなら打ち切る
        if ((maxZ - eyeZ) / d - curv * d < best) break;
        const kf = d / KNOT_M;
        const k0 = Math.min(knots - 2, Math.floor(kf));
        const f = kf - k0;
        const mx = kx[k0] + (kx[k0 + 1] - kx[k0]) * f;
        const my = ky[k0] + (ky[k0 + 1] - ky[k0]) * f;
        const h = terrain.sampleMercator(b.zoom, mx * b.world, my * b.world);
        const t = (h - eyeZ) / d - curv * d;
        if (t > best) {
          best = t;
          bestD = d;
        }
      }
      if (d > b.toM) continue;
      break; // 打ち切った
    }
    // 何も見つからない（ありえないが念のため）ときは、遠くの海面
    if (!Number.isFinite(best)) {
      best = -eyeZ / maxM - curv * maxM;
      bestD = maxM;
    }
    angles[i] = Math.atan(best) / RAD;
    dists[i] = bestD;
  }
  let maxAngle = -90;
  let minAngle = 90;
  for (const a of angles) {
    if (a > maxAngle) maxAngle = a;
    if (a < minAngle) minAngle = a;
  }
  return { lat, lon, siteZ: terrain.siteZ, siteSource: terrain.siteSource ?? null, eyeZ, step, angles, dists, maxAngle, minAngle, maxM };
}

// その方位の稜線の角度（度）
export function horizonAt(profile, azimuth) {
  const { angles, step } = profile;
  const n = angles.length;
  const f = norm(azimuth) / step;
  const i0 = Math.floor(f) % n;
  const i1 = (i0 + 1) % n;
  const t = f - Math.floor(f);
  return angles[i0] + (angles[i1] - angles[i0]) * t;
}

export function distanceAt(profile, azimuth) {
  return profile.dists[Math.round(norm(azimuth) / profile.step) % profile.dists.length];
}

// 稜線になっている地形の位置。地図に線で描くときは、距離が大きく跳ぶところで切る（segments）
export function ridgePoints(profile, { jumpRatio = 0.25 } = {}) {
  const { lat, lon, step, dists, angles } = profile;
  const pts = [];
  for (let i = 0; i < dists.length; i++) {
    const az = i * step;
    const p = destination(lat, lon, az, dists[i]);
    pts.push({ azimuth: az, lat: p.lat, lon: p.lon, distanceM: dists[i], angle: angles[i] });
  }
  const segments = [];
  let cur = [];
  for (let i = 0; i <= pts.length; i++) {
    const p = pts[i % pts.length];
    const prev = cur[cur.length - 1];
    if (prev && Math.abs(p.distanceM - prev.distanceM) > jumpRatio * Math.max(p.distanceM, prev.distanceM)) {
      if (cur.length > 1) segments.push(cur);
      cur = [];
    }
    cur.push(p);
  }
  if (cur.length > 1) segments.push(cur);
  return { points: pts, segments };
}

// 高く見える山：前後 windowDeg の中でいちばん高い方向で、まわりの低いところより minRiseDeg 以上高いもの
export function peaks(profile, count = 4, { windowDeg = 12, minRiseDeg = 0.3 } = {}) {
  const { angles, dists, step } = profile;
  const n = angles.length;
  const w = Math.max(1, Math.round(windowDeg / step));
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = angles[i];
    let isMax = true;
    let low = a;
    for (let k = -w; k <= w && isMax; k++) {
      if (!k) continue;
      const b = angles[(i + k + n) % n];
      if (b > a || (b === a && k < 0)) isMax = false;
      if (b < low) low = b;
    }
    if (isMax && a - low >= minRiseDeg && a > 0) out.push({ azimuth: i * step, angle: a, distanceM: dists[i] });
  }
  return out.sort((p, q) => q.angle - p.angle).slice(0, count);
}

// ===== 太陽・月が見えるか =====

export function semiDiameter(body, distanceKm, config) {
  const r = body === 'sun' ? config.astro.sunRadiusKm : MOON_RADIUS_KM;
  return Math.atan(r / distanceKm) / RAD;
}

// 大気差（度）：大気差を含まない高さ g（度）→ 見かけで持ち上がる量。Saemundsson の式（Astronomy Engine の標準と同じ形）を、
// 見かけの高さ0°のときに暦と同じ値（config.astro.refractionDeg＝35分8秒）になるよう少しだけ大きくして使う
const saemundsson = (g) => {
  const h = Math.max(-1, g);
  return 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * RAD) / 60;
};
let refrScale = null;
export function refraction(g, config) {
  if (refrScale == null) refrScale = config.astro.refractionDeg / saemundsson(-config.astro.refractionDeg);
  return g > 89 ? 0 : saemundsson(g) * refrScale;
}

// その瞬間の天体：見かけの高さ（大気差込み）、方位、出入りを決める点（太陽は上の縁、月は中心）の見かけの高さ top。
// 大気差は高さで変わるので、決める点の高さで計算する
function sampleBody(profile, body, time, obs, config) {
  const p = position(BODY[body], time, obs, { refraction: false });
  const edgeG = p.altitude + (body === 'sun' ? semiDiameter('sun', p.distanceKm, config) : 0);
  const top = edgeG + refraction(edgeG, config);
  const altitude = p.altitude + refraction(p.altitude, config);
  const ridge = horizonAt(profile, p.azimuth);
  return { time, azimuth: p.azimuth, altitude, top, ridge, visible: top > ridge, aboveFlat: top > 0 };
}

export function stateAt(profile, body, date, config) {
  const obs = observer(profile.lat, profile.lon, 0);
  return sampleBody(profile, body, date, obs, config);
}

// 「見えている」の切り替わりを、1秒の細かさまで詰める
function refine(profile, body, a, b, key, obs, config) {
  let lo = a;
  let hi = b;
  while (hi.time - lo.time > 1000) {
    const mid = sampleBody(profile, body, new Date((lo.time.getTime() + hi.time.getTime()) / 2), obs, config);
    if (mid[key] === lo[key]) lo = mid;
    else hi = mid;
  }
  return hi[key] === b[key] ? hi : lo;
}

// 真偽の続く時間帯 [{ start, end, startEdge, endEdge }]（edge = その日の始め・終わりで切れているか）
function runs(samples, flags, events, key) {
  const out = [];
  let cur = null;
  for (let i = 0; i < samples.length; i++) {
    const on = flags[i];
    if (on && !cur) cur = { start: i === 0 ? samples[0].time : events.get(`${key}:${i}`).time, startEdge: i === 0 };
    if (!on && cur) {
      cur.end = events.get(`${key}:${i}`).time;
      cur.endEdge = false;
      out.push(cur);
      cur = null;
    }
  }
  if (cur) {
    cur.end = samples[samples.length - 1].time;
    cur.endEdge = true;
    out.push(cur);
  }
  return out;
}

// その日の太陽・月
//   → { body, start, end, samples（sampleMin ごと。図に使う）, visible: [{ start, end }]（山の上に見えている）,
//       hidden: [{ start, end }]（平らな地平線より上なのに山に隠れている＝太陽なら地点が山の影）,
//       rise / set: { time, azimuth, ridge（その方向の稜線の角度）}（実際の出・入り。その日の最初・最後）,
//       flatRise / flatSet: 暦の出・入り（標高0mの平らな地平線。js/calc/sun.js・moon.js）,
//       riseDiffMin / setDiffMin: 実際 − 暦（分）}
export function bodyDay(profile, body, date, config) {
  const { start, end } = dayRange(date, config.timeZone);
  const obs = observer(profile.lat, profile.lon, 0);
  const stepMs = (config.horizon.sampleMin ?? 2) * 60000;
  const samples = [];
  for (let t = start.getTime(); t <= end.getTime(); t += stepMs) samples.push(sampleBody(profile, body, new Date(t), obs, config));
  if (samples[samples.length - 1].time < end) samples.push(sampleBody(profile, body, end, obs, config));

  // 切り替わりの瞬間（i 番目の点の直前で変わったもの）
  const events = new Map();
  for (let i = 1; i < samples.length; i++) {
    for (const key of ['visible', 'aboveFlat']) {
      if (samples[i][key] !== samples[i - 1][key]) events.set(`${key}:${i}`, refine(profile, body, samples[i - 1], samples[i], key, obs, config));
    }
  }
  const visible = runs(samples, samples.map((s) => s.visible), events, 'visible');
  const above = runs(samples, samples.map((s) => s.aboveFlat), events, 'aboveFlat');

  // 隠れている時間帯 = 平らな地平線より上 − 見えている
  const hidden = [];
  for (const a of above) {
    let t = a.start;
    for (const v of visible) {
      if (v.end <= t || v.start >= a.end) continue;
      if (v.start > t) hidden.push({ start: t, end: v.start });
      t = v.end > t ? v.end : t;
    }
    if (t < a.end) hidden.push({ start: t, end: a.end });
  }
  const clean = hidden.filter((h) => h.end - h.start >= 30000);

  const at = (time) => {
    if (!time) return null;
    const s = sampleBody(profile, body, time, obs, config);
    return { time, azimuth: s.azimuth, ridge: s.ridge, distanceM: distanceAt(profile, s.azimuth) };
  };
  const firstUp = visible.find((v) => !v.startEdge);
  const lastDown = [...visible].reverse().find((v) => !v.endEdge);
  const rise = at(firstUp?.start ?? null);
  const set = at(lastDown?.end ?? null);

  const flat = body === 'sun' ? sunDay(profile.lat, profile.lon, date, config) : moonDay(profile.lat, profile.lon, date, config);
  const diff = (a, b) => (a && b ? (a.time - b.time) / 60000 : null);
  const total = visible.reduce((sum, v) => sum + (v.end - v.start), 0) / 60000;
  const flatTotal = above.reduce((sum, v) => sum + (v.end - v.start), 0) / 60000;
  return {
    body,
    start,
    end,
    samples,
    visible,
    hidden: clean,
    rise,
    set,
    flatRise: flat.rise ?? null,
    flatSet: flat.set ?? null,
    riseDiffMin: diff(rise, flat.rise),
    setDiffMin: diff(set, flat.set),
    visibleMin: total,
    flatMin: flatTotal,
  };
}
