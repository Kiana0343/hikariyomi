// 1日の光の区分（画面には触れません。入力 → 結果を返すだけ）
//
//   lightPhases(lat, lon, date, config)
//     … date を含む1日（config.timeZone の暦で 0時〜24時）を、太陽の高さで
//       「夜 → 天文薄明 → 航海薄明 → ブルーアワー → ゴールデンアワー → 昼 → … → 夜」に区切る
//     結果：{ start, end, segments: [{ key, label, start, end }] }
//       segments は start〜end をすき間なく覆い、時刻の順に並びます。
//       同じ区分が続くところは1つにまとめます。
//   phaseIndexAt(segments, time) … time を含む区間の番号（なければ -1）
//
// 区切りの角度は config.sunPhases（太陽の中心の高さ、大気差なし）。
// 区分の決め方は js/calc/sun.js の lightPhaseAt と同じなので、太陽と光パネルの「いまの光」と必ずそろいます。
//
// 求め方：
//   1. 区切りの角度それぞれについて、太陽がその高さを通る時刻を、その日のうちで全部探す（昇り・沈みの両方）
//   2. 見つかった時刻で1日を細かく分ける
//   3. 分けた区間ごとに、まん中の時刻の太陽の高さから区分を決める
//   4. となり合う同じ区分をまとめる
// この方法なら、ある区分が1日に無い日（夏の北海道で天文薄明が一晩中続く、など）も、そのまま正しく扱えます。

import { BODY, observer, searchAltitude } from './astro-engine.js';
import { sunPosition, lightPhaseAt } from './sun.js';
import { dayRange } from '../core/time.js';

const MIN = 60000;

// 区分の名前（短い呼び方）。表示の順番＝暗い順
export const PHASE_KEYS = ['night', 'astronomical', 'nautical', 'blue', 'golden', 'day'];

// 太陽がある高さを通る時刻を、start〜end の間で全部探す
function allCrossings(obs, start, end, altitude) {
  const found = [];
  for (const dir of [+1, -1]) {
    let from = start;
    // 1日に同じ向きで2回以上通ることは、日本ではありません。念のため3回まで探す
    for (let i = 0; i < 3; i++) {
      const days = (end - from) / 86400000;
      if (days <= 0) break;
      const t = searchAltitude(BODY.sun, obs, dir, from, days, altitude);
      if (!t || t >= end) break;
      if (t > start) found.push(t);
      from = new Date(t.getTime() + MIN);
    }
  }
  return found;
}

export function lightPhases(lat, lon, date, config) {
  const { start, end } = dayRange(date, config.timeZone);
  const ph = config.sunPhases;
  const obs = observer(lat, lon, config.astro.observerHeightM ?? 0);

  // lightPhaseAt が使う区切りの角度（重なりは1つに）
  const levels = [...new Set([ph.astronomical, ph.nautical, ph.blueLower, ph.blueUpper, ph.goldenUpper])];
  const cuts = levels.flatMap((alt) => allCrossings(obs, start, end, alt));
  const times = [start, ...cuts.sort((a, b) => a - b), end];

  const segments = [];
  for (let i = 0; i < times.length - 1; i++) {
    const a = times[i];
    const b = times[i + 1];
    if (b - a < 1000) continue; // 1秒未満の区間（同じ時刻の重なり）は飛ばす
    const mid = new Date((a.getTime() + b.getTime()) / 2);
    const phase = lightPhaseAt(sunPosition(lat, lon, mid, config).altitudeGeometric, config);
    const last = segments[segments.length - 1];
    if (last && last.key === phase.key) {
      last.end = b;
    } else {
      segments.push({ key: phase.key, label: phase.label, start: a, end: b });
    }
  }
  // 端の区間は必ず 0時・24時ちょうどにそろえる
  if (segments.length) {
    segments[0].start = start;
    segments[segments.length - 1].end = end;
  }
  return { start, end, segments };
}

export function phaseIndexAt(segments, time) {
  return segments.findIndex((s) => time >= s.start && time < s.end);
}
