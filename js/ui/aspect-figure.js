// 被写体の向きと光の図（自作 SVG）。色は css/figures.css の --as-…（光の種類ごと）。
//
//   aspectDialSvg({ subject, face, kinds, path, now, title })
//     方位のコンパスの上に、
//       - 被写体（面なら建物、線なら線路）とカメラの位置
//       - 正面の向きから見た 順光・斜光・サイド光・半逆光・逆光 の扇形
//       - その日の太陽の通り道（空を真上から見た図：中心ほど高い）と、表示中の時刻の太陽
//     を描きます。被写体パネルでは、この図を指でなぞると向きが決まります。
//       subject … { mode, az, side?, head? }（js/core/subject.js）。null なら扇形と被写体を描かない。
//                 線で head（列車の進行方向）があれば、線路の上に列車を描く
//       face    … 扇形とカメラを描く面 { az }（線のときは主に使う面：立ち位置の側、列車なら編成の向き）
//       kinds   … config.aspect.kinds
//       path    … [{ azimuth, altitude, label? }]（太陽の通り道。label を付けた点に数字）
//       now     … { azimuth, altitude }（表示中の時刻の太陽）
//
//   aspectYearSvg({ year, now, timeZone, title })
//     1年の早見表：縦に月（毎月 config.aspect.yearDay 日）、横に時刻。光の種類で塗ります。
//     マスには data-t（その時刻）が入っているので、押したらその日時へ移れます。

import { zonedParts } from '../core/time.js';

const f = (n) => n.toFixed(1);
const RAD = Math.PI / 180;

// ===== コンパスの図 =====
const VB = 220;
const C = VB / 2;
const R = 84;

function pt(az, r) {
  return [C + r * Math.sin(az * RAD), C - r * Math.cos(az * RAD)];
}

// 中心から方位 a1 → a2（時計回り）の扇形
function wedge(a1, a2, r) {
  const sweep = (((a2 - a1) % 360) + 360) % 360;
  const [x1, y1] = pt(a1, r);
  const [x2, y2] = pt(a2, r);
  return `M${C} ${C}L${f(x1)} ${f(y1)}A${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${f(x2)} ${f(y2)}Z`;
}

// 空の位置（方位・高さ）→ 図の座標。円のふちが地平線、中心が真上
function sky(az, alt) {
  return pt(az, (R * (90 - Math.max(0, Math.min(90, alt)))) / 90);
}

// カメラの絵（上を向いた形で描き、回して置く）。(x, y) はレンズの先
function cameraSvg(x, y, az, cls = '') {
  return `<g class="as-camera ${cls}" transform="rotate(${f(az + 180)} ${f(x)} ${f(y)})">
    <rect x="${f(x - 8)}" y="${f(y + 4)}" width="16" height="10" rx="2"/>
    <rect x="${f(x - 3.5)}" y="${f(y + 1)}" width="7" height="4" rx="1"/>
    <rect x="${f(x - 6)}" y="${f(y + 13)}" width="4" height="2" rx="0.5"/>
  </g>`;
}

