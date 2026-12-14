// 星空・天の川の目安（画面には触れません。入力 → 結果を返すだけ）
//
//   nightRange(date, config) … date を含む「夜」（その日の 12時〜次の日の 12時。0〜12時なら前の日の夜）
//   nightPlan(lat, lon, date, config, weatherData)
//     … その夜の、日の入り・天文薄明の終わり／始まり・日の出、10分ごとの太陽・月・天の川の中心の高さ、
//       天の川の中心が見える時間帯、月が出ている時間帯、1時間ごとの星空の段階
//   skyAt({ sunAlt, moonAlt, moonFraction, cloud }, config) … その時刻の星空の段階と根拠
//   moonLight(moonAlt, fraction, config) … 月明かりの影響（none / small / large）
//   nextGcNight(lat, lon, from, config) … 天の川の中心が次に見え始める夜（今夜見えないとき用）
//   nightSummary(lat, lon, date, config, weatherData) … この先の一覧用の夜ごとのまとめ
//
// 考え方
//   - 星がいちばんよく見えるのは、太陽が地平線の下 18° より深い時間（天文薄明の終わり〜始まり）
//   - 月が出ていると空が明るくなる。明るさは輝面比（満ち欠け）でおおよそ決まり、低い月は大気で暗くなる
//   - 雲は天気の計算値の全雲量（js/api/weather.js）。雲だけは「目安・計算値」（気象庁の予報ではない）
//   - 天の川の中心（いて座の方向）は、日本では春〜秋の夜に南の空の低いところに見える。冬は昼に空にあるので見えない
// しきい値は js/config.js の stars。

import { BODY, observer, position, searchAltitude, fixedBody, illumination } from './astro-engine.js';
import { zonedParts, zonedDate } from '../core/time.js';
import { nearestHourIndex } from './weather.js';

const MIN = 60000;
const HOUR = 3600000;
const DAY = 86400000;

function obsOf(lat, lon, config) {
  return observer(lat, lon, config.astro.observerHeightM ?? 0);
}

function gcBody(config) {
  const g = config.stars.galacticCenter;
  return fixedBody('galactic-center', g.ra, g.dec, g.ly);
}

// date を含む夜：12時〜次の日の 12時
export function nightRange(date, config) {
  const tz = config.timeZone;
  const p = zonedParts(new Date(date.getTime() - 12 * HOUR), tz);
  const start = zonedDate(p.year, p.month, p.day, 12, 0, tz);
  const n = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  const end = zonedDate(n.getUTCFullYear(), n.getUTCMonth() + 1, n.getUTCDate(), 12, 0, tz);
  return { start, end };
}

// 太陽が altitude（大気差なし）を通る時刻（start〜end の間で最初の1回）
function sunCross(obs, dir, start, end, altitude) {
  const t = searchAltitude(BODY.sun, obs, dir, start, (end - start) / DAY, altitude);
  return t && t < end ? t : null;
}

export function moonLight(moonAlt, fraction, config) {
  const m = config.stars.moon;
  if (moonAlt == null || moonAlt <= 0) return { key: 'none', label: 'なし', text: '月は沈んでいる', effective: 0 };
  const eff = fraction * (moonAlt < m.lowAlt ? m.lowFactor : 1);
  if (eff < m.faint) return { key: 'none', label: 'ほぼなし', text: '細い月（または低い月）で、空はほぼ暗い', effective: eff };
  if (eff < m.bright) return { key: 'small', label: '小さい', text: '月明かりで、淡い星や天の川が少し見えにくい', effective: eff };
  return { key: 'large', label: '大きい', text: '明るい月で空が明るく、天の川はほぼ見えない', effective: eff };
}

function cloudStep(cloud, config) {
  if (cloud == null) return null;
  let n = 0;
  for (const t of config.stars.cloud) if (cloud >= t) n++;
  return n;
}

function levelOf(points, config) {
  const lv = config.stars.levels.find((l) => points >= l.min) ?? config.stars.levels[config.stars.levels.length - 1];
  return { key: lv.key, label: lv.label };
}

