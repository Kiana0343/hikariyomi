// 光の色帯（夜→薄明→ブルー→ゴールデン→昼）を描く部品です。
// 区間の一覧は js/calc/light-phases.js の lightPhases(...).segments をそのまま渡します。
//
//   bandGradient(segments, start, end)
//     … CSS の linear-gradient（色の境目はくっきり）。タイムスライダーの溝に使う
//
//   lightBandSvg({ segments, from, to, timeZone, now, markers, ticks, title })
//     … 色帯の図（SVG）。太陽と光パネルが使う
//       from, to … 図の左端・右端の時刻（Date）。1日全体なら 0時〜24時、朝や夕だけを拡大するならその範囲
//       now      … 表示中の時刻の印（範囲の外なら出さない）
//       markers  … 帯の上に出す印 [{ time, label }]（日の出・日の入りなど）
//       ticks    … 帯の下の目盛り：'hours'（3時間ごとの時刻）か 'edges'（区分の境目の時刻）
//       shade    … 山・建物の影（日は出ているのに地点が影になる）の時間帯 [{ start, end }]。帯の下の方に斜線で重ねる（0.13.1〜、建物は 0.16.1〜）
//
// 色は css/figures.css の --band-… を使います（太陽と光パネルの高度グラフの帯と同じ色）。

import { formatTime, zonedParts } from '../core/time.js';

// 区分（key）→ 色のクラス名・CSS 変数
export const PHASE_STYLE = {
  night: { cls: 'band-night', color: 'var(--band-night)', short: '夜' },
  astronomical: { cls: 'band-astro', color: 'var(--band-astro)', short: '天文' },
  nautical: { cls: 'band-nautical', color: 'var(--band-nautical)', short: '航海' },
  blue: { cls: 'band-blue', color: 'var(--band-blue)', short: 'ブルー' },
  golden: { cls: 'band-golden', color: 'var(--band-golden)', short: 'ゴールデン' },
  day: { cls: 'band-day', color: 'var(--band-day)', short: '昼' },
};

const pct = (n) => `${(n * 100).toFixed(3)}%`;
const f = (n) => n.toFixed(1);