export function aspectDialSvg({ subject = null, face = null, kinds = [], path = [], now = null, title = '被写体の向きと太陽' }) {
  const out = [];

  // 扇形（光の種類）。正面の向き F から左右に
  if (subject && face) {
    const F = face.az;
    let lo = 0;
    for (const k of kinds) {
      const hi = k.max;
      if (lo === 0) out.push(`<path class="as-w as-w--${k.key}" d="${wedge(F - hi, F + hi, R)}"/>`);
      else {
        out.push(`<path class="as-w as-w--${k.key}" d="${wedge(F + lo, F + hi, R)}"/>`);
        out.push(`<path class="as-w as-w--${k.key}" d="${wedge(F - hi, F - lo, R)}"/>`);
      }
      lo = hi;
    }
  }

  // 目盛りと東西南北
  out.push(`<circle class="fig-ring as-ring" cx="${C}" cy="${C}" r="${R}"/>`);
  for (let a = 0; a < 360; a += 15) {
    const major = a % 90 === 0;
    const [x1, y1] = pt(a, R);
    const [x2, y2] = pt(a, R - (major ? 8 : 4));
    out.push(`<line class="fig-tick${major ? ' is-major' : ''}" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/>`);
  }
  for (const [text, a] of [['北', 0], ['東', 90], ['南', 180], ['西', 270]]) {
    const [x, y] = pt(a, R + 12);
    out.push(`<text class="fig-label${a === 0 ? ' is-north' : ''}" x="${f(x)}" y="${f(y)}" text-anchor="middle" dominant-baseline="central">${text}</text>`);
  }

  // 被写体とカメラ
  if (subject && face) {
    const F = face.az;
    if (subject.mode === 'line') {
      // 線路：2本のレールとまくら木
      const L = subject.az;
      const ties = [];
      for (let d = -R + 6; d <= R - 6; d += 9) ties.push(`<line class="as-tie" x1="${C - 7}" y1="${C + d}" x2="${C + 7}" y2="${C + d}"/>`);
      out.push(`<g transform="rotate(${L} ${C} ${C})">${ties.join('')}<line class="as-rail" x1="${C - 4}" y1="${C - R}" x2="${C - 4}" y2="${C + R}"/><line class="as-rail" x1="${C + 4}" y1="${C - R}" x2="${C + 4}" y2="${C + R}"/></g>`);
      if (Number.isFinite(subject.head)) {
        // 列車：進行方向 head に先頭を向けて、線路の上に置く（中心が先頭の少し後ろ）
        out.push(`<g transform="rotate(${f(subject.head)} ${C} ${C})"><path class="as-train" d="M${C - 6} ${C + 30}V${C - 4}L${C - 3} ${C - 10}H${C + 3}L${C + 6} ${C - 4}V${C + 30}Z"/><line class="as-train-front" x1="${C - 4.5}" y1="${C - 6}" x2="${C + 4.5}" y2="${C - 6}"/></g>`);
      } else {
        // 反対側から撮るときのカメラ（薄く）
        const [ox, oy] = pt(F + 180, R * 0.5);
        out.push(cameraSvg(ox, oy, F + 180, 'is-other'));
      }
    } else {
      // 建物：正面（F の側）を太い線で
      out.push(`<g transform="rotate(${F} ${C} ${C})"><rect class="as-building" x="${C - 15}" y="${C - 4}" width="30" height="16" rx="1.5"/><line class="as-facade" x1="${C - 15}" y1="${C - 4}" x2="${C + 15}" y2="${C - 4}"/></g>`);
    }
    // 正面の向きの矢印とカメラ
    const [ax, ay] = pt(F, 14);
    const [bx, by] = pt(F, R * 0.42);
    out.push(`<line class="as-arrow" x1="${f(ax)}" y1="${f(ay)}" x2="${f(bx)}" y2="${f(by)}"/>`);
    const [cx, cy] = pt(F, R * 0.5);
    out.push(cameraSvg(cx, cy, F));
    // 扇形の名前（順光・逆光・サイド）
    const [k0, kl] = [kinds[0], kinds[kinds.length - 1]];
    const side = kinds.find((k) => k.key === 'side');
    const lab = (a, text, cls = '') => {
      const [x, y] = pt(a, R * 0.8);
      return `<text class="as-wlabel ${cls}" x="${f(x)}" y="${f(y)}" text-anchor="middle" dominant-baseline="central">${text}</text>`;
    };
    if (k0) out.push(lab(F, k0.label));
    if (kl) out.push(lab(F + 180, kl.label, 'is-back'));
    if (side) {
      // 線のときは、真横（±90°）が線路と重なるので、少し後ろ寄りに置く
      const d = subject.mode === 'line' ? 112 : 90;
      out.push(lab(F + d, side.label));
      out.push(lab(F - d, side.label));
    }
  }

  // 太陽の通り道（地平線より上だけ）と1時間ごとの点
  const segs = [];
  let cur = null;
  for (const p of path) {
    if (p.altitude >= 0) {
      if (!cur) segs.push((cur = []));
      cur.push(sky(p.azimuth, p.altitude));
    } else cur = null;
  }
  for (const s of segs) {
    if (s.length > 1) out.push(`<polyline class="as-path" points="${s.map(([x, y]) => `${f(x)},${f(y)}`).join(' ')}"/>`);
  }
  for (const p of path) {
    if (p.label == null || !(p.altitude >= 0)) continue;
    const [x, y] = sky(p.azimuth, p.altitude);
    out.push(`<circle class="as-hour" cx="${f(x)}" cy="${f(y)}" r="2.2"/>`);
    out.push(`<text class="as-hour-label" x="${f(x)}" y="${f(y - 5)}" text-anchor="middle">${p.label}</text>`);
  }
  if (now && Number.isFinite(now.azimuth)) {
    const below = !(now.altitude >= 0);
    const [x, y] = below ? pt(now.azimuth, R) : sky(now.azimuth, now.altitude);
    out.push(`<circle class="as-sun${below ? ' is-below' : ''}" cx="${f(x)}" cy="${f(y)}" r="7"/>`);
  }
  out.push(`<circle class="fig-center" cx="${C}" cy="${C}" r="2.5"/>`);

  return `<svg class="as-dial" viewBox="0 0 ${VB} ${VB}" role="img" aria-label="${title}">${out.join('')}</svg>`;
}

