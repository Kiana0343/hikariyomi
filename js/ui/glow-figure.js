// 朝焼け・夕焼けの図（自作 SVG）。空を横から見た図で、計算の根拠をそのまま絵にします。色は css/figures.css の --gf-…。
//
//   glowFigureSvg({ result, event, directionLabel, title })
//     result … js/calc/glow.js の glowForEvent(...) の結果
//     event  … 'rise'（朝。太陽は右）か 'set'（夕。太陽は左）
//     midWeight … 近い地点の中層の雲を、光をさえぎる雲としてどれだけ数えるか（config.glow.pathMidWeight）
//
//   描くもの
//     - 地平線の下の太陽と、そこから撮影地の上空の雲へ向かう光
//     - 光の通り道（太陽の方角 250km・100km 先）の低い雲。厚いと光がそこで止まる（点線になる）
//     - 撮影地の上空の雲（高層・中層）。焼ける見込みが高いほど暖かい色
//     - 撮影地の低い雲
//     - 空の色（地平線近く）も、段階に合わせて変える

const f = (n) => n.toFixed(1);
let uid = 0;

const W = 340;
const H = 150;
const OBS_X = 255; // 撮影地
const SUN = { x: 12, y: 127, r: 9 };
const TARGET = { x: 262, y: 26 }; // 光が向かう先（撮影地の上空の高い雲）
const SLOTS = 6;
const ZONE = { high: 24, mid: 52, low: 92 };

// 地面の高さ：撮影地がいちばん高く、太陽の側へ行くほど下がる（地球の丸み）
const groundY = (x) => 112 + 0.000277 * (OBS_X - x) ** 2;
// 太陽から上空の雲へ向かう光の線の高さ
const rayY = (x) => SUN.y - 1 - ((x - SUN.x) * (SUN.y - 1 - TARGET.y)) / (TARGET.x - SUN.x);

function cirrus(x, y, cls) {
  return `<path class="gf-high ${cls}" d="M${f(x - 12)} ${f(y + 3)}q7 -7 16 -4t8 -3M${f(x - 8)} ${f(y + 8)}q6 -5 13 -3"/>`;
}
function altocumulus(x, y, cls) {
  return `<g class="gf-mid ${cls}"><ellipse cx="${f(x - 6)}" cy="${f(y + 3)}" rx="6" ry="4"/><ellipse cx="${f(x + 2)}" cy="${f(y)}" rx="7" ry="5.2"/><ellipse cx="${f(x + 8)}" cy="${f(y + 4)}" rx="5" ry="3.4"/></g>`;
}
function lowCloud(x, y, scale, opacity) {
  const s = scale;
  return `<path class="gf-low" fill-opacity="${opacity.toFixed(2)}" d="M${f(x - 15 * s)} ${f(y + 8 * s)}h${f(30 * s)}a${f(6.5 * s)} ${f(6.5 * s)} 0 0 0 0-${f(13 * s)}a${f(9 * s)} ${f(9 * s)} 0 0 0-${f(16.5 * s)}-${f(2.2 * s)}a${f(7.5 * s)} ${f(7.5 * s)} 0 0 0-${f(13.5 * s)} ${f(15.2 * s)}z"/>`;
}

const ORDER = [2, 4, 0, 5, 1, 3];
const slotsFor = (pct) => ORDER.slice(0, Math.max(0, Math.min(SLOTS, Math.round(((pct ?? 0) / 100) * SLOTS)))).sort((a, b) => a - b);

