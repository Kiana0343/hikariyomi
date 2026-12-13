// 雲の図（自作 SVG）。値は js/api/weather.js の形（0〜100 の %）を受け取ります。色は css/figures.css。
//
//   cloudLayersSvg({ high, mid, low, layers, title })
//     … 空を横から見た図。高層・中層・低層の雲の量を、それぞれの高さに描く雲の数で見せる（表示中の時刻の1枚）
//       layers … config.weather.cloudLayers（名前とおおよその高さ）
//
//   cloudDaySvg({ from, to, times, values, now, timeZone, lightSegments, title })
//     … 1日（from〜to）の雲を「横＝時刻、縦＝層」で並べた図。濃いほど雲が多い。
//       下の段は降水確率（薄い棒）と降水量（濃い棒）。上の細い帯は光の色帯（lightSegments があれば）。
//       押した位置の時刻を出せるよう、SVG に data-from / data-to / data-x0 / data-w を入れる

import { zonedParts } from '../core/time.js';
import { PHASE_STYLE } from './light-band.js';

const f = (n) => n.toFixed(1);
let uid = 0;

// ===== 空を横から見た図 =====
const W = 340;
const PLOT_X0 = 58;
const PLOT_X1 = 296;
const SLOTS = 10; // 1つの層に置ける雲の数（10% で1つ）
// 雲を置く順番（少ないときも左右に散らばるように）
const ORDER = [4, 7, 1, 9, 2, 6, 0, 8, 3, 5];

const ZONES = {
  high: { y0: 6, y1: 40 },
  mid: { y0: 42, y1: 76 },
  low: { y0: 78, y1: 110 },
};
const GROUND_Y = 112;
const H = 136;

function slotsFor(pct) {
  const n = Math.max(0, Math.min(SLOTS, Math.round((pct ?? 0) / 10)));
  return ORDER.slice(0, n).sort((a, b) => a - b);
}

// 高層：すじ状の雲（巻雲）
function cirrus(cx, cy) {
  return `<path class="cf-high" d="M${f(cx - 11)} ${f(cy + 3)}q7 -7 16 -4t8 -3M${f(cx - 7)} ${f(cy + 8)}q6 -5 13 -3"/>`;
}
// 中層：小さな丸いかたまり（高積雲）
function altocumulus(cx, cy) {
  return `<g class="cf-mid"><ellipse cx="${f(cx - 6)}" cy="${f(cy + 3)}" rx="6" ry="4.2"/><ellipse cx="${f(cx + 2)}" cy="${f(cy)}" rx="7" ry="5.4"/><ellipse cx="${f(cx + 8)}" cy="${f(cy + 4)}" rx="5" ry="3.6"/></g>`;
}
// 低層：大きく重い雲（層積雲）
function stratocumulus(cx, cy) {
  return `<path class="cf-low" d="M${f(cx - 15)} ${f(cy + 9)}h30a6.5 6.5 0 0 0 0-13a9 9 0 0 0-16.5-2.2a7.5 7.5 0 0 0-13.5 15.2z"/>`;
}

const DRAW_LAYER = { high: cirrus, mid: altocumulus, low: stratocumulus };