// その時刻の星空。太陽が -12° より高い（まだ明るい）ときは null
export function skyAt({ sunAlt, moonAlt, moonFraction, cloud }, config) {
  const ph = config.sunPhases;
  if (sunAlt == null || sunAlt >= ph.nautical) return null;
  const factors = [];
  const dark = sunAlt < ph.astronomical;
  let points = dark ? 3 : 2;
  factors.push({
    key: 'dark',
    label: '空の暗さ',
    value: `太陽の高さ ${sunAlt.toFixed(0)}°`,
    effect: dark ? 1 : -1,
    text: dark ? '天文薄明が終わり、太陽の光は残っていない' : '天文薄明。地平線の近くがまだ少し明るい',
  });

  const ml = moonLight(moonAlt, moonFraction, config);
  const moonPen = ml.key === 'large' ? 2 : ml.key === 'small' ? 1 : 0;
  points -= moonPen;
  factors.push({
    key: 'moon',
    label: '月明かり',
    value: moonAlt != null && moonAlt > 0 ? `月の高さ ${moonAlt.toFixed(0)}°・輝面比 ${Math.round(moonFraction * 100)}%` : `月は地平線の下（輝面比 ${Math.round(moonFraction * 100)}%）`,
    effect: ml.key === 'none' ? 1 : -moonPen,
    text: ml.text,
  });

  const cs = cloudStep(cloud, config);
  if (cs != null) {
    points -= cs;
    const words = ['雲は少ない', 'ところどころ雲がある', '雲が多い', 'ほぼ一面の雲'];
    factors.push({ key: 'cloud', label: '雲', value: `全雲量 ${Math.round(cloud)}%`, effect: cs === 0 ? 1 : -Math.min(2, cs), text: words[cs] });
  } else {
    factors.push({ key: 'cloud', label: '雲', value: '値なし', effect: null, text: '雲の計算値がない日なので、月と暗さだけで見ています' });
  }
  return { points, level: levelOf(points, config), moon: ml, cloudKnown: cs != null, factors };
}

// 高さの並びから、値が level 以上の区間（線形補間で端を出す）
function runsAbove(samples, get, level) {
  const runs = [];
  let cur = null;
  for (let i = 0; i < samples.length; i++) {
    const v = get(samples[i]);
    const ok = v != null && v >= level;
    if (ok && !cur) {
      let start = samples[i].time;
      if (i > 0) {
        const pv = get(samples[i - 1]);
        if (pv != null) start = new Date(samples[i - 1].time.getTime() + ((level - pv) / (v - pv)) * (samples[i].time - samples[i - 1].time));
      }
      cur = { start, end: null, peak: samples[i] };
    } else if (ok && get(samples[i]) > get(cur.peak)) {
      cur.peak = samples[i];
    } else if (!ok && cur) {
      const pv = get(samples[i - 1]);
      cur.end = v != null && pv != null ? new Date(samples[i - 1].time.getTime() + ((pv - level) / (pv - v)) * (samples[i].time - samples[i - 1].time)) : samples[i - 1].time;
      runs.push(cur);
      cur = null;
    }
  }
  if (cur) {
    cur.end = samples[samples.length - 1].time;
    runs.push(cur);
  }
  return runs;
}

function cloudAt(weatherData, time) {
  if (!weatherData) return null;
  const k = nearestHourIndex(weatherData.times, time);
  if (k < 0) return null;
  return weatherData.values.cloud_cover?.[k] ?? null;
}

// 夜の暗い時間（天文薄明の終わり〜始まり）と、日の入り・日の出（夜の図の左右の端に使う）
function nightEvents(obs, night, config) {
  const ph = config.sunPhases;
  const sunset = sunCross(obs, -1, night.start, night.end, -0.8333);
  const sunrise = sunCross(obs, +1, sunset ?? night.start, night.end, -0.8333);
  const dusk = sunCross(obs, -1, night.start, night.end, ph.astronomical);
  const dawn = dusk ? sunCross(obs, +1, dusk, night.end, ph.astronomical) : null;
  return { sunset, sunrise, dusk, dawn };
}