export function glowFigureSvg({ result, event, directionLabel = '', midWeight = 0.5, title = '朝焼け・夕焼けの図' }) {
  const id = `gf-${++uid}`;
  const mirror = event === 'rise';
  const X = (x) => (mirror ? W - x : x);
  const level = result?.level?.key ?? 'poor';
  const out = [];

  // 空（上は紺、地平線近くは段階に合わせた色）
  out.push(
    `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="gf-sky-top"/><stop offset="0.55" class="gf-sky-mid"/><stop offset="1" class="gf-sky-low gf-sky-low--${level}"/></linearGradient></defs>`,
  );
  out.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="4" fill="url(#${id})"/>`);

  // 地面と太陽（太陽は地平線の下に半分隠れる）
  const pts = [];
  for (let x = 0; x <= W; x += 10) pts.push(`${f(X(x))} ${f(groundY(x))}`);
  out.push(`<circle class="gf-sun" cx="${f(X(SUN.x))}" cy="${SUN.y}" r="${SUN.r}"/>`);
  out.push(`<path class="gf-ground" d="M${pts.join('L')}L${X(W)} ${H}L${X(0)} ${H}z"/>`);

  // 光の通り道の低い雲と、光の線
  const path = result?.path ?? [];
  const xs = { far: 70, near: 140 };
  const maxKm = Math.max(...path.map((p) => p.km), 0);
  let stopX = null; // 光が止まる位置（雲が厚い地点）
  for (const p of path) {
    const px = p.km === maxKm ? xs.far : xs.near;
    const v = p.low ?? 0;
    if (v >= 10) out.push(lowCloud(X(px), groundY(px) - 18, 0.6 + (0.8 * v) / 100, 0.35 + (0.65 * v) / 100));
    if (p.km !== maxKm && (p.mid ?? 0) >= 10) out.push(altocumulus(X(px), rayY(px) - 2, 'gf-dim'));
    out.push(`<text class="gf-km" x="${f(X(px))}" y="${f(groundY(px) + 12)}" text-anchor="middle">${p.km}km 先</text>`);
    out.push(`<text class="gf-pct" x="${f(X(px))}" y="${f(groundY(px) - 30)}" text-anchor="middle">${p.low == null ? '' : `${Math.round(p.low)}%`}</text>`);
    const blockHere = Math.max(v, p.km !== maxKm ? (p.mid ?? 0) * midWeight : 0);
    if (blockHere > 50 && (stopX == null || px < stopX)) stopX = px;
  }
  const rayEnd = stopX ?? TARGET.x;
  out.push(`<line class="gf-ray" x1="${f(X(SUN.x + 6))}" y1="${f(rayY(SUN.x + 6))}" x2="${f(X(rayEnd))}" y2="${f(rayY(rayEnd))}"/>`);
  if (stopX != null) {
    out.push(`<line class="gf-ray is-blocked" x1="${f(X(stopX))}" y1="${f(rayY(stopX))}" x2="${f(X(TARGET.x))}" y2="${f(rayY(TARGET.x))}"/>`);
  }

  // 撮影地の上空の雲（焼ける見込みに合わせた色）
  const lit = stopX == null && (level === 'high' || level === 'good') ? 'gf-lit' : level === 'fair' ? 'gf-warm' : 'gf-dim';
  const x0 = 192;
  const x1 = 334;
  const slotW = (x1 - x0) / SLOTS;
  const site = result?.site ?? {};
  for (const s of slotsFor(site.cloud_cover_high)) out.push(cirrus(X(x0 + slotW * (s + 0.5)), ZONE.high + ((s * 5) % 4) - 2, lit));
  for (const s of slotsFor(site.cloud_cover_mid)) out.push(altocumulus(X(x0 + slotW * (s + 0.5)), ZONE.mid + ((s * 7) % 5) - 2, lit));
  for (const s of slotsFor(site.cloud_cover_low)) {
    const cx = x0 + slotW * (s + 0.5);
    out.push(lowCloud(X(cx), ZONE.low + ((s * 3) % 4) - 2, 0.75, 0.95));
  }

  // 撮影地のしるし（三脚とカメラ）
  const gy = groundY(OBS_X);
  const ox = X(OBS_X);
  out.push(`<path class="gf-tripod" d="M${ox} ${f(gy - 1)}l-5 10M${ox} ${f(gy - 1)}l5 10M${ox} ${f(gy - 1)}v10"/><rect class="gf-camera" x="${ox - 5}" y="${f(gy - 6)}" width="10" height="6" rx="1.2"/>`);
  out.push(`<text class="gf-km" x="${ox}" y="${f(gy + 22)}" text-anchor="middle">撮影地</text>`);

  // 方角の札
  if (directionLabel) {
    out.push(`<text class="gf-dir" x="${mirror ? W - 6 : 6}" y="13" text-anchor="${mirror ? 'end' : 'start'}">${directionLabel}</text>`);
  }

  return `<svg class="gf-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}">${out.join('')}</svg>`;
}
