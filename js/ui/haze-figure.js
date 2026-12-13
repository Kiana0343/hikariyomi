// 「遠くの山の見え方」の図（自作 SVG）。霞み・空の抜けパネルが使います。色は css/figures.css の --hz-…。
//
//   hazeFigureSvg({ visKm, ridgesKm, dusty, title })
//     visKm    … 見通しの距離（km。js/calc/haze.js の visibilityFromAod）。null なら描かない
//     ridgesKm … 描く山並みの距離（近い順でなくてよい）。config.haze.ridgesKm
//     dusty    … 黄砂があるとき true（空を黄色っぽくする）
//
//   遠い山ほど空の色に溶けて薄くなる（大気遠近法）。山の濃さは「見通しの距離で 2% になる」コントラストから決め、
//   人の目の感じ方に近づけるため平方根をとって描きます。右に距離と見え方のことば。

import { ridgeContrast } from '../calc/haze.js';

const f = (n) => n.toFixed(1);
const W = 340;
const H = 132;
let uid = 0;

// 山並みの形（決まった波の重ね合わせ。毎回同じ形になる）
function ridgePath(baseY, amp, phase) {
  const pts = [];
  for (let x = 0; x <= W; x += 8) {
    const y = baseY - amp * (0.55 * Math.sin(x / 37 + phase) + 0.3 * Math.sin(x / 13 + phase * 2.3) + 0.15 * Math.sin(x / 7 + phase * 0.7) + 0.6);
    pts.push(`${x} ${f(y)}`);
  }
  return `M0 ${H}L${pts.join('L')}L${W} ${H}z`;
}

export function seeWord(c) {
  if (c >= 0.3) return 'くっきり';
  if (c >= 0.1) return '見える';
  if (c >= 0.02) return 'かすむ';
  return 'ほぼ見えない';
}

export function hazeFigureSvg({ visKm, ridgesKm, dusty = false, title = '遠くの山の見え方' }) {
  if (visKm == null) return '';
  const id = `hz-${++uid}`;
  const out = [];
  out.push(`<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="hz-sky-top"/><stop offset="1" class="hz-sky-low${dusty ? ' is-dust' : ''}"/></linearGradient></defs>`);
  out.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="4" fill="url(#${id})"/>`);
  // 遠い順に描く（近い山が手前）
  const sorted = [...ridgesKm].sort((a, b) => b - a);
  const n = sorted.length;
  const labels = []; // 文字は山をすべて描いてから（手前の山に隠れないように）
  sorted.forEach((d, k) => {
    const t = n === 1 ? 1 : k / (n - 1); // 0＝いちばん遠い、1＝いちばん近い
    const baseY = 62 + t * 46;
    const amp = 14 + t * 22;
    const c = ridgeContrast(d, visKm);
    const op = Math.sqrt(c);
    const cls = `hz-ridge${c < 0.02 ? ' is-gone' : ''}`;
    out.push(`<path class="${cls}" d="${ridgePath(baseY, amp, k * 1.9 + 0.4)}" fill-opacity="${Math.max(0.035, op).toFixed(3)}"/>`);
    const ly = baseY - amp * 0.2;
    labels.push(`<text class="hz-label" x="${W - 6}" y="${f(ly)}" text-anchor="end">${d}km ${seeWord(c)}</text>`);
  });
  out.push(...labels);
  return `<svg class="hz-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}">${out.join('')}</svg>`;
}
