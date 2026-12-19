// 被写体の向きと光の計算（画面には触れません。入力 → 結果を返すだけ）
//
// 被写体の「撮りたい面」が向いている方位（正面の向き F）と、太陽の方位の差で光の種類を決めます。
//
//            太陽（カメラの後ろ）＝ 順光
//                  ↓
//      カメラ ▲ ─────→ ■ 被写体（正面は F の向き。カメラは F の側に立って、F の反対向きに構える）
//                            ↑
//                     太陽（被写体の後ろ）＝ 逆光
//
//   差 0°（太陽が正面の向きにある）→ 順光、90° → サイド光、180° → 逆光。
//   太陽が高いとき（config.aspect.top.minAlt 以上）は「真上から」とします。
//
//   facesOf(subject, config)                       … 被写体の設定 → 撮る面の一覧（先頭が主に使う面）
//   upHeading(subject, lat, lon, config)           … 線のとき、上りの向き（決めていなければ東京に近づく向き）
//   lightOn(faceAz, sunAz, sunAlt, config)         … その瞬間の光の種類・左右・正面に当たる強さ
//   daySamples(lat, lon, date, config) → aspectDay(day, faces, config)
//                                                  … 1日の光の向きの移り変わり（時間帯の一覧つき）
//   yearSamples(lat, lon, year, config) → aspectYear(ys, faceAz, config)
//                                                  … 1年の早見表（毎月 yearDay 日 × 時刻）
//   太陽の位置（daySamples・yearSamples）は向きに関係しないので、パネルは地点・日付が変わったときだけ計算し直します
//
// subject（被写体の設定）の形は js/core/subject.js。
//
// 線（線路など）で列車の進行方向を決めたときは、次の3つの面で光を見ます（0.12.1〜）：
//
//            進行方向 head
//                 ↑
//     ┃ ┃   ■ 前面（顔）… 向きは head
//     ┃ ┃   ■
//     ┃ ┃   ■ 側面    … 向きは立ち位置 side
//     ┃ ┃                    ▲ カメラ（列車が来る先の、立ち位置の側）
//                         編成 … 前面と側面を斜めに入れる構図。向きは head と side の間
//                                （head から config.aspect.rail.trainAngle° だけ side に寄せた向き）

import { sunPosition } from './sun.js';
import { inverse } from './geo.js';
import { dayRange, zonedDate } from '../core/time.js';
import { norm360, isSubject, normalizeSubject, defaultSide } from '../core/subject.js';

const RAD = Math.PI / 180;
const MIN = 60000;

export { norm360, isSubject, normalizeSubject };
// −180〜180 に
export const norm180 = (a) => {
  const x = norm360(a);
  return x > 180 ? x - 360 : x;
};

// 撮る面の一覧：[{ az（その面が向いている方位＝カメラを置く側）, key }]。先頭が主に使う面
//   面                    … [face]
//   線（進行方向なし）     … [side（立ち位置の側）, opposite（反対側。比べる用）]
//   線（進行方向あり）     … [train（編成＝斜め前から）, front（前面）, side（側面）]
export function facesOf(subject, config) {
  if (!isSubject(subject)) return [];
  if (subject.mode !== 'line') return [{ az: norm360(subject.az), key: 'face' }];
  const side = Number.isFinite(subject.side) ? norm360(subject.side) : defaultSide(subject.az);
  if (!Number.isFinite(subject.head)) {
    return [
      { az: side, key: 'side' },
      { az: norm360(side + 180), key: 'opposite' },
    ];
  }
  const head = norm360(subject.head);
  const angle = config?.aspect?.rail?.trainAngle ?? 45;
  // head から side へ（side は head の ±90°）angle° 回した向き
  const turn = norm180(side - head) >= 0 ? angle : -angle;
  return [
    { az: norm360(head + turn), key: 'train' },
    { az: head, key: 'front' },
    { az: side, key: 'side' },
  ];
}

