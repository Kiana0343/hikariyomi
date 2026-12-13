// 方位のコンパス図（SVG）。北が上で、方位角（北=0°、東回り）の線や弧を描きます。
// 色は css/figures.css のクラス（.fig-sun など）で決めます。
//
// compassSvg({
//   arc:   { from: 118, to: 242, className: 'fig-sun' },   // 出から入りまで、南回りの弧（省略可）
//   lines: [{ azimuth: 118, className: 'fig-sun', dashed: true, label: '出' }], // 中心からの線
//   pointer: { azimuth: 200, className: 'fig-sun', below: false },             // いまの向き（矢印）
//   title: '太陽の方位',
// })

const C = 60; // 中心
const R = 44; // 円の半径

function pt(azimuth, r) {
  const a = (azimuth * Math.PI) / 180;
  return [C + r * Math.sin(a), C - r * Math.cos(a)];
}
const f = (n) => n.toFixed(2);

function arcPath(from, to, r) {
  const sweep = (((to - from) % 360) + 360) % 360; // 時計回り（東→南→西）の角度
  const [x1, y1] = pt(from, r);
  const [x2, y2] = pt(to, r);
  return `M${f(x1)} ${f(y1)}A${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${f(x2)} ${f(y2)}`;
}

export function compassSvg({ arc, lines = [], pointer, title = '方位' } = {}) {
  const parts = [];

  // 目盛り：15°ごと、東西南北は長く
  for (let a = 0; a < 360; a += 15) {
    const major = a % 90 === 0;
    const [x1, y1] = pt(a, R);
    const [x2, y2] = pt(a, R - (major ? 7 : 3.5));
    parts.push(`<line class="fig-tick${major ? ' is-major' : ''}" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/>`);
  }
  parts.unshift(`<circle class="fig-ring" cx="${C}" cy="${C}" r="${R}"/>`);

  // 東西南北の文字
  const labels = [['北', 0], ['東', 90], ['南', 180], ['西', 270]];
  for (const [text, a] of labels) {
    const [x, y] = pt(a, R + 9);
    parts.push(`<text class="fig-label${a === 0 ? ' is-north' : ''}" x="${f(x)}" y="${f(y)}" text-anchor="middle" dominant-baseline="central">${text}</text>`);
  }

  if (arc && Number.isFinite(arc.from) && Number.isFinite(arc.to)) {
    parts.push(`<path class="fig-arc ${arc.className ?? ''}" d="${arcPath(arc.from, arc.to, R)}"/>`);
  }

  for (const l of lines) {
    if (!Number.isFinite(l.azimuth)) continue;
    const [x, y] = pt(l.azimuth, R);
    parts.push(`<line class="fig-ray ${l.className ?? ''}${l.dashed ? ' is-dashed' : ''}" x1="${C}" y1="${C}" x2="${f(x)}" y2="${f(y)}"/>`);
    if (l.label) {
      const [lx, ly] = pt(l.azimuth, R - 13);
      parts.push(`<text class="fig-small" x="${f(lx)}" y="${f(ly)}" text-anchor="middle" dominant-baseline="central">${l.label}</text>`);
    }
  }

  if (pointer && Number.isFinite(pointer.azimuth)) {
    const [x, y] = pt(pointer.azimuth, R - 2);
    const cls = `fig-pointer ${pointer.className ?? ''}${pointer.below ? ' is-below' : ''}`;
    parts.push(`<line class="${cls}" x1="${C}" y1="${C}" x2="${f(x)}" y2="${f(y)}"/>`);
    parts.push(`<circle class="${cls} is-head" cx="${f(x)}" cy="${f(y)}" r="5"/>`);
  }
  parts.push(`<circle class="fig-center" cx="${C}" cy="${C}" r="2.5"/>`);

  return `<svg class="fig-compass" viewBox="0 0 120 120" role="img" aria-label="${title}">${parts.join('')}</svg>`;
}
