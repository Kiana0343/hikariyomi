// 海辺の図（自作 SVG）。海辺（潮位・波）パネルが使います。色は css/figures.css の --mr-…。
//
//   marineDaySvg({ from, to, times, levels, extremes, waves, waveDirs, waveTone, waveMaxM, lightSegments, now, timeZone, title })
//     1日の図：上から「光の色帯」「潮位の曲線（満潮・干潮の印と時刻）」「波の高さの棒」「波の向きの矢印」「時刻の目盛り」
//     times / levels … 1時間ごとの時刻と潮位（m、平均海面から）。extremes … js/calc/marine.js の tideExtremes の結果
//     waves / waveDirs … 1時間ごとの波の高さ（m）と来る向き（度）。waveTone(h) … 棒の色の濃さ（0〜3）
//     押した位置の時刻を出せるよう、SVG に data-from / data-to / data-x0 / data-w / data-vw を入れる（hint-strip.js の timeAtClick がそのまま使える）
//
//   waveDirSvg({ fromDeg, swellFromDeg, size, title })
//     波の来る向きの小さなコンパス：外から中心へ向かう矢印（実線＝波全体、点線＝うねり）。上が北

import { zonedParts, formatTime } from '../core/time.js';
import { PHASE_STYLE } from './light-band.js';

const f = (n) => n.toFixed(1);
const VW = 340;
const X0 = 44;
const X1 = 336;
const LIGHT_H = 7;
const TIDE_Y = 13;
const TIDE_H = 96;
const WAVE_Y = TIDE_Y + TIDE_H + 8;
const WAVE_H = 34;
const DIR_Y = WAVE_Y + WAVE_H + 3;
const DIR_H = 16;
const AXIS_Y = DIR_Y + DIR_H;
let uid = 0;

// 目盛りの間隔（m）：範囲に 3〜5本入るくらい
function niceStep(range) {
  for (const s of [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2]) if (range / s <= 5) return s;
  return 5;
}

// 点の並び → なめらかな線（Catmull-Rom を3次ベジエに）
function smoothPath(pts) {
  if (pts.length < 2) return '';
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}

const signed = (m) => `${m >= 0 ? '+' : '−'}${Math.abs(m).toFixed(m !== 0 && Math.abs(m) < 1 ? 1 : 0)}`;

