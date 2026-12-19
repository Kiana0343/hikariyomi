// 「山の稜線と太陽・月の通り道」のパノラマの図（自作 SVG）。山の稜線と日の出入りパネルが使います。
// 色は css/figures.css の --rg-…。
//
//   horizonPanoramaSvg({ profile, sun, moon, sunNow, moonNow, peaks, pxPerDeg, height, topDeg, bottomDeg, timeZone, hourEvery, title })
//     profile … js/calc/horizon.js の horizonProfile の結果（方向ごとの稜線の角度）
//     sun / moon … bodyDay の結果（2分ごとの位置 samples、実際の出・入り rise / set）。無ければ null
//     sunNow / moonNow … 表示中の時刻の位置 { azimuth, altitude, visible }。無ければ null
//     peaks   … 距離を書く山 [{ azimuth, angle, distanceM }]
//     pxPerDeg … 横 1° の幅。小さい値（約1）で全周が1画面に、大きい値（3）で横に長い図になる（周りで横にスクロールして見る）
//     topDeg / bottomDeg … 縦の範囲（度）。山の角度は小さいので、縦は横より何倍も伸ばして描く
//
//   横は方位（左端が北、真ん中が南、右端が北）、縦は見上げる角度。茶色が山（地形）、
//   金色の線が太陽、青い線が月の1日の通り道（山に隠れている部分は点線）。

import { zonedParts, formatTime } from '../core/time.js';

const f = (n) => n.toFixed(1);
const PAD = 10;
const TOP = 8;
const AXIS_H = 26;
const DIR8 = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];

// 縦の範囲を決める（山がいちばん高い方向 + 余白。太陽が高いときは上を切る）
export function verticalRange(profile, fig) {
  const top = Math.min(fig.maxTopDeg, Math.max(fig.minTopDeg, Math.ceil((profile.maxAngle + fig.marginDeg) / 2) * 2));
  const bottom = Math.min(-1, Math.floor(profile.minAngle - 0.5));
  return { topDeg: top, bottomDeg: bottom };
}

// 目盛りの間隔（度）：線が多くなりすぎないように
function gridStep(span) {
  for (const s of [1, 2, 5, 10]) if (span / s <= 6) return s;
  return 20;
}