export function cloudLayersSvg({ high, mid, low, layers, title = '雲の層' }) {
  const id = `cf-sky-${++uid}`;
  const vals = { high, mid, low };
  const out = [];
  out.push(
    `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="cf-sky-top"/><stop offset="1" class="cf-sky-bottom"/></linearGradient></defs>`,
  );
  out.push(`<rect x="${PLOT_X0 - 6}" y="2" width="${PLOT_X1 - PLOT_X0 + 12}" height="${GROUND_Y - 2}" rx="4" fill="url(#${id})"/>`);

  const slotW = (PLOT_X1 - PLOT_X0) / SLOTS;
  for (const layer of layers) {
    const z = ZONES[layer.key];
    const cy = (z.y0 + z.y1) / 2;
    // 層の境目の点線
    if (layer.key !== 'low') out.push(`<line class="cf-sep" x1="${PLOT_X0 - 6}" y1="${z.y1 + 1}" x2="${PLOT_X1 + 6}" y2="${z.y1 + 1}"/>`);
    // 左：層の名前、右：量
    out.push(`<text class="cf-name" x="${PLOT_X0 - 12}" y="${f(cy - 3)}" text-anchor="end">${layer.label}</text>`);
    out.push(`<text class="cf-alt" x="${PLOT_X0 - 12}" y="${f(cy + 10)}" text-anchor="end">${{ high: '6km〜', mid: '2〜6km', low: '〜2km' }[layer.key]}</text>`);
    const v = vals[layer.key];
    out.push(`<text class="cf-pct" x="${PLOT_X1 + 12}" y="${f(cy + 4)}">${v == null ? '—' : `${Math.round(v)}%`}</text>`);
    // 雲（上下に少しずらして自然に見せる）
    for (const s of slotsFor(v)) {
      const cx = PLOT_X0 + slotW * (s + 0.5);
      const jitter = ((s * 7) % 5) - 2;
      out.push(DRAW_LAYER[layer.key](cx, cy - 2 + jitter));
    }
  }

  // 地面：なだらかな山並みと、撮影地のしるし
  out.push(`<path class="cf-ground" d="M${PLOT_X0 - 6} ${GROUND_Y}L${PLOT_X0 + 30} ${GROUND_Y - 8}L${PLOT_X0 + 62} ${GROUND_Y - 2}L${PLOT_X0 + 110} ${GROUND_Y - 12}L${PLOT_X0 + 160} ${GROUND_Y - 1}L${PLOT_X0 + 205} ${GROUND_Y - 7}L${PLOT_X1 + 6} ${GROUND_Y}V${H - 12}H${PLOT_X0 - 6}z"/>`);
  const px = (PLOT_X0 + PLOT_X1) / 2;
  out.push(`<path class="cf-tripod" d="M${px} ${GROUND_Y - 1}l-5 10M${px} ${GROUND_Y - 1}l5 10M${px} ${GROUND_Y - 1}v10"/><rect class="cf-camera" x="${px - 5}" y="${GROUND_Y - 6}" width="10" height="6" rx="1.2"/>`);
  out.push(`<text class="cf-alt" x="${PLOT_X0 - 12}" y="${GROUND_Y + 10}" text-anchor="end">地上</text>`);

  return `<svg class="cf-svg" viewBox="0 0 ${W} ${H - 8}" role="img" aria-label="${title}">${out.join('')}</svg>`;
}

// ===== 1日の雲の図 =====
const D_X0 = 36;
const D_X1 = 338;
const ROWS = [
  { key: 'cloud_cover_high', cls: 'cd-high', label: '高層' },
  { key: 'cloud_cover_mid', cls: 'cd-mid', label: '中層' },
  { key: 'cloud_cover_low', cls: 'cd-low', label: '低層' },
];
const LIGHT_Y = 0;
const LIGHT_H = 7;
const ROW_Y = 11;
const ROW_H = 15;
const RAIN_Y = ROW_Y + ROW_H * 3 + 5; // 降水の段
const RAIN_H = 20;
const AXIS_Y = RAIN_Y + RAIN_H;
const RAIN_FULL_MM = 4; // 降水量の棒がいっぱいになる量（mm/時）

