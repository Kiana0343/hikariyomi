// 「撮影地と被写体のあいだの地形の断面」の図（自作 SVG）。撮影地と被写体パネルが使います。色は css/figures.css の --sl-…。
//
//   sectionFigureSvg({ result, width, height, title })
//     result … js/calc/sightline.js の sightSection(...) の結果
//     → { svg（文字列）, stretch（縦を横の何倍に伸ばしたか）, hasWater（海を描いたか） }
//
//   左が撮影地、右が被写体。横は距離（km）、縦は標高（m）。
//   地球の丸みは「2点のあいだが盛り上がる」形で入れています（両端は本当の標高のまま）。
//   こうすると、目から見た見通しの線がまっすぐに描けます（光の曲がりの分も入れた見かけの丸み）。
//     - 地形：撮影地から見える地面は濃い線、手前の地形に隠れる地面は薄い点線。海（標高データなし）は青
//     - 見通しの線：目 → 被写体の頂上（見えれば金色の実線、見えなければ赤い点線）
//     - ぎりぎりの線：目 → さえぎる地形の頂 → 被写体の位置（これより上が見える）
//     - 海面：地球の丸みの盛り上がりが分かるときだけ、点線で描く

const f = (n) => n.toFixed(1);

// 目盛りの間隔（1・2・5 × 10^n から、range を count 前後に分けるもの）
function niceStep(range, count) {
  const raw = range / count;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

const kmText = (m) => (m < 1 ? '0' : m >= 10000 ? `${Math.round(m / 1000)}` : m >= 1000 ? `${(m / 1000).toFixed(m % 1000 ? 1 : 0)}` : `${(m / 1000).toFixed(1)}`);

export function sectionFigureSvg({ result, width = 340, height = 200, minSpanM = 60, title = '撮影地と被写体のあいだの地形の断面' }) {
  const W = width;
  const H = height;
  const L = 40; // 左の目盛りの幅
  const R = 12;
  const T = 16;
  const B = H - 22; // 下の距離の目盛り
  const { samples, distanceM: D, eyeZ, toZ, topZ, block, visibleFromZ, state, runs } = result;
  const n = samples.d.length;
  const yOf = (i) => samples.z[i] + result.bulge(samples.d[i]); // 丸みを足した高さ

  // 縦の範囲
  let lo = Math.min(0, eyeZ, toZ);
  let hi = Math.max(eyeZ, topZ);
  for (let i = 0; i < n; i++) {
    const v = yOf(i);
    if (v > hi) hi = v;
    if (v < lo) lo = v;
  }
  if (state !== 'full' && Number.isFinite(visibleFromZ)) hi = Math.max(hi, Math.min(visibleFromZ, topZ + (topZ - lo) * 0.6));
  const span = Math.max(minSpanM, hi - lo);
  hi += span * 0.14;
  lo -= span * 0.04;
  const x = (d) => L + (d / D) * (W - L - R);
  const y = (v) => B - ((v - lo) / (hi - lo)) * (B - T);
  const clampY = (v) => Math.max(T - 4, Math.min(B, y(v)));
  const stretch = (B - T) / (hi - lo) / ((W - L - R) / D);

  // 横の画素ごとに、いちばん高い点だけを残す（山の頂が欠けないように）
  const cols = Math.ceil(W - L - R) * 2;
  const pick = [];
  {
    let col = -1;
    let best = -1;
    for (let i = 0; i < n; i++) {
      const c = Math.min(cols - 1, Math.floor((samples.d[i] / D) * cols));
      if (c !== col) {
        if (best >= 0) pick.push(best);
        col = c;
        best = i;
      } else if (yOf(i) > yOf(best)) best = i;
    }
    if (best >= 0) pick.push(best);
    if (pick[0] !== 0) pick.unshift(0);
    if (pick[pick.length - 1] !== n - 1) pick.push(n - 1);
  }
  const pt = (i) => `${f(x(samples.d[i]))} ${f(clampY(yOf(i)))}`;

  const out = [];
  out.push(`<rect class="sl-sky" x="0" y="0" width="${W}" height="${H}" rx="4"/>`);

  // 高さの目盛り
  const ys = niceStep(hi - lo, 4);
  for (let v = Math.ceil(lo / ys) * ys; v <= hi; v += ys) {
    out.push(`<line class="sl-grid" x1="${L}" y1="${f(y(v))}" x2="${W - R}" y2="${f(y(v))}"/>`);
  }
  // 距離の目盛り
  const xs = niceStep(D, 4);
  for (let d = 0; d <= D + 1; d += xs) {
    out.push(`<line class="sl-grid" x1="${f(x(d))}" y1="${T}" x2="${f(x(d))}" y2="${B}"/>`);
  }

  // 海面（地球の丸みで盛り上がる）。盛り上がりが 2px 以上あるときだけ
  const bulgeMid = result.bulge(D / 2);
  if (y(0) - y(bulgeMid) >= 2 && y(0) <= B) {
    const sea = [];
    for (let k = 0; k <= 40; k++) {
      const d = (D * k) / 40;
      sea.push(`${f(x(d))} ${f(clampY(result.bulge(d)))}`);
    }
    out.push(`<path class="sl-sea" d="M${sea.join('L')}"/>`);
  }

  // 地形（塗り）
  out.push(`<path class="sl-land" d="M${f(x(0))} ${B}L${pick.map(pt).join('L')}L${f(x(D))} ${B}Z"/>`);
  // 海（標高データなし・海面の高さの所）は青く塗り直す
  let hasWater = false;
  {
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        const a = samples.d[run[0]];
        const b = samples.d[run[run.length - 1]];
        out.push(`<path class="sl-water" d="M${f(x(a))} ${B}L${run.map(pt).join('L')}L${f(x(b))} ${B}Z"/>`);
        hasWater = true;
      }
      run = [];
    };
    for (const i of pick) {
      if (samples.z[i] <= 0.5) run.push(i);
      else flush();
    }
    flush();
  }
  // 地形の線：見える所と隠れる所
  for (const r of runs) {
    const idx = pick.filter((i) => i >= r.fromIndex && i <= r.toIndex);
    if (idx[0] !== r.fromIndex) idx.unshift(r.fromIndex);
    if (idx[idx.length - 1] !== r.toIndex) idx.push(r.toIndex);
    if (idx.length < 2) continue;
    out.push(`<path class="sl-ground${r.visible ? '' : ' is-hidden'}" d="M${idx.map(pt).join('L')}"/>`);
  }

  // ぎりぎりの線（目 → さえぎる地形 → 被写体の位置）
  const eye = { x: x(0), y: y(eyeZ) };
  if (block && state !== 'full') {
    out.push(`<line class="sl-limit" x1="${f(eye.x)}" y1="${f(eye.y)}" x2="${f(x(D))}" y2="${f(clampY(visibleFromZ))}"/>`);
  }
  // 見通しの線（目 → 被写体の頂上）
  out.push(`<line class="sl-sight${state === 'hidden' ? ' is-hidden' : ''}" x1="${f(eye.x)}" y1="${f(eye.y)}" x2="${f(x(D))}" y2="${f(clampY(topZ))}"/>`);

  // 被写体（高さがあれば柱、なければ旗）。隠れる部分は赤
  const tx = x(D);
  if (topZ - toZ > 0.5) {
    const cut = Math.min(topZ, Math.max(toZ, visibleFromZ));
    if (cut > toZ) out.push(`<line class="sl-target is-hidden" x1="${f(tx)}" y1="${f(clampY(toZ))}" x2="${f(tx)}" y2="${f(clampY(cut))}"/>`);
    if (topZ > cut) out.push(`<line class="sl-target" x1="${f(tx)}" y1="${f(clampY(cut))}" x2="${f(tx)}" y2="${f(clampY(topZ))}"/>`);
  }
  const ty = clampY(topZ);
  out.push(`<path class="sl-flag${state === 'hidden' ? ' is-hidden' : ''}" d="M${f(tx)} ${f(ty)}v-12l-8 3.5 8 3.5"/>`);
  out.push(`<circle class="sl-target-dot${state === 'hidden' ? ' is-hidden' : ''}" cx="${f(tx)}" cy="${f(ty)}" r="3"/>`);

  // さえぎる地形
  if (block && state !== 'full') {
    const bx = x(block.d);
    const by = clampY(block.z + result.bulge(block.d));
    out.push(`<circle class="sl-block" cx="${f(bx)}" cy="${f(by)}" r="3.2"/>`);
  }

  // 撮影地（目）
  out.push(`<circle class="sl-eye" cx="${f(eye.x)}" cy="${f(eye.y)}" r="3.4"/>`);

  // 文字（最後に描いて、地形に隠れないように）
  for (let v = Math.ceil(lo / ys) * ys; v <= hi; v += ys) {
    if (y(v) < T + 4 || y(v) > B - 2) continue;
    out.push(`<text class="sl-axis" x="${L - 4}" y="${f(y(v) + 3)}" text-anchor="end">${(Math.round(v) || 0).toLocaleString('ja-JP')}</text>`);
  }
  for (let d = 0; d <= D + 1; d += xs) {
    const lx = x(d);
    if (lx > W - R - 18 && d > 0 && d < D - 1) continue;
    out.push(`<text class="sl-axis" x="${f(lx)}" y="${B + 12}" text-anchor="middle">${kmText(d)}</text>`);
  }
  out.push(`<text class="sl-axis" x="${W - R}" y="${B + 12}" text-anchor="end">km</text>`);
  out.push(`<text class="sl-axis" x="${L - 4}" y="${T - 5}" text-anchor="end">m</text>`);
  out.push(`<text class="sl-label" x="${f(eye.x + 6)}" y="${f(Math.min(B - 4, eye.y - 7))}">撮影地</text>`);
  out.push(`<text class="sl-label" x="${f(tx - 10)}" y="${f(Math.max(T + 8, ty - 15))}" text-anchor="end">被写体</text>`);

  const svg = `<svg class="sl-svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${title}"><title>${title}</title>${out.join('')}</svg>`;
  return { svg, stretch, hasWater };
}