// 線のとき、上りの向き（線の向き az か az + 180° のどちらか）。
// 決めていなければ、地点から config.aspect.rail.upToward（東京）へ近づく向きを上りとみなす
export function upHeading(subject, lat, lon, config) {
  if (!isSubject(subject) || subject.mode !== 'line') return null;
  const s = normalizeSubject(subject);
  if (s.up != null) return s.up;
  const to = config.aspect.rail.upToward;
  const { azimuth, distanceM } = inverse(lat, lon, to.lat, to.lon);
  if (!(distanceM > 1)) return s.az;
  const d = Math.abs(norm180(azimuth - s.az));
  return d <= 90 ? s.az : s.az + 180;
}

// 光の種類。太陽が出ていなければ null
//   off   … 正面の向きと太陽の方位の差（0〜180°）
//   from  … カメラから見て、太陽が 'right'（右）・'left'（左）のどちらにあるか。順光・逆光のときは null
//   lit   … 正面（撮る面）に直射が当たるか（差が 90° 未満）
//   share … 正面に当たる直射の強さ（太陽が正面の真正面・地平線上にあるとき 1）
export function lightOn(faceAz, sunAz, sunAlt, config) {
  const a = config.aspect;
  if (!(sunAlt >= a.minAlt)) return null;
  const off = Math.abs(norm180(sunAz - faceAz));
  const kind = sunAlt >= a.top.minAlt ? a.top : (a.kinds.find((k) => off <= k.max) ?? a.kinds[a.kinds.length - 1]);
  // カメラは faceAz + 180 を向いている。そこから見て太陽が時計回り（右）か反時計回り（左）か
  const rel = norm180(sunAz - (faceAz + 180));
  // 左右を書くのは、順光（最初の種類）・逆光（最後の種類）・真上から 以外
  const sided = kind !== a.top && kind !== a.kinds[0] && kind !== a.kinds[a.kinds.length - 1];
  return {
    key: kind.key,
    label: kind.label,
    off,
    from: sided ? (rel > 0 ? 'right' : 'left') : null,
    lit: off < 90,
    share: Math.max(0, Math.cos(sunAlt * RAD) * Math.cos(off * RAD)),
  };
}

// 時刻 t の光の種類の key（境目を詰めるとき用）
function keyAt(lat, lon, t, faceAz, config) {
  const s = sunPosition(lat, lon, t, config);
  return lightOn(faceAz, s.azimuth, s.altitude, config)?.key ?? null;
}

// t1（種類 k1）〜 t2 の間で、種類が変わる時刻を 20秒ほどの細かさまで詰める
function refine(lat, lon, t1, t2, k1, faceAz, config) {
  let a = t1.getTime();
  let b = t2.getTime();
  while (b - a > 20000) {
    const m = (a + b) / 2;
    if (keyAt(lat, lon, new Date(m), faceAz, config) === k1) a = m;
    else b = m;
  }
  return new Date(Math.round((a + b) / 2));
}

// 1日の太陽の位置（stepMin ごと）。向きに関係しないので、向きを変えても計算し直さなくてよい
//   → { lat, lon, start, end, samples: [{ time, azimuth, altitude }] }
export function daySamples(lat, lon, date, config) {
  const { start, end } = dayRange(date, config.timeZone);
  const step = config.aspect.stepMin * MIN;
  const samples = [];
  for (let t = start.getTime(); t <= end.getTime(); t += step) {
    const time = new Date(Math.min(t, end.getTime()));
    const s = sunPosition(lat, lon, time, config);
    samples.push({ time, azimuth: s.azimuth, altitude: s.altitude });
  }
  return { lat, lon, start, end, samples };
}

