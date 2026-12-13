// 「空気の縦の断面」の図（自作 SVG）。霧・雲海パネルが使います。色は css/figures.css の --pf-…。
//
//   profileFigureSvg({ profile, layer, siteZ, groundZ, position, title })
//     profile  … js/calc/fog.js の profileAt(...) の結果 [{ z, t, rh, p }]（低い順）
//     layer    … layerOf(...) の結果（霧・雲の層。無ければ null）
//     siteZ    … 撮影地の標高（m）。分からなければ null
//     groundZ  … 天気の格子の平均の高さ（m）
//     position … seaAt(...).position（'above' なら雲海の上面を明るく描く）
//     satRH    … この湿度以上の点を「霧・雲の中」の色にする（config.fog.satRH）
//
//   左：山と撮影地（三脚）、霧・雲の層。右：高さごとの気温の線（逆転層は金色）と湿度の値。縦軸は海抜（m）

const f = (n) => n.toFixed(1);
let uid = 0;

const W = 340;
const H = 210;
const TOP = 10;
const BOTTOM = 184;
const LEFT_W = 150; // 左の「山と層」の幅
const CHART_X0 = 176;
const CHART_X1 = 300;
const RH_X = 336;

export function profileFigureSvg({ profile, layer, siteZ = null, groundZ = null, position = null, satRH = 95, title = '空気の縦の断面' }) {
  const id = `pf-${++uid}`;
  const out = [];
  if (!profile?.length) return '';
  const zs = [siteZ, groundZ, layer?.top, profile[0].z].filter((v) => v != null);
  const zMin = Math.max(-50, Math.floor((Math.min(...zs) - 150) / 100) * 100);
  const zMax = Math.min(3200, Math.ceil((Math.max(...zs, (layer?.top ?? 0) + 500, (siteZ ?? 0) + 400, zMin + 1200)) / 100) * 100);
  const y = (z) => BOTTOM - ((z - zMin) / (zMax - zMin)) * (BOTTOM - TOP);
  const inRange = profile.filter((q) => q.z <= zMax + 1);
  const ts = inRange.map((q) => q.t);
  const tMin = Math.floor(Math.min(...ts) - 1);
  const tMax = Math.ceil(Math.max(...ts) + 1);
  const x = (t) => CHART_X0 + ((t - tMin) / (tMax - tMin || 1)) * (CHART_X1 - CHART_X0);

  // 空
  out.push(`<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="pf-sky-top"/><stop offset="1" class="pf-sky-bottom"/></linearGradient></defs>`);
  out.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="4" fill="url(#${id})"/>`);

  // 高さの目盛り（500m ごと）
  for (let z = Math.ceil(zMin / 500) * 500; z <= zMax; z += 500) {
    out.push(`<line class="pf-grid" x1="0" y1="${f(y(z))}" x2="${W}" y2="${f(y(z))}"/>`);
  }

  // 霧・雲の層（全体に横に広げる）
  if (layer) {
    const yt = y(Math.min(layer.top, zMax));
    const yb = y(Math.max(layer.base, zMin));
    const cls = position === 'above' ? 'pf-layer is-sea' : 'pf-layer';
    out.push(`<rect class="${cls}" x="0" y="${f(yt)}" width="${W}" height="${f(Math.max(2, yb - yt))}"/>`);
    // 上面のもこもこ（雲海らしく）
    const bumps = [];
    for (let k = 0; k < LEFT_W + 40; k += 18) bumps.push(`M${k} ${f(yt + 1)}a9 5 0 0 1 18 0`);
    out.push(`<path class="${cls} pf-bumps" d="${bumps.join('')}"/>`);
  }

  // 山と撮影地（撮影地が格子の平均より高ければ山、低ければ谷として描く）
  const gz = groundZ ?? profile[0].z;
  const sz = siteZ ?? gz;
  const peakX = 62;
  const g = y(Math.max(zMin, gz));
  const s = y(Math.max(zMin, sz));
  const ridge = sz >= gz
    ? `M0 ${f(g + 8)}L${peakX - 40} ${f((g + s) / 2 + 6)}L${peakX - 10} ${f(s + 3)}L${peakX} ${f(s)}L${peakX + 14} ${f(s + 5)}L${peakX + 48} ${f((g + s) / 2 + 10)}L${LEFT_W} ${f(g)}`
    : `M0 ${f(g - 6)}L${peakX - 30} ${f(g)}L${peakX} ${f(s)}L${peakX + 34} ${f(g)}L${LEFT_W} ${f(g - 4)}`;
  out.push(`<path class="pf-ground" d="${ridge}L${W} ${f(g)}L${W} ${H}L0 ${H}z"/>`);
  if (siteZ != null) {
    out.push(`<path class="pf-tripod" d="M${peakX} ${f(s - 1)}l-4 -9M${peakX} ${f(s - 1)}l4 -9M${peakX} ${f(s - 1)}v-9"/><rect class="pf-camera" x="${peakX - 4.5}" y="${f(s - 15)}" width="9" height="6" rx="1.2"/>`);
    out.push(`<text class="pf-site" x="${peakX + 10}" y="${f(s - 12)}">撮影地 ${Math.round(siteZ)}m</text>`);
  }
  // 文字は地面より後に描く（山に隠れないように）。上面の札は左端に、撮影地の札と近いときは線の下側に
  let ly = null;
  if (layer) {
    const yt = y(Math.min(layer.top, zMax));
    ly = layer.tooThick ? Math.max(TOP + 10, yt + 12) : yt - 4;
    if (siteZ != null && Math.abs(ly - (s - 12)) < 14) ly = yt + 13;
    out.push(`<text class="pf-layer-label" x="4" y="${f(ly)}">${layer.tooThick ? '雲が厚く上まで続く' : `上面 約${Math.round(layer.top)}m`}</text>`);
  }
  for (let z = Math.ceil(zMin / 500) * 500; z <= zMax; z += 500) {
    const ay = y(z) - 2;
    if (ay < y(gz) - 8 && (ly == null || Math.abs(ay - ly) >= 12)) out.push(`<text class="pf-axis pf-axis--left" x="4" y="${f(ay)}">${z}m</text>`);
  }
  out.push(`<text class="pf-ground-label" x="${W - 4}" y="${f(Math.min(H - 4, g + 12))}" text-anchor="end">格子の平均の高さ ${Math.round(gz)}m</text>`);

  // 気温の線（逆転層＝上ほど暖かい区間は金色）
  for (let k = 0; k + 1 < inRange.length; k++) {
    const a = inRange[k];
    const b = inRange[k + 1];
    const inv = b.t > a.t;
    out.push(`<line class="pf-temp${inv ? ' is-inv' : ''}" x1="${f(x(a.t))}" y1="${f(y(a.z))}" x2="${f(x(b.t))}" y2="${f(y(b.z))}"/>`);
  }
  let lastRhY = Infinity;
  for (const q of inRange) {
    out.push(`<circle class="pf-dot${q.rh >= satRH ? ' is-sat' : ''}" cx="${f(x(q.t))}" cy="${f(y(q.z))}" r="2.6"/>`);
    // 湿度の値（近すぎて重なるときは、下の方を省く）
    if (lastRhY - y(q.z) >= 11 || lastRhY === Infinity) {
      out.push(`<text class="pf-rh${q.rh >= satRH ? ' is-sat' : ''}" x="${RH_X}" y="${f(y(q.z) + 3.5)}" text-anchor="end">${Math.round(q.rh)}%</text>`);
      lastRhY = y(q.z);
    }
  }
  out.push(`<text class="pf-axis pf-axis--bottom" x="${CHART_X0}" y="${H - 6}">${tMin}℃</text>`);
  out.push(`<text class="pf-axis pf-axis--bottom" x="${CHART_X1}" y="${H - 6}" text-anchor="end">${tMax}℃</text>`);
  out.push(`<text class="pf-axis pf-axis--bottom" x="${(CHART_X0 + CHART_X1) / 2}" y="${H - 6}" text-anchor="middle">気温</text>`);
  out.push(`<text class="pf-axis pf-axis--bottom" x="${RH_X}" y="${H - 6}" text-anchor="end">湿度</text>`);

  return `<svg class="pf-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}">${out.join('')}</svg>`;
}
