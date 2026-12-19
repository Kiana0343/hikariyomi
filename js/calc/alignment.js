// ダイヤモンド富士・パール富士のような「太陽・月が被写体に重なる日時」の検索（画面には触れません。入力 → 結果を返すだけ）
//
//   alignmentSearch(sight, { from, days, bodies }, config)
//     sight  … { lat, lon, eyeZ（撮影地の目の高さ m）, azimuth（被写体の方位 °）, angle（被写体の頂上を見上げる見かけの角度 °） }
//              （js/calc/sightline.js の sightSection の結果から作る）
//     from   … 探し始める時刻（Date）。days … 何日分探すか。bodies … ['sun', 'moon']
//     → { from, to, events: [Event…]（時刻の順） }
//       Event = {
//         body: 'sun'|'moon', time, kind: 'rise'（昇っていく途中）|'set'（沈んでいく途中）,
//         azimuth, altitude（天体の中心の見かけの高さ °）, offset（altitude − 被写体の角度 °。＋なら頂上より上を通る）,
//         radius（天体の見かけの半径 °）, grade: 'just'（頂上にぴったり）|'touch'（円盤が頂上にかかる）|'near'（少しずれる）,
//         series（前の日か次の日にも同じように通るなら true。太陽はたいてい何日か続く。月は1日だけのことが多い）,
//         best（続く日の並びの中で、前後の日よりずれが小さい日なら true。1日だけのときは false）,
//         sunAltitude（その時刻の太陽の見かけの高さ °。月のとき空の明るさの目安）, moonAge, moonFraction（月のとき）
//       }
//
// 探し方
//   1. config.alignment.stepMin（60分）ごとに天体の方位を調べ、被写体の方位をまたぐ区間を見つける
//      （その区間で天体の高さが被写体の角度から大きく離れていれば、調べない）
//   2. またいだ区間を半分ずつに分けて、方位がちょうど被写体の方位になる瞬間を1秒より細かく詰める
//   3. その瞬間の天体の中心の見かけの高さ（大気差込み。山の稜線と同じ式）と、被写体の角度の差（offset）を出す。
//      差が config.alignment.maxOffsetDeg 以内なら一覧に入れる
//   方位は北を0°として東回り。天体の位置は観測地から見た位置（月では特に、地球の中心から見た位置と差が大きい）。

import { BODY, illumination, observer, position } from './astro-engine.js';
import { refraction, semiDiameter } from './horizon.js';
import { moonAge } from './moon.js';

// 方位の差（−180〜180°）
const wrap = (a) => ((((a % 360) + 540) % 360) - 180);

export function alignmentSearch(sight, { from, days, bodies = ['sun', 'moon'] } = {}, config) {
  const cfg = config.alignment;
  const obs = observer(sight.lat, sight.lon, sight.eyeZ ?? 0);
  const start = from.getTime();
  const end = start + days * 86400000;
  const step = cfg.stepMin * 60000;
  const A = sight.azimuth;
  const events = [];

  for (const body of bodies) {
    const name = BODY[body];
    const at = (ms) => position(name, new Date(ms), obs, { refraction: false });
    let t0 = start;
    let p0 = at(t0);
    while (t0 < end) {
      const t1 = t0 + step;
      const p1 = at(t1);
      const d0 = wrap(p0.azimuth - A);
      const d1 = wrap(p1.azimuth - A);
      // 方位をまたいだか（反対側で 180° をまたいだだけのものは除く）。高さが被写体の角度からかけ離れていれば調べない
      const crossed = (d0 <= 0 && d1 > 0) || (d0 >= 0 && d1 < 0);
      const near = Math.min(p0.altitude, p1.altitude) < sight.angle + cfg.altitudeWindowDeg && Math.max(p0.altitude, p1.altitude) > sight.angle - cfg.altitudeWindowDeg;
      if (crossed && Math.abs(d0) < 90 && Math.abs(d1) < 90 && near) {
        const ev = refine(body, at, t0, d0, t1, A, sight, obs, config);
        if (ev) events.push(ev);
      }
      t0 = t1;
      p0 = p1;
    }
  }

  events.sort((a, b) => a.time - b.time);
  markBest(events);
  return { from: new Date(start), to: new Date(end), events };
}

// 方位がちょうど A になる瞬間を詰めて、その時の高さを調べる
function refine(body, at, ta, da, tb, A, sight, obs, config) {
  const cfg = config.alignment;
  let lo = ta;
  let hi = tb;
  let dLo = da;
  while (hi - lo > 200) {
    const mid = (lo + hi) / 2;
    const dm = wrap(at(mid).azimuth - A);
    if ((dLo <= 0 && dm <= 0) || (dLo > 0 && dm > 0)) {
      lo = mid;
      dLo = dm;
    } else hi = mid;
  }
  const tc = (lo + hi) / 2;
  const p = at(tc);
  const altitude = p.altitude + refraction(p.altitude, config);
  const offset = altitude - sight.angle;
  if (Math.abs(offset) > cfg.maxOffsetDeg) return null;
  const radius = semiDiameter(body, p.distanceKm, config);
  const rising = at(tc + 60000).altitude > at(tc - 60000).altitude;
  const grade = Math.abs(offset) <= radius * cfg.justRatio ? 'just' : Math.abs(offset) <= radius ? 'touch' : 'near';
  const time = new Date(Math.round(tc / 1000) * 1000);
  const sun = body === 'sun' ? p : position(BODY.sun, time, obs, { refraction: false });
  const ev = {
    body,
    time,
    kind: rising ? 'rise' : 'set',
    azimuth: p.azimuth,
    altitude,
    offset,
    radius,
    grade,
    series: false,
    best: false,
    sunAltitude: sun.altitude + refraction(sun.altitude, config),
  };
  if (body === 'moon') {
    ev.moonAge = moonAge(time);
    ev.moonFraction = illumination(BODY.moon, time).fraction;
  }
  return ev;
}

// 同じ天体・同じ昇る／沈むで、日にちが続く（1.5日以内）並びの中で、ずれがいちばん小さくなる日（前後の日よりずれが小さい日）に印を付ける。
// 冬至のころのように、太陽が何十日も被写体の近くを通るときは、ずれが小さくなる日が2回あるので、それぞれに付く
function markBest(events) {
  const same = (a, b) => a.body === b.body && a.kind === b.kind && Math.abs(a.time - b.time) <= 1.5 * 86400000;
  events.forEach((ev, i) => {
    let prev = null;
    let next = null;
    for (let j = i - 1; j >= 0 && ev.time - events[j].time <= 1.5 * 86400000; j--) if (same(ev, events[j])) { prev = events[j]; break; }
    for (let j = i + 1; j < events.length && events[j].time - ev.time <= 1.5 * 86400000; j++) if (same(ev, events[j])) { next = events[j]; break; }
    const a = Math.abs(ev.offset);
    ev.series = Boolean(prev || next);
    ev.best = ev.series && (!prev || a <= Math.abs(prev.offset)) && (!next || a < Math.abs(next.offset));
  });
}