export function bandGradient(segments, start, end) {
  if (!segments?.length) return 'none';
  const span = end - start;
  const stops = segments.map((s) => {
    const a = Math.max(0, (s.start - start) / span);
    const b = Math.min(1, (s.end - start) / span);
    return `${PHASE_STYLE[s.key].color} ${pct(a)} ${pct(b)}`;
  });
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

// 図の大きさ（viewBox。画面では横幅いっぱいに伸び縮みする）
const W = 340;
const BAND_TOP = 22;
const BAND_H = 30;

export function lightBandSvg({ segments, from, to, timeZone, now = null, markers = [], ticks = 'hours', shade = [], title = '光の色帯' }) {
  const span = to - from;
  const x = (t) => ((t - from) / span) * W;
  const clampX = (t) => Math.max(0, Math.min(W, x(t)));
  const bandBottom = BAND_TOP + BAND_H;
  const out = [];
  let height = bandBottom + 18;

  // 帯：区間ごとの四角
  for (const s of segments) {
    if (s.end <= from || s.start >= to) continue;
    const x0 = clampX(s.start);
    const x1 = clampX(s.end);
    const st = PHASE_STYLE[s.key];
    out.push(`<rect class="lb-seg ${st.cls}" x="${f(x0)}" y="${BAND_TOP}" width="${f(x1 - x0 + 0.3)}" height="${BAND_H}"/>`);
    // 区間が十分に広ければ、帯の中に名前を書く
    const w = x1 - x0;
    if (w >= st.short.length * 10 + 8) {
      out.push(`<text class="lb-seg-label k-${s.key}" x="${f((x0 + x1) / 2)}" y="${BAND_TOP + BAND_H / 2}" text-anchor="middle" dominant-baseline="central">${st.short}</text>`);
    }
  }
  // 山の影：帯の下半分を斜線で覆う
  const shadeIn = (shade ?? []).filter((s) => s.end > from && s.start < to);
  if (shadeIn.length) {
    const pid = `lb-hatch-${Math.random().toString(36).slice(2, 8)}`;
    out.push(`<defs><pattern id="${pid}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="lb-shade-bg" width="5" height="5"/><line class="lb-shade-line" x1="0" y1="0" x2="0" y2="5"/></pattern></defs>`);
    for (const s of shadeIn) {
      const x0 = clampX(s.start);
      const x1 = clampX(s.end);
      out.push(`<rect class="lb-shade" x="${f(x0)}" y="${f(BAND_TOP + BAND_H * 0.62)}" width="${f(Math.max(1, x1 - x0))}" height="${f(BAND_H * 0.38)}" fill="url(#${pid})"/>`);
    }
  }
  out.push(`<rect class="lb-frame" x="0.5" y="${BAND_TOP}" width="${W - 1}" height="${BAND_H}"/>`);

  // 目盛り
  if (ticks === 'hours') {
    // 3時間ごとの時刻（1日全体を描くとき）
    const startHour = zonedParts(from, timeZone).hour;
    for (let t = from.getTime() + ((3 - (startHour % 3)) % 3) * 3600000; t <= to.getTime(); t += 3 * 3600000) {
      const xx = x(t);
      const h = zonedParts(new Date(t), timeZone).hour;
      const label = t >= to.getTime() ? 24 : h;
      const anchor = xx < 6 ? 'start' : xx > W - 6 ? 'end' : 'middle';
      out.push(`<line class="lb-tick" x1="${f(xx)}" y1="${bandBottom}" x2="${f(xx)}" y2="${bandBottom + 4}"/>`);
      out.push(`<text class="lb-axis" x="${f(xx)}" y="${bandBottom + 14}" text-anchor="${anchor}">${label}</text>`);
    }
  } else {
    // 区分の境目の時刻（朝・夕を拡大して描くとき）。となり合う数字が重ならないよう、上下2段に互い違いに置く
    const edges = segments.slice(1).map((s) => s.start).filter((t) => t > from && t < to);
    edges.forEach((t, i) => {
      const xx = x(t);
      const row = i % 2;
      const y = bandBottom + 13 + row * 13;
      const anchor = xx < 16 ? 'start' : xx > W - 16 ? 'end' : 'middle';
      out.push(`<line class="lb-tick is-edge" x1="${f(xx)}" y1="${BAND_TOP}" x2="${f(xx)}" y2="${y - 9}"/>`);
      out.push(`<text class="lb-axis is-edge" x="${f(xx)}" y="${y}" text-anchor="${anchor}">${formatTime(t, timeZone)}</text>`);
    });
    if (edges.length) height = bandBottom + 30;
  }

  // 帯の上の印（日の出・日の入りなど）：小さな三角と文字
  for (const m of markers) {
    if (!m.time || m.time < from || m.time > to) continue;
    const xx = x(m.time);
    const anchor = xx < 40 ? 'start' : xx > W - 40 ? 'end' : 'middle';
    out.push(`<path class="lb-marker" d="M${f(xx - 4)} ${BAND_TOP - 7}h8l-4 6z"/>`);
    out.push(`<text class="lb-marker-label" x="${f(xx)}" y="${BAND_TOP - 10}" text-anchor="${anchor}">${m.label}</text>`);
  }

  // 表示中の時刻の印（白いふちを付けて、暗い帯の上でも見えるように）
  if (now && now >= from && now <= to) {
    const xx = x(now);
    out.push(`<line class="lb-now-halo" x1="${f(xx)}" y1="${BAND_TOP - 3}" x2="${f(xx)}" y2="${bandBottom + 3}"/>`);
    out.push(`<line class="lb-now" x1="${f(xx)}" y1="${BAND_TOP - 3}" x2="${f(xx)}" y2="${bandBottom + 3}"/>`);
    out.push(`<circle class="lb-now-dot" cx="${f(xx)}" cy="${bandBottom + 3}" r="3"/>`);
  }

  return `<svg class="lb-svg" viewBox="0 0 ${W} ${height}" role="img" aria-label="${title}" data-from="${from.getTime()}" data-to="${to.getTime()}">${out.join('')}</svg>`;
}