// ===== 1年の早見表 =====
const YW = 340;
const YX0 = 30;
const YX1 = 336;
const ROW = 14;
const TOP = 14;

export function aspectYearSvg({ year, now = null, timeZone, title = '1年の早見表' }) {
  const { months, hourMin, hourMax } = year;
  const m0 = hourMin * 60;
  const m1 = hourMax * 60;
  const w = YX1 - YX0;
  const x = (m) => YX0 + ((m - m0) / (m1 - m0)) * w;
  const out = [];
  const nowP = now ? zonedParts(now, timeZone) : null;
  const nowMin = nowP ? nowP.hour * 60 + nowP.minute : null;

  // 時刻の目盛り（2時間ごと）
  for (let h = hourMin; h <= hourMax; h++) {
    if (h % 2) continue;
    const xx = x(h * 60);
    const anchor = xx < YX0 + 6 ? 'start' : xx > YX1 - 6 ? 'end' : 'middle';
    out.push(`<text class="lb-axis" x="${f(xx)}" y="9" text-anchor="${anchor}">${h}</text>`);
    out.push(`<line class="cd-grid" x1="${f(xx)}" y1="${TOP - 2}" x2="${f(xx)}" y2="${TOP + months.length * ROW}"/>`);
  }

  months.forEach((mo, i) => {
    const y = TOP + i * ROW;
    const isNow = nowP && nowP.month === mo.month;
    out.push(`<text class="cd-label${isNow ? ' as-y-now' : ''}" x="${YX0 - 4}" y="${f(y + ROW / 2 + 3)}" text-anchor="end">${mo.month}月</text>`);
    out.push(`<rect class="hs-bg" x="${YX0}" y="${y}" width="${w}" height="${ROW - 2}"/>`);
    for (const c of mo.cells) {
      if (c.minute < m0 || c.minute >= m1) continue;
      const a = x(c.minute);
      const b = x(Math.min(m1, c.minute + (mo.cells[1]?.minute ?? 30)));
      const cls = c.key ? `hs-aspect--${c.key}` : 'as-y-none';
      out.push(`<rect class="as-y-cell ${cls}" x="${f(a)}" y="${y}" width="${f(b - a + 0.15)}" height="${ROW - 2}" data-t="${c.time.getTime()}"/>`);
    }
    out.push(`<rect class="cd-frame" x="${YX0}" y="${y}" width="${w}" height="${ROW - 2}"/>`);
    // 表示中の月・時刻の印
    if (isNow && nowMin >= m0 && nowMin <= m1) {
      const xx = x(nowMin);
      out.push(`<line class="lb-now-halo" x1="${f(xx)}" y1="${y - 2}" x2="${f(xx)}" y2="${y + ROW}"/>`);
      out.push(`<line class="lb-now" x1="${f(xx)}" y1="${y - 2}" x2="${f(xx)}" y2="${y + ROW}"/>`);
    }
  });

  return `<svg class="cd-svg as-year" viewBox="0 0 ${YW} ${TOP + months.length * ROW + 2}" role="img" aria-label="${title}">${out.join('')}</svg>`;
}
