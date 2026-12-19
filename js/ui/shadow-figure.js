// 影の長さの図（自作 SVG）：建物を横から見て、太陽の光が屋上の角をかすめて地面に届くところまでを描きます。
// 「高さ 10m の建物の影が何 m 伸びるか」を、太陽の高さの角度と一緒に見せます。色は css/figures.css の --bd-…。
//
//   shadowFigureSvg({ altitude, heightM, lengthM, dirLabel })
//     altitude … 太陽の見かけの高さ（度）。0 以下や null なら「日が出ていない」図
//     heightM  … 図の建物の高さ（m）
//     lengthM  … その建物の影の長さ（m）。null なら影なし
//     dirLabel … 影の伸びる向き（「北東」など）

const f = (n) => n.toFixed(1);
const W = 340;
const H = 128;
const G = 98; // 地面の線の高さ
const BX = 64; // 建物の左端
const BW = 30; // 建物の幅
const PPM = 4.4; // 1m あたりの px
const MAX_X = W - 12;

export function shadowFigureSvg({ altitude, heightM = 10, lengthM = null, dirLabel = '' }) {
  const bh = heightM * PPM;
  const top = G - bh;
  const corner = BX + BW;
  const out = [];
  out.push(`<rect class="bd-fig-sky" x="0" y="0" width="${W}" height="${G}"/>`);
  out.push(`<rect class="bd-fig-ground" x="0" y="${G}" width="${W}" height="${H - G}"/>`);

  const up = altitude != null && altitude > 0 && lengthM != null;
  if (up) {
    const rad = (altitude * Math.PI) / 180;
    const tip = corner + lengthM * PPM;
    const clipped = tip > MAX_X;
    const endX = Math.min(tip, MAX_X);
    // 影（地面の帯）
    out.push(`<rect class="bd-fig-shadow" x="${corner}" y="${G}" width="${f(endX - corner)}" height="6"/>`);
    if (clipped) out.push(`<path class="bd-fig-shadow-fade" d="M${f(endX - 10)} ${G}h10v6h-10z"/>`);
    // 光の線：太陽 → 屋上の角 → 影の先
    const back = Math.min(90, (top - 14) / Math.max(0.05, Math.sin(rad)));
    const sx = corner - Math.cos(rad) * back;
    const sy = top - Math.sin(rad) * back;
    const ey = clipped ? G - (tip - MAX_X) * Math.tan(rad) : G;
    out.push(`<line class="bd-fig-ray" x1="${f(sx)}" y1="${f(sy)}" x2="${f(endX)}" y2="${f(ey)}"/>`);
    out.push(`<circle class="bd-fig-sun" cx="${f(sx)}" cy="${f(sy)}" r="7"/>`);
    // 高さの角度（影の先で、地面と光の線のあいだ）
    if (!clipped && lengthM * PPM > 30) {
      const r = 24;
      const ax = tip - r;
      const bx2 = tip - Math.cos(rad) * r;
      const by2 = G - Math.sin(rad) * r;
      out.push(`<path class="bd-fig-arc" d="M${f(ax)} ${G} A${r} ${r} 0 0 1 ${f(bx2)} ${f(by2)}"/>`);
      out.push(`<text class="bd-fig-label" x="${f(tip - r - 4)}" y="${G - 6}" text-anchor="end">${altitude.toFixed(1)}°</text>`);
    } else {
      out.push(`<text class="bd-fig-label" x="${f(sx + 12)}" y="${f(sy + 4)}">太陽の高さ ${altitude.toFixed(1)}°</text>`);
    }
    const len = lengthM >= 100 ? Math.round(lengthM) : lengthM.toFixed(1);
    const lx = clipped ? MAX_X : Math.max(corner + 40, Math.min(MAX_X, (corner + tip) / 2));
    out.push(
      `<text class="bd-fig-label is-strong" x="${f(lx)}" y="${H - 4}" text-anchor="${clipped ? 'end' : 'middle'}">影 ${len}m${dirLabel ? `（${dirLabel}へ）` : ''}${clipped ? ' →' : ''}</text>`,
    );
  } else {
    out.push(`<text class="bd-fig-label" x="${W / 2 + 30}" y="${G / 2 + 4}" text-anchor="middle">日が出ていないので、影はありません</text>`);
  }

  // 建物（窓つき）と高さの目盛り
  out.push(`<rect class="bd-fig-bldg" x="${BX}" y="${f(top)}" width="${BW}" height="${f(bh)}"/>`);
  for (let y = top + 7; y < G - 8; y += 9) {
    out.push(`<path class="bd-fig-win" d="M${BX + 7} ${f(y)}h5M${BX + 18} ${f(y)}h5"/>`);
  }
  out.push(`<path class="bd-fig-dim" d="M${BX - 10} ${f(top)}v${f(bh)}M${BX - 14} ${f(top)}h8M${BX - 14} ${G}h8"/>`);
  out.push(`<text class="bd-fig-label" x="${BX - 16}" y="${f(top + bh / 2 + 4)}" text-anchor="end">${heightM}m</text>`);
  out.push(`<line class="bd-fig-groundline" x1="0" y1="${G}" x2="${W}" y2="${G}"/>`);

  const label = up ? `高さ${heightM}mの建物の影の長さ：${Math.round(lengthM)}m` : '日が出ていないので影はありません';
  return `<svg class="bd-fig-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${out.join('')}</svg>`;
}
