// 天気のアイコン（自作 SVG、32×32 の枠）。
//   weatherIconSvg('rain', { size: 40, night: false, title: '雨' })
// 種類の名前は js/calc/weather.js の weatherKind() が返す key と同じです。
// 色は css/figures.css の --wx-… で決めます（ダークモードでも見えるように）。

// 雲の形（右下が平ら）。dx, dy でずらし、s で大きさを変える
function cloud(cls, dx = 0, dy = 0, s = 1) {
  return `<path class="${cls}" transform="translate(${dx} ${dy}) scale(${s})" d="M8.5 25H23a5 5 0 0 0 .4-9.98A7 7 0 0 0 10 14.2a5.4 5.4 0 0 0-1.5 10.8z"/>`;
}

// 太陽（光の筋つき）
function sun(cx, cy, r) {
  const rays = [];
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const c = Math.cos(a);
    const s = Math.sin(a);
    rays.push(`M${(cx + c * (r + 2)).toFixed(1)} ${(cy + s * (r + 2)).toFixed(1)}L${(cx + c * (r + 4.2)).toFixed(1)} ${(cy + s * (r + 4.2)).toFixed(1)}`);
  }
  return `<path class="wx-ray" d="${rays.join('')}"/><circle class="wx-sun" cx="${cx}" cy="${cy}" r="${r}"/>`;
}

// 月（三日月）
function moon(cx, cy, r) {
  return `<path class="wx-moon" d="M${cx + r * 0.35} ${cy - r}A${r} ${r} 0 1 0 ${cx + r} ${cy + r * 0.35}A${r * 0.78} ${r * 0.78} 0 0 1 ${cx + r * 0.35} ${cy - r}z"/>`;
}

// 雨粒（斜めの短い線）
function drops(xs, y, len = 3.4) {
  return `<path class="wx-rain" d="${xs.map((x) => `M${x} ${y}l-1.2 ${len}`).join('')}"/>`;
}

// 雪（小さな＊）
function flakes(points) {
  return `<path class="wx-snow" d="${points
    .map(([x, y]) => `M${x - 1.8} ${y}h3.6M${x - 0.9} ${y - 1.6}l1.8 3.2M${x + 0.9} ${y - 1.6}l-1.8 3.2`)
    .join('')}"/>`;
}

const DRAW = {
  clear: (night) => (night ? moon(15, 15, 8) : sun(16, 16, 6.5)),
  'mostly-clear': (night) => `${night ? moon(13, 12, 6.5) : sun(13, 12, 5.2)}${cloud('wx-cloud', 6, 4, 0.7)}`,
  partly: (night) => `${night ? moon(11, 10, 6) : sun(11, 10, 5)}${cloud('wx-cloud', 2, 2, 0.95)}`,
  overcast: () => `${cloud('wx-cloud-back', -5, -6, 0.9)}${cloud('wx-cloud', 1, 0, 1)}`,
  fog: () => `${cloud('wx-cloud-back', 0, -5, 0.9)}<path class="wx-fog" d="M5 22h22M7 25.5h18M9 29h14"/>`,
  drizzle: () => `${cloud('wx-cloud', 0, -4, 1)}<path class="wx-drizzle" d="M11 25.5v.1M16 27v.1M21 25.5v.1M13.5 29.5v.1M18.5 29.5v.1"/>`,
  rain: () => `${cloud('wx-cloud', 0, -5, 1)}${drops([12, 17, 22], 23.5)}`,
  'heavy-rain': () => `${cloud('wx-cloud-dark', 0, -6, 1)}${drops([10, 14, 18, 22, 26], 22, 4.4)}${drops([12, 16, 20, 24], 27.5, 3)}`,
  freezing: () => `${cloud('wx-cloud', 0, -5, 1)}${drops([12, 22], 23.5)}${flakes([[17, 26.5]])}`,
  snow: () => `${cloud('wx-cloud', 0, -5, 1)}${flakes([[11, 25], [17, 27.5], [23, 25]])}`,
  thunder: () => `${cloud('wx-cloud-dark', 0, -6, 1)}<path class="wx-bolt" d="M17.5 19 13 25.5h3.6L14.5 31l6-7.5h-3.8l2.2-4.5z"/>${drops([10, 25], 22)}`,
  unknown: () => `${cloud('wx-cloud-back', 0, -2, 1)}<text class="wx-q" x="16" y="22" text-anchor="middle">?</text>`,
};

export function weatherIconSvg(key, { size = 32, night = false, title = '' } = {}) {
  const body = (DRAW[key] ?? DRAW.unknown)(night);
  const label = title ? `role="img" aria-label="${title}"` : 'aria-hidden="true"';
  return `<svg class="wx-icon" width="${size}" height="${size}" viewBox="0 0 32 32" ${label}>${body}</svg>`;
}

// 風の矢印（風が吹いていく向きを指す）。fromDeg は風が吹いてくる向き（北=0°）
export function windArrowSvg(fromDeg, { size = 20, title = '' } = {}) {
  if (fromDeg == null) return '';
  const toward = (fromDeg + 180) % 360;
  const label = title ? `role="img" aria-label="${title}"` : 'aria-hidden="true"';
  return `<svg class="wx-wind" width="${size}" height="${size}" viewBox="0 0 24 24" ${label}><g transform="rotate(${toward.toFixed(0)} 12 12)"><path class="wx-wind__shaft" d="M12 20V6"/><path class="wx-wind__head" d="M12 3.2 16.6 9.4H7.4z"/></g></svg>`;
}
