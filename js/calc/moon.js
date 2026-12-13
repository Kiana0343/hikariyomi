// 月の計算（画面には触れません。入力 → 結果を返すだけ）
//
//   moonDay(lat, lon, date, config)       … date を含む1日の月の出・南中・月の入り
//   moonState(lat, lon, date, config)     … その瞬間の方位角・高度・月齢・輝面比・満ち欠けの名前・空での傾き
//   moonAge(date)                         … 月齢（直前の新月からの日数）
//   nextQuarters(date, count)             … これから来る新月・上弦・満月・下弦
//   moonAltitudeCurve(lat, lon, date, config) … 1日の高度の変化（グラフ用）
//
// 定義（国立天文台 暦計算室にそろえています）
//   月の出・月の入り：月の「中心」が、標高0mの平らな地平線に一致する瞬間（大気差 35分8秒）
//     ※太陽は「上の縁」、月は「中心」で決めるのが日本の暦の決まりです
//   月齢：直前の新月（朔）の瞬間からの経過日数。国立天文台の表は「その日の正午」の値

import {
  BODY,
  observer,
  position,
  searchAltitude,
  searchHourAngle,
  moonPhaseAngle,
  searchMoonPhase,
  illumination,
  siderealTime,
} from './astro-engine.js';
import { dayRange } from '../core/time.js';

const RAD = Math.PI / 180;

function obsOf(lat, lon, config) {
  return observer(lat, lon, config.astro.observerHeightM ?? 0);
}

function within(time, start, end) {
  return time && time >= start && time < end ? time : null;
}

export function moonDay(lat, lon, date, config) {
  const obs = obsOf(lat, lon, config);
  const { start, end } = dayRange(date, config.timeZone);
  const alt = -config.astro.refractionDeg;

  const at = (t) => {
    if (!t) return null;
    const p = position(BODY.moon, t, obs);
    return { time: t, azimuth: p.azimuth, altitude: p.altitude };
  };
  const rise = at(within(searchAltitude(BODY.moon, obs, +1, start, 1, alt), start, end));
  const set = at(within(searchAltitude(BODY.moon, obs, -1, start, 1, alt), start, end));

  // 月の南中は毎日約50分ずつ遅れるので、その日に南中がない日があります
  const tr = searchHourAngle(BODY.moon, obs, 0, start, +1);
  const transit = within(tr.time, start, end) ? { time: tr.time, altitude: tr.altitude, azimuth: tr.azimuth } : null;

  return { start, end, rise, set, transit };
}

// 月齢（日）：直前の新月からの経過時間
export function moonAge(date) {
  const newMoon = searchMoonPhase(0, date, -35);
  return newMoon ? (date - newMoon) / 86400000 : null;
}

// 満ち欠けの名前（月相角による8区分。境目は目安です）
const PHASE_NAMES = [
  { name: '新月', note: '' },
  { name: '三日月', note: '満ちていく' },
  { name: '上弦の月', note: '満ちていく半月' },
  { name: '十三夜月', note: '満ちていく' },
  { name: '満月', note: '' },
  { name: '寝待月', note: '欠けていく' },
  { name: '下弦の月', note: '欠けていく半月' },
  { name: '有明月', note: '欠けていく' },
];

export function phaseName(phaseAngle) {
  const i = Math.floor((((phaseAngle + 22.5) % 360) + 360) % 360 / 45);
  return PHASE_NAMES[i];
}

// 明るい側の縁の向き（位置角）：天の北から東回りの角度（Meeus『天文アルゴリズム』48.5式）
function brightLimbPositionAngle(sun, moon) {
  const a0 = sun.ra * 15 * RAD;
  const d0 = sun.dec * RAD;
  const a = moon.ra * 15 * RAD;
  const d = moon.dec * RAD;
  const y = Math.cos(d0) * Math.sin(a0 - a);
  const x = Math.sin(d0) * Math.cos(d) - Math.cos(d0) * Math.sin(d) * Math.cos(a0 - a);
  return ((Math.atan2(y, x) / RAD) % 360 + 360) % 360;
}

// 視差角：天の北と天頂の方向のずれ（Meeus 14.1式）
function parallacticAngle(lat, lon, date, moon) {
  const lst = (siderealTime(date) + lon / 15) * 15; // 地方恒星時（度）
  const H = (lst - moon.ra * 15) * RAD; // 時角
  const phi = lat * RAD;
  const d = moon.dec * RAD;
  return Math.atan2(Math.sin(H), Math.tan(phi) * Math.cos(d) - Math.sin(d) * Math.cos(H)) / RAD;
}

export function moonState(lat, lon, date, config) {
  const obs = obsOf(lat, lon, config);
  const moon = position(BODY.moon, date, obs);
  const sun = position(BODY.sun, date, obs);
  const phaseAngle = moonPhaseAngle(date);
  const { fraction } = illumination(BODY.moon, date);
  const chi = brightLimbPositionAngle(sun, moon);
  const q = parallacticAngle(lat, lon, date, moon);
  return {
    azimuth: moon.azimuth,
    altitude: moon.altitude,
    distanceKm: moon.distanceKm,
    phaseAngle, // 0=新月 90=上弦 180=満月 270=下弦
    fraction, // 輝面比 0〜1
    waxing: phaseAngle < 180,
    age: moonAge(date),
    phase: phaseName(phaseAngle),
    // 空で見たとき、明るい縁が「真上（天頂の方向）」から反時計回りに何度の向きにあるか
    brightLimbFromZenith: ((chi - q) % 360 + 360) % 360,
  };
}

const QUARTERS = [
  { key: 'new', name: '新月', angle: 0 },
  { key: 'first', name: '上弦', angle: 90 },
  { key: 'full', name: '満月', angle: 180 },
  { key: 'last', name: '下弦', angle: 270 },
];

// date の後に来る主な満ち欠け（新月・上弦・満月・下弦）を count 個
export function nextQuarters(date, count = 4) {
  const out = [];
  let from = date;
  let idx = (Math.floor(moonPhaseAngle(date) / 90) + 1) % 4;
  while (out.length < count) {
    const q = QUARTERS[idx];
    const time = searchMoonPhase(q.angle, from, 12);
    if (!time) break;
    out.push({ key: q.key, name: q.name, time });
    from = new Date(time.getTime() + 60000);
    idx = (idx + 1) % 4;
  }
  return out;
}

export function moonAltitudeCurve(lat, lon, date, config, stepMin = 10) {
  const obs = obsOf(lat, lon, config);
  const { start, end } = dayRange(date, config.timeZone);
  const points = [];
  for (let t = start.getTime(); t <= end.getTime(); t += stepMin * 60000) {
    const time = new Date(t);
    const p = position(BODY.moon, time, obs);
    points.push({ time, altitude: p.altitude, azimuth: p.azimuth });
  }
  return points;
}
