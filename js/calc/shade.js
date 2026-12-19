// 地点の「日陰」のまとめ：山の影（js/calc/horizon.js）と建物の影（js/calc/buildings.js）を1つにします（0.16.1〜）。
// 光の色帯・被写体の向きと光パネルが、日は出ているのに地点が影になる時間帯を描くときに使います。
// 画面には触れません。
//
//   buildingKey({ lat, lon })            … 建物の影を覚えておく地点の目印（ピンの座標そのもの。建物の形はピンを原点にしているため）
//   buildingDay(model, date, config)     … その日、地点が建物の影になる時間帯（js/calc/buildings.js の shadeDay の結果。建物・日ごとに覚えておく）
//       → { start, end, spans: [{ start, end }], sunUp: [{ start, end }] }
//   buildingShadeFor(state, config)      … 建物と影パネルが計算済みなら、表示中の日の buildingDay。無ければ null
//       建物と影パネルが store の buildings に { key, model, covered } を入れる。建物の読み込みは、そのパネルを開いたときだけ
//   subtract(spans, cut)                 … 時間帯の一覧から、別の一覧と重なる部分を取り除く（山と建物の影パネルの「日が当たる」に使う）
//   siteShadeFor(state, config)          … 山の影と建物の影を合わせたもの。どちらも計算していなければ null
//       → {
//           hidden:  [{ start, end, by: 'ridge'|'building'|'both', label, note }]  地点が影の時間帯（重なりは「山と建物の影」）
//           merged:  [{ start, end }]  hidden を種類に関係なくつないだもの（帯の斜線・「いまは影か」に使う）
//           visible: [{ start, end }]  実際に日が当たる時間帯（山の上に日が見えていて、建物の影でもない）
//           ridge:   山の稜線パネルの太陽（horizon.js の bodyDay の結果）か null
//           building: buildingDay の結果か null
//           sources: '山' | '建物' | '山と建物'  何を入れて計算したか
//         }
//
// 建物の影は、太陽の高さが config.buildings.minSunAltDeg（0.5°）より上のときだけ計算します。
// それより低い日の出・日の入りのすぐ近くは、建物の影に入れていません（影がとても長くなり、正しく決められないため）。

import { shadeFor as ridgeShadeFor } from './horizon.js';
import { shadeDay } from './buildings.js';
import { sunPosition, sunDay } from './sun.js';
import { dayRange } from '../core/time.js';

export const SHADE_KIND = {
  ridge: { label: '山の影', note: 'まわりの山に隠れる' },
  building: { label: '建物の影', note: 'まわりの建物に隠れる' },
  both: { label: '山と建物の影', note: '山と建物に隠れる' },
};

export function buildingKey(loc) {
  return loc ? `${loc.lat},${loc.lon}` : null;
}

// 建物ごと・日ごとに覚えておく（いくつものパネルが同じものを使うため）
const memo = new WeakMap();
export function buildingDay(model, date, config) {
  const { start, end } = dayRange(date, config.timeZone);
  let byDay = memo.get(model);
  if (!byDay) memo.set(model, (byDay = new Map()));
  const k = start.getTime();
  if (!byDay.has(k)) {
    if (byDay.size > 8) byDay.clear();
    const { lat, lon } = model.site;
    const day = shadeDay(model, (t) => sunPosition(lat, lon, t, config), start, end, config);
    byDay.set(k, { ...day, start, end });
  }
  return byDay.get(k);
}

export function buildingShadeFor(state, config) {
  const b = state.buildings;
  if (!b?.model || !state.location || b.key !== buildingKey(state.location)) return null;
  return buildingDay(b.model, state.datetime, config);
}

// 地点の建物データの様子：'ready'（計算済み）/ 'none'（対応地域の外・海）/ null（まだ調べていない）
export function buildingStatus(state) {
  const b = state.buildings;
  if (!b || !state.location || b.key !== buildingKey(state.location)) return null;
  return b.model ? 'ready' : b.covered === false ? 'none' : null;
}

const inAny = (spans, t) => spans.some((s) => t >= s.start && t < s.end);

// 時間帯の一覧から、別の一覧と重なる部分を取り除く
export function subtract(spans, cut) {
  let out = spans.map((s) => ({ ...s }));
  for (const c of cut) {
    const next = [];
    for (const s of out) {
      if (c.end <= s.start || c.start >= s.end) {
        next.push(s);
        continue;
      }
      if (c.start > s.start) next.push({ ...s, end: c.start, endEdge: false });
      if (c.end < s.end) next.push({ ...s, start: c.end, startEdge: false });
    }
    out = next;
  }
  return out.filter((s) => s.end - s.start >= 1000);
}

// 平らな地平線での、日が出ている時間帯（山の稜線を計算していないとき）
function flatSunUp(lat, lon, date, config) {
  const d = sunDay(lat, lon, date, config);
  if (d.polar === 'day') return [{ start: d.start, end: d.end, startEdge: true, endEdge: true }];
  if (d.polar === 'night') return [];
  const out = [];
  const rise = d.rise?.time ?? null;
  const set = d.set?.time ?? null;
  if (rise && set && set < rise) {
    // 日付の途中で沈み、その後また昇る（日本では起きません）
    out.push({ start: d.start, end: set, startEdge: true });
    out.push({ start: rise, end: d.end, endEdge: true });
  } else {
    out.push({ start: rise ?? d.start, end: set ?? d.end, startEdge: !rise, endEdge: !set });
  }
  return out;
}

export function siteShadeFor(state, config) {
  const ridge = ridgeShadeFor(state, config);
  const building = buildingShadeFor(state, config);
  if (!ridge && !building) return null;
  const R = ridge?.hidden ?? [];
  const B = building?.spans ?? [];

  // 境目の時刻で区切り、区間ごとに山・建物のどちらの影かを決めて、同じ種類の続きをつなぐ
  const cuts = [...new Set([...R, ...B].flatMap((s) => [s.start.getTime(), s.end.getTime()]))].sort((a, b) => a - b);
  const hidden = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i];
    const b = cuts[i + 1];
    const mid = new Date((a + b) / 2);
    const r = inAny(R, mid);
    const bl = inAny(B, mid);
    if (!r && !bl) continue;
    const by = r && bl ? 'both' : r ? 'ridge' : 'building';
    const last = hidden[hidden.length - 1];
    if (last && last.by === by && last.end.getTime() === a) last.end = new Date(b);
    else hidden.push({ start: new Date(a), end: new Date(b), by, ...SHADE_KIND[by] });
  }
  const merged = [];
  for (const h of hidden) {
    const last = merged[merged.length - 1];
    if (last && last.end.getTime() === h.start.getTime()) last.end = h.end;
    else merged.push({ start: h.start, end: h.end });
  }

  const { lat, lon } = state.location;
  const base = ridge ? ridge.visible : flatSunUp(lat, lon, state.datetime, config);
  const visible = subtract(base, B);
  return {
    hidden,
    merged,
    visible,
    ridge,
    building,
    sources: ridge && building ? '山と建物' : ridge ? '山' : '建物',
  };
}
