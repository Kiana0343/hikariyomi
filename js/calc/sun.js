// 太陽の計算（画面には触れません。入力 → 結果を返すだけ）
//
//   sunDay(lat, lon, date, config)     … date を含む1日（config.timeZone の暦）の出来事
//   sunPosition(lat, lon, date, config) … その瞬間の方位角・高度
//   sunAltitudeCurve(lat, lon, date, config) … 1日の高度の変化（グラフ用）
//   lightPhaseAt(altitude, config)      … 太陽の高さから光の区分（昼・ゴールデン・ブルー・薄明・夜）
//
// 定義（国立天文台 暦計算室にそろえています）
//   日の出・日の入り：太陽の上の縁が、標高0mの平らな地平線に接する瞬間（大気差 35分8秒）
//   南中：太陽が真南（子午線）を通る瞬間
//   薄明・ブルーアワー・ゴールデンアワー：太陽の中心の高さで区切る（大気差なし。区切りの角度は config.sunPhases）

import { BODY, observer, position, searchAltitude, searchHourAngle } from './astro-engine.js';
import { dayRange } from '../core/time.js';

const RAD = Math.PI / 180;

function obsOf(lat, lon, config) {
  return observer(lat, lon, config.astro.observerHeightM ?? 0);
}

// 範囲内の時刻だけ返す（それ以外は null）
function within(time, start, end) {
  return time && time >= start && time < end ? time : null;
}

// 太陽の中心が altitude を通る時刻（その日のうちの、昇り・沈みそれぞれ最初の1回）
function crossings(obs, start, end, altitude) {
  return {
    up: within(searchAltitude(BODY.sun, obs, +1, start, 1, altitude), start, end),
    down: within(searchAltitude(BODY.sun, obs, -1, start, 1, altitude), start, end),
  };
}

// altitude は大気差込みの「見かけの高さ」、altitudeGeometric は大気差を含まない高さ（光の区分に使う）
export function sunPosition(lat, lon, date, config) {
  const obs = obsOf(lat, lon, config);
  const p = position(BODY.sun, date, obs);
  const g = position(BODY.sun, date, obs, { refraction: false });
  return { azimuth: p.azimuth, altitude: p.altitude, altitudeGeometric: g.altitude };
}

// 太陽の高さ（大気差なし）から、いまの光の区分を返す
export function lightPhaseAt(altitudeGeometric, config) {
  const ph = config.sunPhases;
  const a = altitudeGeometric;
  if (a >= ph.goldenUpper) return { key: 'day', label: '昼' };
  if (a >= ph.blueUpper) return { key: 'golden', label: 'ゴールデンアワー' };
  if (a >= ph.blueLower) return { key: 'blue', label: 'ブルーアワー' };
  if (a >= ph.nautical) return { key: 'nautical', label: '航海薄明' };
  if (a >= ph.astronomical) return { key: 'astronomical', label: '天文薄明' };
  return { key: 'night', label: '夜' };
}

export function sunDay(lat, lon, date, config) {
  const obs = obsOf(lat, lon, config);
  const { start, end } = dayRange(date, config.timeZone);
  const ph = config.sunPhases;

  // 日の出入りの高さ：大気差と太陽の見かけの半径の分だけ、地平線より下
  const noon = new Date((start.getTime() + end.getTime()) / 2);
  const distKm = position(BODY.sun, noon, obs).distanceKm;
  const semiDiameter = Math.atan(config.astro.sunRadiusKm / distKm) / RAD;
  const riseSetAlt = -(config.astro.refractionDeg + semiDiameter);

  const rs = crossings(obs, start, end, riseSetAlt);
  const at = (t) => (t ? { time: t, ...sunPosition(lat, lon, t, config) } : null);

  // 南中：その日のうちにある場合
  const tr = searchHourAngle(BODY.sun, obs, 0, start, +1);
  const transit = within(tr.time, start, end) ? { time: tr.time, altitude: tr.altitude, azimuth: tr.azimuth } : null;

  const civil = crossings(obs, start, end, ph.civil);
  const nautical = crossings(obs, start, end, ph.nautical);
  const astronomical = crossings(obs, start, end, ph.astronomical);
  const golden = crossings(obs, start, end, ph.goldenUpper);
  const blueUp = crossings(obs, start, end, ph.blueUpper);
  const blueLow = crossings(obs, start, end, ph.blueLower);

  // 1日中沈まない（白夜）・昇らない（極夜）の判定。日本では起きませんが念のため
  let polar = null;
  if (!rs.up && !rs.down) {
    polar = sunPosition(lat, lon, noon, config).altitude > 0 ? 'day' : 'night';
  }

  const rise = at(rs.up);
  const set = at(rs.down);
  const dayLengthMin = rise && set && set.time > rise.time ? (set.time - rise.time) / 60000 : null;

  return {
    start,
    end,
    rise,
    set,
    transit,
    dayLengthMin,
    polar,
    twilight: {
      // dawn = 朝、その薄明が始まる時刻 / dusk = 夕、その薄明が終わる時刻
      civil: { dawn: civil.up, dusk: civil.down },
      nautical: { dawn: nautical.up, dusk: nautical.down },
      astronomical: { dawn: astronomical.up, dusk: astronomical.down },
    },
    // 朝は「低い方の区切り → 高い方の区切り」、夕は「高い方 → 低い方」
    blue: {
      morning: { start: blueLow.up, end: blueUp.up },
      evening: { start: blueUp.down, end: blueLow.down },
    },
    golden: {
      morning: { start: blueUp.up, end: golden.up },
      evening: { start: golden.down, end: blueUp.down },
    },
    riseSetAltitude: riseSetAlt,
  };
}

// 1日の高度の変化（stepMin 分ごと）。グラフや、将来の地図の軌道表示に使う
export function sunAltitudeCurve(lat, lon, date, config, stepMin = 10) {
  const obs = obsOf(lat, lon, config);
  const { start, end } = dayRange(date, config.timeZone);
  const points = [];
  for (let t = start.getTime(); t <= end.getTime(); t += stepMin * 60000) {
    const time = new Date(t);
    const p = position(BODY.sun, time, obs);
    points.push({ time, altitude: p.altitude, azimuth: p.azimuth });
  }
  return points;
}