// 1日の光の向き。day は daySamples の結果
//   → faces: [{ az, key, items: [{ time, light }], runs: [{ key, label, start, end, from, altMin, altMax }] }]
//   runs の境目の時刻は、20秒ほどの細かさまで詰めてあります
export function aspectDay(day, faces, config) {
  const { lat, lon, end, samples } = day;
  return faces.map((face) => {
    const items = samples.map((s) => ({ time: s.time, light: lightOn(face.az, s.azimuth, s.altitude, config) }));
    const runs = [];
    let cur = null;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const k = it.light?.key ?? null;
      if (cur && cur.key === k) {
        cur.altMin = Math.min(cur.altMin, samples[i].altitude);
        cur.altMax = Math.max(cur.altMax, samples[i].altitude);
        cur.fromSet.add(it.light.from);
        continue;
      }
      // 種類が変わった：境目を詰める
      const edge = i > 0 ? refine(lat, lon, items[i - 1].time, it.time, items[i - 1].light?.key ?? null, face.az, config) : it.time;
      if (cur) {
        cur.end = edge;
        runs.push(cur);
        cur = null;
      }
      if (k) cur = { key: k, label: it.light.label, start: edge, end: null, altMin: samples[i].altitude, altMax: samples[i].altitude, fromSet: new Set([it.light.from]) };
    }
    if (cur) {
      cur.end = end;
      runs.push(cur);
    }
    for (const r of runs) {
      // 左右：その時間帯の中で変わらなければ書く
      const f = [...r.fromSet];
      r.from = f.length === 1 ? f[0] : null;
      delete r.fromSet;
    }
    return { ...face, items, runs };
  });
}

// ある時間帯（from〜to）にいちばん長く続く光の種類（太陽が出ている部分だけで数える）。ゴールデンアワーの説明に使う
export function dominantIn(face, from, to) {
  const count = new Map();
  for (const it of face.items) {
    if (it.time < from || it.time > to || !it.light) continue;
    const k = `${it.light.key}|${it.light.from ?? ''}`;
    count.set(k, { n: (count.get(k)?.n ?? 0) + 1, light: it.light });
  }
  let best = null;
  for (const v of count.values()) if (!best || v.n > best.n) best = v;
  return best?.light ?? null;
}

// 1年の太陽の位置：毎月 yearDay 日の 0時〜24時を yearStepMin ごと（区切りの真ん中の時刻で見る）
//   → { year, months: [{ month, cells: [{ minute, time, azimuth, altitude }] }] }
export function yearSamples(lat, lon, year, config) {
  const a = config.aspect;
  const tz = config.timeZone;
  const step = a.yearStepMin;
  const months = [];
  for (let month = 1; month <= 12; month++) {
    const cells = [];
    for (let m = 0; m < 24 * 60; m += step) {
      const s = sunPosition(lat, lon, zonedDate(year, month, a.yearDay, 0, m + step / 2, tz), config);
      cells.push({ minute: m, time: zonedDate(year, month, a.yearDay, 0, m, tz), azimuth: s.azimuth, altitude: s.altitude });
    }
    months.push({ month, cells });
  }
  return { year, months };
}

// 1年の早見表。ys は yearSamples の結果
//   → { months: [{ month, cells: [{ minute, time, key, from }] }], hourMin, hourMax }（hourMin〜hourMax は太陽が出ている時刻の範囲）
export function aspectYear(ys, faceAz, config) {
  const step = config.aspect.yearStepMin;
  let minM = Infinity;
  let maxM = -Infinity;
  const months = ys.months.map((mo) => ({
    month: mo.month,
    cells: mo.cells.map((c) => {
      const l = lightOn(faceAz, c.azimuth, c.altitude, config);
      if (l) {
        minM = Math.min(minM, c.minute);
        maxM = Math.max(maxM, c.minute + step);
      }
      return { minute: c.minute, time: c.time, key: l?.key ?? null, from: l?.from ?? null };
    }),
  }));
  return {
    months,
    hourMin: Number.isFinite(minM) ? Math.floor(minM / 60) : 6,
    hourMax: Number.isFinite(maxM) ? Math.ceil(maxM / 60) : 18,
  };
}