export function cloudDaySvg({ from, to, times, values, now = null, timeZone, lightSegments = null, title = '1日の雲' }) {
  const span = to - from;
  const w = D_X1 - D_X0;
  const x = (t) => D_X0 + ((t - from) / span) * w;
  const clamp = (v) => Math.max(D_X0, Math.min(D_X1, v));
  const hourW = (3600000 / span) * w;
  const out = [];

  // 光の色帯（細い帯）
  if (lightSegments?.length) {
    for (const s of lightSegments) {
      if (s.end <= from || s.start >= to) continue;
      const a = clamp(x(s.start));
      const b = clamp(x(s.end));
      out.push(`<rect class="lb-seg ${PHASE_STYLE[s.key].cls}" x="${f(a)}" y="${LIGHT_Y}" width="${f(b - a + 0.3)}" height="${LIGHT_H}"/>`);
    }
    out.push(`<rect class="cd-frame" x="${D_X0}" y="${LIGHT_Y}" width="${w}" height="${LIGHT_H}"/>`);
    out.push(`<text class="cd-label" x="${D_X0 - 4}" y="${LIGHT_Y + LIGHT_H - 0.5}" text-anchor="end">光</text>`);
  }

  // 雲の段：背景（空）→ 1時間ずつの四角（濃さ＝雲の量）
  ROWS.forEach((row, r) => {
    const y = ROW_Y + r * ROW_H;
    out.push(`<rect class="cd-sky" x="${D_X0}" y="${y}" width="${w}" height="${ROW_H - 1}"/>`);
    out.push(`<text class="cd-label" x="${D_X0 - 4}" y="${y + ROW_H / 2 + 3.5}" text-anchor="end">${row.label}</text>`);
    const arr = values[row.key] ?? [];
    times.forEach((t, i) => {
      if (t < from || t > to) return;
      const v = arr[i];
      if (v == null || v < 1) return;
      const a = clamp(x(t) - hourW / 2);
      const b = clamp(x(t) + hourW / 2);
      out.push(`<rect class="${row.cls}" x="${f(a)}" y="${y}" width="${f(b - a + 0.2)}" height="${ROW_H - 1}" fill-opacity="${(Math.min(100, v) / 100).toFixed(2)}"/>`);
    });
  });

  // 降水の段：降水確率（薄い棒・高さ＝%）と降水量（濃い細い棒）
  out.push(`<rect class="cd-sky" x="${D_X0}" y="${RAIN_Y}" width="${w}" height="${RAIN_H}"/>`);
  out.push(`<text class="cd-label" x="${D_X0 - 4}" y="${RAIN_Y + RAIN_H / 2 + 3.5}" text-anchor="end">降水</text>`);
  const prob = values.precipitation_probability ?? [];
  const mm = values.precipitation ?? [];
  times.forEach((t, i) => {
    if (t < from || t > to) return;
    const cx = x(t);
    const p = prob[i];
    if (p != null && p > 0) {
      const h = (Math.min(100, p) / 100) * RAIN_H;
      const a = clamp(cx - hourW / 2 + 0.6);
      const b = clamp(cx + hourW / 2 - 0.6);
      out.push(`<rect class="cd-prob" x="${f(a)}" y="${f(RAIN_Y + RAIN_H - h)}" width="${f(Math.max(0, b - a))}" height="${f(h)}"/>`);
    }
    const m = mm[i];
    if (m != null && m >= 0.1) {
      const h = Math.max(2, (Math.min(RAIN_FULL_MM, m) / RAIN_FULL_MM) * RAIN_H);
      // 降水量は「その前の1時間」の量なので、その1時間（t−1時間〜t）の中央に置く
      const c = cx - hourW / 2;
      if (c - hourW * 0.2 >= D_X0) out.push(`<rect class="cd-mm" x="${f(c - hourW * 0.2)}" y="${f(RAIN_Y + RAIN_H - h)}" width="${f(hourW * 0.4)}" height="${f(h)}"/>`);
    }
  });

  // 枠と3時間ごとの目盛り
  out.push(`<rect class="cd-frame" x="${D_X0}" y="${ROW_Y}" width="${w}" height="${ROW_H * 3 - 1}"/>`);
  out.push(`<rect class="cd-frame" x="${D_X0}" y="${RAIN_Y}" width="${w}" height="${RAIN_H}"/>`);
  const startHour = zonedParts(from, timeZone).hour;
  for (let t = from.getTime() + ((3 - (startHour % 3)) % 3) * 3600000; t <= to.getTime(); t += 3 * 3600000) {
    const xx = x(t);
    const h = t >= to.getTime() ? 24 : zonedParts(new Date(t), timeZone).hour;
    const anchor = xx < D_X0 + 6 ? 'start' : xx > D_X1 - 6 ? 'end' : 'middle';
    out.push(`<line class="cd-grid" x1="${f(xx)}" y1="${ROW_Y}" x2="${f(xx)}" y2="${AXIS_Y + 3}"/>`);
    out.push(`<text class="lb-axis" x="${f(xx)}" y="${AXIS_Y + 13}" text-anchor="${anchor}">${h}</text>`);
  }

  // 表示中の時刻
  if (now && now >= from && now <= to) {
    const xx = x(now);
    out.push(`<line class="lb-now-halo" x1="${f(xx)}" y1="${LIGHT_Y}" x2="${f(xx)}" y2="${AXIS_Y + 2}"/>`);
    out.push(`<line class="lb-now" x1="${f(xx)}" y1="${LIGHT_Y}" x2="${f(xx)}" y2="${AXIS_Y + 2}"/>`);
  }

  return `<svg class="cd-svg" viewBox="0 0 340 ${AXIS_Y + 16}" role="img" aria-label="${title}" data-from="${from.getTime()}" data-to="${to.getTime()}" data-x0="${D_X0}" data-w="${w}" data-vw="340">${out.join('')}</svg>`;
}
