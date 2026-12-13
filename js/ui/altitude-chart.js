// 1日の高度のグラフ（SVG）。横が時刻（0時〜24時）、縦が高度（度）。
// 太陽では、高さごとの光の区分（夜・薄明・ブルー・ゴールデン・昼）を背景の帯で見せます。
//
// altitudeChartSvg({
//   points: [{ time, altitude }],  // 高度の変化（js/calc の …AltitudeCurve の結果）
//   start, end,                     // その日の 0時 と 24時（Date）
//   now,                            // いまの時刻（Date。その日の外なら印を出さない）
//   bands: [{ from: -6, to: -4, className: 'band-blue', label: 'ブルー' }], // 高度の帯（下→上）
//   min: -24, max: 90,              // 縦軸の範囲
//   lineClass: 'fig-sun',           // 線の色のクラス
//   markers: [{ time, label }],     // 縦の補助線（日の出・日の入りなど）
//   title: '太陽の高さ',
// })

const W = 340;
const H = 156;
const PAD = { l: 30, r: 8, t: 8, b: 20 };
const f = (n) => n.toFixed(1);

let uid = 0;

export function altitudeChartSvg({ points, start, end, now, bands = [], min = -24, max = 90, lineClass = '', markers = [], title = '高度' }) {
  const id = `alt${++uid}`;
  const span = end - start;
  const x = (t) => PAD.l + ((t - start) / span) * (W - PAD.l - PAD.r);
  const y = (a) => PAD.t + ((max - Math.max(min, Math.min(max, a))) / (max - min)) * (H - PAD.t - PAD.b);
  const x0 = PAD.l;
  const x1 = W - PAD.r;
  const out = [];

  // 背景の帯
  for (const b of bands) {
    const top = y(Math.min(b.to, max));
    const bottom = y(Math.max(b.from, min));
    if (bottom - top <= 0) continue;
    out.push(`<rect class="band ${b.className}" x="${x0}" y="${f(top)}" width="${x1 - x0}" height="${f(bottom - top)}"/>`);
  }

  // 縦の目盛り：6時間ごと
  for (let h = 0; h <= 24; h += 6) {
    const xx = x(start.getTime() + h * 3600000);
    out.push(`<line class="fig-grid" x1="${f(xx)}" y1="${PAD.t}" x2="${f(xx)}" y2="${H - PAD.b}"/>`);
    const anchor = h === 0 ? 'start' : h === 24 ? 'end' : 'middle';
    out.push(`<text class="fig-axis" x="${f(xx)}" y="${H - 6}" text-anchor="${anchor}">${h}時</text>`);
  }
  // 横の目盛り：高度
  const ticks = [0, 30, 60, 90].filter((a) => a <= max);
  if (min <= -18) ticks.push(-18);
  for (const a of ticks) {
    out.push(`<text class="fig-axis" x="${PAD.l - 4}" y="${f(y(a))}" text-anchor="end" dominant-baseline="central">${a}°</text>`);
    if (a !== 0) out.push(`<line class="fig-grid is-faint" x1="${x0}" y1="${f(y(a))}" x2="${x1}" y2="${f(y(a))}"/>`);
  }

  // 補助線（日の出・日の入りなど）
  for (const m of markers) {
    if (!m.time || m.time < start || m.time > end) continue;
    const xx = x(m.time);
    out.push(`<line class="fig-marker" x1="${f(xx)}" y1="${PAD.t}" x2="${f(xx)}" y2="${H - PAD.b}"/>`);
  }

  // 地平線
  const yh = y(0);
  out.push(`<line class="fig-horizon" x1="${x0}" y1="${f(yh)}" x2="${x1}" y2="${f(yh)}"/>`);

  // 高度の線：地平線より上は太く、下は細く
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${f(x(p.time))} ${f(y(p.altitude))}`).join('');
  out.push(`<clipPath id="${id}-up"><rect x="0" y="0" width="${W}" height="${f(yh)}"/></clipPath>`);
  out.push(`<clipPath id="${id}-down"><rect x="0" y="${f(yh)}" width="${W}" height="${f(H - yh)}"/></clipPath>`);
  out.push(`<path class="fig-curve is-below ${lineClass}" d="${d}" clip-path="url(#${id}-down)"/>`);
  out.push(`<path class="fig-curve ${lineClass}" d="${d}" clip-path="url(#${id}-up)"/>`);

  // いまの時刻の印
  if (now && now >= start && now <= end && points.length > 1) {
    const i = Math.min(points.length - 2, Math.max(0, Math.floor(((now - start) / span) * (points.length - 1))));
    const a = points[i];
    const b = points[i + 1];
    const k = (now - a.time) / (b.time - a.time || 1);
    const alt = a.altitude + (b.altitude - a.altitude) * k;
    const xx = x(now);
    out.push(`<line class="fig-now" x1="${f(xx)}" y1="${PAD.t}" x2="${f(xx)}" y2="${H - PAD.b}"/>`);
    out.push(`<circle class="fig-dot ${lineClass}${alt < 0 ? ' is-below' : ''}" cx="${f(xx)}" cy="${f(y(alt))}" r="5"/>`);
  }

  out.push(`<rect class="fig-frame" x="${x0}" y="${PAD.t}" width="${x1 - x0}" height="${H - PAD.t - PAD.b}"/>`);

  return `<svg class="fig-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}">${out.join('')}</svg>`;
}

// 縦軸の上限：最高高度に余白をとり、15°刻みで 30°〜90° に収める
export function chartMax(points) {
  const top = Math.max(...points.map((p) => p.altitude));
  return Math.min(90, Math.max(30, Math.ceil((top + 8) / 15) * 15));
}
