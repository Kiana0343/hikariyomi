// 「1日の時間帯」の帯の図（自作 SVG）。撮影の注意（レンズの曇り・三脚ブレ）など、
// 1時間ごとの段階（low / mid / high）を横に並べ、上に光の色帯を添えます。色は css/figures.css の --lv-…。
//
//   hintStripSvg({ from, to, rows, lightSegments, now, timeZone, title })
//     from, to … 図の左端・右端の時刻（1日なら 0時〜24時）
//     rows     … [{ label: 'レンズの曇り', items: [{ time, level }], palette }]  time は毎正時（その時刻を中心に1時間ぶん塗る）
//                palette … 色の組。省略時は注意の色（low / mid / high）、'chance' は見込みの色（poor / fair / good / high。霧・雲海など）、
//                          'aspect' は光の向きの色（front / oblique / side / semiback / back / top。被写体パネル）
//                spans … 毎正時でなく、始まり・終わりの時刻で塗るとき：[{ start, end, level }]（items の代わり、または一緒に）
//     押した位置の時刻を出せるよう、SVG に data-from / data-to / data-x0 / data-w / data-vw を入れる
//     （天気パネルの「1日の雲と降水」と同じ形なので、押したときの処理も同じ書き方で使える）
//
// 新しい注意（霧など）を足すときは、rows に1行足すだけです。

import { zonedParts } from '../core/time.js';
import { PHASE_STYLE } from './light-band.js';

const f = (n) => n.toFixed(1);
const VW = 340;
const X0 = 70;
const X1 = 338;
const LIGHT_H = 7;
const ROW_H = 17;

export function hintStripSvg({ from, to, rows, lightSegments = null, now = null, timeZone, title = '1日の時間帯' }) {
  const span = to - from;
  const w = X1 - X0;
  const x = (t) => X0 + ((t - from) / span) * w;
  const clamp = (v) => Math.max(X0, Math.min(X1, v));
  const hourW = (3600000 / span) * w;
  const out = [];
  let y = 0;

  if (lightSegments?.length) {
    for (const s of lightSegments) {
      if (s.end <= from || s.start >= to) continue;
      const a = clamp(x(s.start));
      const b = clamp(x(s.end));
      out.push(`<rect class="lb-seg ${PHASE_STYLE[s.key].cls}" x="${f(a)}" y="0" width="${f(b - a + 0.3)}" height="${LIGHT_H}"/>`);
    }
    out.push(`<rect class="cd-frame" x="${X0}" y="0" width="${w}" height="${LIGHT_H}"/>`);
    out.push(`<text class="cd-label" x="${X0 - 4}" y="${LIGHT_H - 0.5}" text-anchor="end">光</text>`);
    y = LIGHT_H + 4;
  }
  const rowsTop = y;

  for (const row of rows) {
    out.push(`<rect class="hs-bg" x="${X0}" y="${y}" width="${w}" height="${ROW_H - 2}"/>`);
    out.push(`<text class="cd-label" x="${X0 - 4}" y="${f(y + ROW_H / 2 + 2.5)}" text-anchor="end">${row.label}</text>`);
    for (const it of row.items ?? []) {
      if (!it.level || it.time < from || it.time > to) continue;
      const a = clamp(x(it.time) - hourW / 2);
      const b = clamp(x(it.time) + hourW / 2);
      out.push(`<rect class="hs-lv hs-${row.palette ?? 'lv'}--${it.level}" x="${f(a)}" y="${y}" width="${f(b - a + 0.2)}" height="${ROW_H - 2}"/>`);
    }
    for (const sp of row.spans ?? []) {
      if (!sp.level || sp.end <= from || sp.start >= to) continue;
      const a = clamp(x(sp.start));
      const b = clamp(x(sp.end));
      out.push(`<rect class="hs-lv hs-${row.palette ?? 'lv'}--${sp.level}" x="${f(a)}" y="${y}" width="${f(b - a + 0.2)}" height="${ROW_H - 2}"/>`);
    }
    out.push(`<rect class="cd-frame" x="${X0}" y="${y}" width="${w}" height="${ROW_H - 2}"/>`);
    y += ROW_H;
  }
  const axisY = y;

  // 3時間ごとの目盛り
  const startHour = zonedParts(from, timeZone).hour;
  for (let t = from.getTime() + ((3 - (startHour % 3)) % 3) * 3600000; t <= to.getTime(); t += 3 * 3600000) {
    const xx = x(t);
    const h = t >= to.getTime() ? 24 : zonedParts(new Date(t), timeZone).hour;
    const anchor = xx < X0 + 6 ? 'start' : xx > X1 - 6 ? 'end' : 'middle';
    out.push(`<line class="cd-grid" x1="${f(xx)}" y1="${rowsTop}" x2="${f(xx)}" y2="${axisY + 1}"/>`);
    out.push(`<text class="lb-axis" x="${f(xx)}" y="${axisY + 11}" text-anchor="${anchor}">${h}</text>`);
  }

  if (now && now >= from && now <= to) {
    const xx = x(now);
    out.push(`<line class="lb-now-halo" x1="${f(xx)}" y1="0" x2="${f(xx)}" y2="${axisY}"/>`);
    out.push(`<line class="lb-now" x1="${f(xx)}" y1="0" x2="${f(xx)}" y2="${axisY}"/>`);
  }

  return `<svg class="cd-svg hs-svg" viewBox="0 0 ${VW} ${axisY + 14}" role="img" aria-label="${title}" data-from="${from.getTime()}" data-to="${to.getTime()}" data-x0="${X0}" data-w="${w}" data-vw="${VW}">${out.join('')}</svg>`;
}

// 図を押した位置 → いちばん近い毎正時（Date）。図の外なら null
//   stepMin を渡すと、その分刻み（5 なら 5分刻み）に丸める
export function timeAtClick(svg, clientX, stepMin = 60) {
  const r = svg.getBoundingClientRect();
  const vx = ((clientX - r.left) / r.width) * Number(svg.dataset.vw);
  const k = (vx - Number(svg.dataset.x0)) / Number(svg.dataset.w);
  if (k < 0 || k > 1) return null;
  const from = Number(svg.dataset.from);
  const to = Number(svg.dataset.to);
  const STEP = stepMin * 60000;
  return new Date(Math.min(to - STEP, from + Math.round((k * (to - from)) / STEP) * STEP));
}
