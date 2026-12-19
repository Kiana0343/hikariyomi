// 太陽・月を地図に描くときの「描くものの一覧」を作る道具です。
// 太陽と光パネル・月パネルの両方から使い、できた一覧を ctx.overlays.set() に渡します。
// 線の色・太さは js/config.js の mapOverlay.styles（role の名前）で決まります。
//
// bodyOverlayItems({
//   tone: 'sun',                 // 'sun' または 'moon'（札の色分けに使う）
//   curve: [{ time, azimuth, altitude }], // 1日の位置の変化（js/calc の …AltitudeCurve の結果）
//   start: Date,                 // その日の 0時（1時間ごとの点の区切りに使う）
//   rise: { azimuth, label },    // 出の向きと札の文字（その日にないときは null）
//   set: { azimuth, label },     // 入りの向きと札の文字
//   now: { azimuth, altitude },  // 表示中の時刻の位置
//   iconHtml: '<svg…>',          // 表示中の位置に置く絵
//   labelGapPx: 26,              // 出・入りの札を、地平線の円からどれだけ外に置くか
//   labelShiftPx: -12,           // 札を線の左右どちらへずらすか（太陽と月で反対にして重なりを防ぐ）
//   hourLabelEvery: 3,           // 1時間ごとの点に、何時間おきに数字を付けるか
// })

const HOUR = 3600000;

export function bodyOverlayItems({ tone, curve, start, rise, set, now, iconHtml, labelGapPx = 26, labelShiftPx = 0, hourLabelEvery = 3 }) {
  const items = [
    { type: 'sky-path', role: `${tone}-path`, points: curve, key: 'path' },
    { type: 'sky-dots', role: `${tone}-hour`, points: hourly(curve, start, hourLabelEvery), tone, key: 'hours' },
  ];
  if (rise) items.push({ type: 'ray', role: `${tone}-riseset`, azimuth: rise.azimuth, label: rise.label, tone, labelGapPx, labelShiftPx, key: 'rise' });
  if (set) items.push({ type: 'ray', role: `${tone}-riseset`, azimuth: set.azimuth, label: set.label, tone, labelGapPx, labelShiftPx, key: 'set' });
  items.push({ type: 'ray', role: `${tone}-now`, azimuth: now.azimuth, dashed: now.altitude < 0, key: 'now' });
  items.push({ type: 'sky-icon', azimuth: now.azimuth, altitude: now.altitude, html: iconHtml, tone, key: 'icon' });
  return items;
}

// 1時間ちょうどの点だけを取り出し、every 時間おきに「時」の数字を付ける（0時と24時は出さない）
function hourly(curve, start, every) {
  const out = [];
  for (const p of curve) {
    const ms = p.time - start;
    if (ms <= 0 || ms >= 24 * HOUR || ms % HOUR !== 0) continue;
    const h = ms / HOUR;
    out.push({ azimuth: p.azimuth, altitude: p.altitude, label: h % every === 0 ? String(h) : null });
  }
  return out;
}

// 地図に置く太陽の印（自作 SVG）
export function sunIconSvg(size = 30) {
  const rays = [];
  for (let a = 0; a < 360; a += 45) {
    const r = (a * Math.PI) / 180;
    const p = (k) => [(16 + k * Math.sin(r)).toFixed(2), (16 - k * Math.cos(r)).toFixed(2)];
    const [x1, y1] = p(10);
    const [x2, y2] = p(14);
    rays.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`);
  }
  return `<svg class="ov-sun" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true">
    <g class="ov-sun__rays">${rays.join('')}</g>
    <circle class="ov-sun__disc" cx="16" cy="16" r="7"/>
  </svg>`;
}