export function marineDaySvg({
  from, to, times, levels, extremes = [], waves = null, waveDirs = null, waveTone = () => 0, waveMaxM = 1.5,
  lightSegments = null, now = null, timeZone, title = '1日の潮位と波',
}) {
  const span = to - from;
  const w = X1 - X0;
  const x = (t) => X0 + ((t - from) / span) * w;
  const clamp = (v) => Math.max(X0, Math.min(X1, v));
  const hourW = (3600000 / span) * w;
  const id = `mr-${++uid}`;
  const out = [];

  // 光の色帯
  if (lightSegments?.length) {
    for (const s of lightSegments) {
      if (s.end <= from || s.start >= to) continue;
      const a = clamp(x(s.start));
      const b = clamp(x(s.end));
      out.push(`<rect class="lb-seg ${PHASE_STYLE[s.key].cls}" x="${f(a)}" y="0" width="${f(b - a + 0.3)}" height="${LIGHT_H}"/>`);
    }
    out.push(`<rect class="cd-frame" x="${X0}" y="0" width="${w}" height="${LIGHT_H}"/>`);
    out.push(`<text class="cd-label" x="${X0 - 4}" y="${LIGHT_H - 0.5}" text-anchor="end">光</text>`);
  }

  // 潮位の曲線（前後1時間まで使って、端まで線がつながるようにする）
  out.push(`<rect class="mr-bg" x="${X0}" y="${TIDE_Y}" width="${w}" height="${TIDE_H}"/>`);
  const pts = [];
  if (times && levels) {
    times.forEach((t, i) => {
      if (t < from - 3600000 || t > to.getTime() + 3600000 || levels[i] == null) return;
      pts.push([t, levels[i]]);
    });
  }
  const inDay = extremes.filter((e) => e.time >= from && e.time <= to);
  if (pts.length >= 2) {
    const vals = pts.map((p) => p[1]).concat(inDay.map((e) => e.height));
    let lo = Math.min(...vals);
    let hi = Math.max(...vals);
    if (hi - lo < 0.2) {
      const mid = (hi + lo) / 2;
      lo = mid - 0.1;
      hi = mid + 0.1;
    }
    const pad = (hi - lo) * 0.3; // 上下に札を書く余白
    const y0 = lo - pad;
    const y1 = hi + pad;
    const y = (v) => TIDE_Y + TIDE_H - ((v - y0) / (y1 - y0)) * TIDE_H;

    // 横の目盛り（m）と平均海面（0m）
    const step = niceStep(y1 - y0);
    for (let v = Math.ceil(y0 / step) * step; v <= y1 + 1e-9; v += step) {
      const yy = y(v);
      if (yy < TIDE_Y + 4 || yy > TIDE_Y + TIDE_H - 2) continue;
      const zero = Math.abs(v) < step / 2;
      out.push(`<line class="${zero ? 'mr-msl' : 'cd-grid'}" x1="${X0}" y1="${f(yy)}" x2="${X1}" y2="${f(yy)}"/>`);
      out.push(`<text class="mr-tick" x="${X0 - 4}" y="${f(yy + 3)}" text-anchor="end">${zero ? '0' : signed(Math.round(v * 100) / 100).replace(/(\.\d)$/, '$1')}</text>`);
    }
    out.push(`<text class="cd-label" x="${X0 - 4}" y="${TIDE_Y + 9}" text-anchor="end">潮位 m</text>`);

    out.push(`<clipPath id="${id}"><rect x="${X0}" y="${TIDE_Y}" width="${w}" height="${TIDE_H}"/></clipPath>`);
    const xy = pts.map(([t, v]) => [x(t), y(v)]);
    const line = smoothPath(xy);
    const area = `${line}L${f(xy[xy.length - 1][0])} ${TIDE_Y + TIDE_H}L${f(xy[0][0])} ${TIDE_Y + TIDE_H}z`;
    out.push(`<g clip-path="url(#${id})"><path class="mr-sea" d="${area}"/><path class="mr-line" d="${line}"/></g>`);

    // 満潮・干潮の印と札
    for (const e of inDay) {
      const xx = x(e.time);
      const yy = y(e.height);
      const high = e.kind === 'high';
      const tri = high ? `M${f(xx)} ${f(yy - 1)}l-4 -6h8z` : `M${f(xx)} ${f(yy + 1)}l-4 6h8z`;
      out.push(`<path class="mr-mark mr-mark--${e.kind}" d="${tri}"/>`);
      const anchor = xx < X0 + 22 ? 'start' : xx > X1 - 22 ? 'end' : 'middle';
      const ly = high ? yy - 10 : yy + 16;
      out.push(`<text class="mr-ext" x="${f(xx)}" y="${f(ly)}" text-anchor="${anchor}">${high ? '満' : '干'} ${formatTime(e.time, timeZone)}</text>`);
    }
  } else {
    out.push(`<text class="mr-empty" x="${(X0 + X1) / 2}" y="${TIDE_Y + TIDE_H / 2 + 4}" text-anchor="middle">この日の潮位の計算値はありません</text>`);
  }
  out.push(`<rect class="cd-frame" x="${X0}" y="${TIDE_Y}" width="${w}" height="${TIDE_H}"/>`);

  // 波の高さの棒
  out.push(`<rect class="mr-bg" x="${X0}" y="${WAVE_Y}" width="${w}" height="${WAVE_H}"/>`);
  out.push(`<text class="cd-label" x="${X0 - 4}" y="${WAVE_Y + 11}" text-anchor="end">波</text>`);
  out.push(`<text class="mr-tick" x="${X0 - 4}" y="${WAVE_Y + 23}" text-anchor="end">${waveMaxM}m</text>`);
  if (times && waves) {
    times.forEach((t, i) => {
      const h = waves[i];
      if (t < from || t >= to || h == null || h <= 0) return;
      const bh = Math.max(1.5, (Math.min(h, waveMaxM) / waveMaxM) * (WAVE_H - 2));
      const a = clamp(x(t) - hourW / 2 + 0.5);
      const b = clamp(x(t) + hourW / 2 - 0.5);
      out.push(`<rect class="mr-wave mr-wave--${waveTone(h)}" x="${f(a)}" y="${f(WAVE_Y + WAVE_H - bh)}" width="${f(Math.max(0.5, b - a))}" height="${f(bh)}"/>`);
    });
  }
  out.push(`<rect class="cd-frame" x="${X0}" y="${WAVE_Y}" width="${w}" height="${WAVE_H}"/>`);

  // 波の向き（3時間ごと。矢印は波が進む向き＝来る向きの反対。上が北）
  out.push(`<text class="cd-label" x="${X0 - 4}" y="${DIR_Y + DIR_H / 2 + 3}" text-anchor="end">向き</text>`);
  if (times && waveDirs) {
    times.forEach((t, i) => {
      const d = waveDirs[i];
      if (t < from || t >= to || d == null || zonedParts(t, timeZone).hour % 3 !== 0) return;
      const xx = x(new Date(t.getTime() + 5400000)); // 3時間の真ん中
      const cy = DIR_Y + DIR_H / 2;
      out.push(`<g class="mr-arrow" transform="translate(${f(xx)} ${f(cy)}) rotate(${f((d + 180) % 360)})"><path d="M0 6V-4"/><path class="mr-arrow__head" d="M0 -7l-3.2 4.5h6.4z"/></g>`);
    });
  }

  // 3時間ごとの目盛り
  const startHour = zonedParts(from, timeZone).hour;
  for (let t = from.getTime() + ((3 - (startHour % 3)) % 3) * 3600000; t <= to.getTime(); t += 3 * 3600000) {
    const xx = x(t);
    const h = t >= to.getTime() ? 24 : zonedParts(new Date(t), timeZone).hour;
    const anchor = xx < X0 + 6 ? 'start' : xx > X1 - 6 ? 'end' : 'middle';
    out.push(`<line class="cd-grid" x1="${f(xx)}" y1="${TIDE_Y}" x2="${f(xx)}" y2="${AXIS_Y + 1}"/>`);
    out.push(`<text class="lb-axis" x="${f(xx)}" y="${AXIS_Y + 11}" text-anchor="${anchor}">${h}</text>`);
  }

  if (now && now >= from && now <= to) {
    const xx = x(now);
    out.push(`<line class="lb-now-halo" x1="${f(xx)}" y1="0" x2="${f(xx)}" y2="${AXIS_Y}"/>`);
    out.push(`<line class="lb-now" x1="${f(xx)}" y1="0" x2="${f(xx)}" y2="${AXIS_Y}"/>`);
  }

  return `<svg class="cd-svg mr-svg" viewBox="0 0 ${VW} ${AXIS_Y + 14}" role="img" aria-label="${title}" data-from="${from.getTime()}" data-to="${to.getTime()}" data-x0="${X0}" data-w="${w}" data-vw="${VW}">${out.join('')}</svg>`;
}