export function horizonPanoramaSvg({
  profile,
  sun = null,
  moon = null,
  sunNow = null,
  moonNow = null,
  peaks = [],
  pxPerDeg = 3,
  height = 190,
  topDeg = 10,
  bottomDeg = -1,
  timeZone,
  hourEvery = 1,
  title = '山の稜線と太陽・月の通り道',
}) {
  const W = PAD * 2 + 360 * pxPerDeg;
  const plotTop = TOP;
  const plotBot = height - AXIS_H;
  const x = (az) => PAD + (((az % 360) + 360) % 360) * pxPerDeg;
  const y = (a) => plotTop + ((topDeg - a) / (topDeg - bottomDeg)) * (plotBot - plotTop);
  const yc = (a) => y(Math.max(bottomDeg - 1, Math.min(topDeg + 1, a)));
  const out = [];
  const clip = `rg-clip-${Math.random().toString(36).slice(2, 8)}`;
  out.push(`<defs><clipPath id="${clip}"><rect x="${PAD}" y="${plotTop}" width="${360 * pxPerDeg}" height="${f(plotBot - plotTop)}"/></clipPath></defs>`);
  out.push(`<rect class="rg-sky" x="${PAD}" y="${plotTop}" width="${360 * pxPerDeg}" height="${f(plotBot - plotTop)}"/>`);

  // 横の目盛り（角度）。数字は 90° ごとに繰り返して書く（横にスクロールしても読めるように）
  const gs = gridStep(topDeg - bottomDeg);
  const gridLabels = []; // 角度の数字は、山に隠れないよう最後に重ねる
  const labelEvery = pxPerDeg >= 2 ? 45 : 360;
  for (let a = Math.ceil(bottomDeg / gs) * gs; a <= topDeg; a += gs) {
    if (a === 0) continue;
    out.push(`<line class="rg-grid" x1="${PAD}" y1="${f(y(a))}" x2="${PAD + 360 * pxPerDeg}" y2="${f(y(a))}"/>`);
    for (let az = 0; az < 360; az += labelEvery) gridLabels.push(`<text class="rg-axis" x="${f(x(az) + 3)}" y="${f(y(a) - 2)}">${a}°</text>`);
  }
  // 縦の目盛り（方位）
  const vStep = pxPerDeg >= 2 ? 15 : 45;
  for (let az = 0; az <= 360; az += vStep) {
    const main = az % 45 === 0;
    const xx = PAD + az * pxPerDeg;
    out.push(`<line class="rg-grid${main ? '' : ' is-faint'}" x1="${f(xx)}" y1="${plotTop}" x2="${f(xx)}" y2="${f(plotBot + (main ? 4 : 2))}"/>`);
    const anchor = az === 0 ? 'start' : az === 360 ? 'end' : 'middle';
    if (main) out.push(`<text class="rg-dir" x="${f(xx)}" y="${f(plotBot + 15)}" text-anchor="${anchor}">${DIR8[(az / 45) % 8]}</text>`);
    else out.push(`<text class="rg-axis" x="${f(xx)}" y="${f(plotBot + 13)}" text-anchor="middle">${az}°</text>`);
  }

  // 山（地形）
  const { angles, step } = profile;
  const ridge = [];
  for (let i = 0; i <= angles.length; i++) ridge.push(`${f(PAD + i * step * pxPerDeg)} ${f(yc(angles[i % angles.length]))}`);
  const body = [];
  body.push(`<path class="rg-land" d="M${PAD} ${f(plotBot)}L${ridge.join('L')}L${f(PAD + 360 * pxPerDeg)} ${f(plotBot)}Z"/>`);
  body.push(`<path class="rg-ridge" d="M${ridge.join('L')}"/>`);
  // 平らな地平線（0°）
  body.push(`<line class="rg-zero" x1="${PAD}" y1="${f(y(0))}" x2="${PAD + 360 * pxPerDeg}" y2="${f(y(0))}"/>`);

  // 太陽・月の通り道
  const path = (day, cls) => {
    if (!day) return;
    const segs = [];
    let cur = null;
    let prev = null;
    for (const s of day.samples) {
      const inRange = s.altitude > bottomDeg - 3;
      const wrap = prev && Math.abs(s.azimuth - prev.azimuth) > 180;
      if (!inRange || wrap || !cur || cur.visible !== s.visible) {
        if (cur && cur.pts.length > 1) segs.push(cur);
        cur = inRange ? { visible: s.visible, pts: [] } : null;
        // つなぎ目が途切れないよう、前の点も入れる（方位が一周するところ以外）
        if (cur && prev && !wrap && prev.altitude > bottomDeg - 3) cur.pts.push(prev);
      }
      if (cur) cur.pts.push(s);
      prev = s;
    }
    if (cur && cur.pts.length > 1) segs.push(cur);
    for (const sg of segs) {
      const d = sg.pts.map((p) => `${f(x(p.azimuth))} ${f(yc(p.altitude))}`).join('L');
      body.push(`<path class="${cls}${sg.visible ? '' : ' is-hidden'}" d="M${d}"/>`);
    }
    // 1時間ごとの点と時刻
    for (const s of day.samples) {
      const ms = s.time - day.start;
      if (ms <= 0 || ms % 3600000 !== 0 || s.altitude < bottomDeg || s.altitude > topDeg) continue;
      const h = zonedParts(s.time, timeZone).hour;
      body.push(`<circle class="${cls}-hour${s.visible ? '' : ' is-hidden'}" cx="${f(x(s.azimuth))}" cy="${f(y(s.altitude))}" r="2.2"/>`);
      if (h % hourEvery === 0) body.push(`<text class="rg-hour ${cls}-text" x="${f(x(s.azimuth) + 4)}" y="${f(y(s.altitude) - 3)}">${h}</text>`);
    }
  };
  path(moon, 'rg-moon');
  path(sun, 'rg-sun');

  // 実際の出・入りの印（稜線の上）
  const mark = (ev, cls, word, below) => {
    if (!ev) return;
    const xx = x(ev.azimuth);
    const yy = y(Math.max(bottomDeg, Math.min(topDeg, ev.ridge)));
    body.push(`<circle class="rg-event ${cls}" cx="${f(xx)}" cy="${f(yy)}" r="3.5"/>`);
    const ty = below ? yy + 14 : yy - 7;
    body.push(`<text class="rg-event-text ${cls}-text" x="${f(xx)}" y="${f(Math.max(plotTop + 9, Math.min(plotBot - 3, ty)))}" text-anchor="middle">${word} ${formatTime(ev.time, timeZone)}</text>`);
  };
  mark(sun?.rise, 'rg-sun-ev', '出', false);
  mark(sun?.set, 'rg-sun-ev', '入', false);
  mark(moon?.rise, 'rg-moon-ev', '月の出', true);
  mark(moon?.set, 'rg-moon-ev', '月の入', true);

  // 山までの距離
  for (const p of peaks) {
    const xx = x(p.azimuth);
    const yy = y(Math.min(topDeg, p.angle));
    const km = p.distanceM >= 10000 ? Math.round(p.distanceM / 1000) : (p.distanceM / 1000).toFixed(1);
    body.push(`<path class="rg-peak" d="M${f(xx)} ${f(yy - 3)}l-3 -5h6z"/>`);
    body.push(`<text class="rg-peak-text" x="${f(xx)}" y="${f(yy - 10)}" text-anchor="middle">${km}km</text>`);
  }

  // 表示中の時刻の太陽・月
  const now = (p, cls, r) => {
    if (!p || p.altitude < bottomDeg - 1) return;
    const xx = x(p.azimuth);
    if (p.altitude > topDeg) {
      // 図より高いときは、上の端に矢印と高さ
      body.push(`<path class="${cls}" d="M${f(xx)} ${plotTop + 1}l-5 8h10z"/>`);
      body.push(`<text class="rg-now-text" x="${f(xx + 8)}" y="${plotTop + 9}">${Math.round(p.altitude)}°</text>`);
      return;
    }
    body.push(`<circle class="${cls}${p.visible ? '' : ' is-hidden'}" cx="${f(xx)}" cy="${f(y(p.altitude))}" r="${r}"/>`);
  };
  now(moonNow, 'rg-moon-now', 5);
  now(sunNow, 'rg-sun-now', 6);

  out.push(`<g clip-path="url(#${clip})">${body.join('')}</g>`);
  out.push(...gridLabels);
  out.push(`<rect class="rg-frame" x="${PAD}" y="${plotTop}" width="${360 * pxPerDeg}" height="${f(plotBot - plotTop)}"/>`);

  return `<svg class="rg-svg" viewBox="0 0 ${f(W)} ${height}" width="${f(W)}" height="${height}" role="img" aria-label="${title}" data-pad="${PAD}" data-ppd="${pxPerDeg}">${out.join('')}</svg>`;
}