export function nightPlan(lat, lon, date, config, weatherData = null) {
  const c = config.stars;
  const obs = obsOf(lat, lon, config);
  const night = nightRange(date, config);
  const ev = nightEvents(obs, night, config);
  const gc = gcBody(config);

  // 図の範囲：日の入りの 30分前〜日の出の 30分後（白夜のような日は 12時〜12時）
  const from = ev.sunset ? new Date(ev.sunset.getTime() - 30 * MIN) : night.start;
  const to = ev.sunrise ? new Date(ev.sunrise.getTime() + 30 * MIN) : night.end;
  const step = c.stepMin * MIN;
  const samples = [];
  for (let t = Math.floor(from.getTime() / step) * step; t <= to.getTime() + step; t += step) {
    const time = new Date(t);
    const s = position(BODY.sun, time, obs, { refraction: false });
    const m = position(BODY.moon, time, obs);
    const g = position(gc, time, obs);
    samples.push({ time, sunAlt: s.altitude, moonAlt: m.altitude, moonAz: m.azimuth, gcAlt: g.altitude, gcAz: g.azimuth });
  }
  const mid = ev.dusk && ev.dawn ? new Date((ev.dusk.getTime() + ev.dawn.getTime()) / 2) : new Date((from.getTime() + to.getTime()) / 2);
  const moonFraction = illumination(BODY.moon, mid).fraction;

  // 天の川の中心が見える時間帯：暗い時間で、高さが gcMinAlt 以上
  const dark = (s) => s.sunAlt < config.sunPhases.astronomical;
  // 暗い時間の端で切れた区間は、端の時刻を天文薄明の終わり・始まりにそろえる（10分刻みのずれをなくす）
  const snap = (t, edge) => (edge && Math.abs(t - edge) <= step ? edge : t);
  const gcWindows = runsAbove(samples, (s) => (dark(s) ? s.gcAlt : null), c.gcMinAlt).map((r) => ({
    start: snap(r.start, ev.dusk),
    end: snap(r.end, ev.dawn),
    peakTime: r.peak.time,
    peakAlt: r.peak.gcAlt,
    peakAz: r.peak.gcAz,
  }));
  // 月が出ている時間帯（見かけの高さ 0° 以上）
  const moonUp = runsAbove(samples, (s) => s.moonAlt, 0).map((r) => ({ start: r.start, end: r.end }));
  // 暗くて月の無い時間（分）
  let moonlessDarkMin = 0;
  for (const s of samples) if (dark(s) && moonLight(s.moonAlt, moonFraction, config).key === 'none') moonlessDarkMin += c.stepMin;

  // 1時間ごとの星空（毎正時）
  const hours = [];
  for (let t = Math.ceil(from.getTime() / HOUR) * HOUR; t <= to.getTime(); t += HOUR) {
    const time = new Date(t);
    const s = position(BODY.sun, time, obs, { refraction: false });
    const m = position(BODY.moon, time, obs);
    const sky = skyAt({ sunAlt: s.altitude, moonAlt: m.altitude, moonFraction, cloud: cloudAt(weatherData, time) }, config);
    hours.push({ time, sky });
  }

  return {
    night,
    ...ev,
    darkMin: ev.dusk && ev.dawn ? Math.round((ev.dawn - ev.dusk) / MIN) : 0,
    moonlessDarkMin,
    from,
    to,
    samples,
    moonFraction,
    gcWindows,
    moonUp,
    hours,
  };
}

// 天の川の中心が gcMinMinutes 分以上、暗い時間に gcMinAlt 以上にある夜か（粗い間隔で速く調べる）
function gcVisibleNight(obs, gc, night, config) {
  const c = config.stars;
  const ev = nightEvents(obs, night, config);
  if (!ev.dusk || !ev.dawn) return null;
  const step = 15 * MIN;
  let run = 0;
  let first = null;
  for (let t = ev.dusk.getTime(); t <= ev.dawn.getTime(); t += step) {
    const alt = position(gc, new Date(t), obs).altitude;
    if (alt >= c.gcMinAlt) {
      if (!first) first = new Date(t);
      run += 15;
      if (run >= c.gcMinMinutes) return { start: first };
    } else {
      run = 0;
      first = null;
    }
  }
  return null;
}

// from の夜の次から、天の川の中心が見える最初の夜を探す。{ night, start } か null
export function nextGcNight(lat, lon, from, config) {
  const obs = obsOf(lat, lon, config);
  const gc = gcBody(config);
  const base = nightRange(from, config).start.getTime();
  const nightAt = (k) => nightRange(new Date(base + k * DAY + 13 * HOUR), config);
  const STEP = 4;
  let prevK = 0;
  for (let k = STEP; k <= config.stars.searchDays; k += STEP) {
    if (gcVisibleNight(obs, gc, nightAt(k), config)) {
      // 粗い間隔で見つけたら、前の点から1日ずつ確かめる
      for (let j = prevK + 1; j <= k; j++) {
        const n = nightAt(j);
        const hit = gcVisibleNight(obs, gc, n, config);
        if (hit) return { night: n, start: hit.start };
      }
    }
    prevK = k;
  }
  return null;
}

// この先の一覧用：その夜でいちばん良い時刻の段階、暗くて月の無い時間、天の川の中心が見える時間
export function nightSummary(lat, lon, date, config, weatherData = null) {
  const plan = nightPlan(lat, lon, date, config, weatherData);
  let best = null;
  for (const h of plan.hours) {
    if (!h.sky) continue;
    if (!best || h.sky.points > best.sky.points) best = h;
  }
  const gcMin = plan.gcWindows.reduce((a, w) => a + (w.end - w.start) / MIN, 0);
  return {
    night: plan.night,
    best,
    cloudKnown: plan.hours.some((h) => h.sky?.cloudKnown),
    moonFraction: plan.moonFraction,
    moonlessDarkMin: plan.moonlessDarkMin,
    darkMin: plan.darkMin,
    gcMin: Math.round(gcMin),
    gcWindows: plan.gcWindows,
  };
}