export function waveDirSvg({ fromDeg, swellFromDeg = null, size = 64, title = '波の来る向き' }) {
  const c = 32;
  const r = 27;
  const out = [];
  out.push(`<circle class="mr-dial" cx="${c}" cy="${c}" r="${r}"/>`);
  for (let a = 0; a < 360; a += 45) {
    const long = a % 90 === 0;
    const rad = (a * Math.PI) / 180;
    const r1 = long ? r - 5 : r - 3;
    out.push(`<line class="mr-dial-tick" x1="${f(c + r1 * Math.sin(rad))}" y1="${f(c - r1 * Math.cos(rad))}" x2="${f(c + r * Math.sin(rad))}" y2="${f(c - r * Math.cos(rad))}"/>`);
  }
  out.push(`<text class="mr-dial-n" x="${c}" y="${c - r + 12}" text-anchor="middle">北</text>`);
  // 外から中心へ向かう矢印（来る向きの縁から、中心へ）
  const arrow = (deg, cls) => `<g class="${cls}" transform="rotate(${f(deg)} ${c} ${c})"><path d="M${c} ${c - r - 4}V${c - 5}"/><path class="mr-arrow__head" d="M${c} ${c - 1}l-4.5 -7h9z"/></g>`;
  if (swellFromDeg != null) out.push(arrow(swellFromDeg, 'mr-dir mr-dir--swell'));
  if (fromDeg != null) out.push(arrow(fromDeg, 'mr-dir'));
  return `<svg class="mr-dial-svg" width="${size}" height="${size}" viewBox="-4 -4 72 72" role="img" aria-label="${title}">${out.join('')}</svg>`;
}
