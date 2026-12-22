// 建物と影の計算（PLATEAU の建物。データは js/api/plateau.js、表示は js/panels/horizon/buildings-part.js）。
//
//   prepareBuildings(buildings, site, config)
//     → Model  建物の三角形（経度・緯度・高さ）を、地点を原点にした平面の座標（東へ x m・北へ y m）と
//       「その建物の足元からの高さ h（m）」に直す。足元＝その建物のいちばん低い頂点（地面は平らとみなす）
//       Model = { site, items: [Item], count, maxTop, reachM }
//       Item  = { key, props, top（屋上の高さ m）, box: [minX, minY, maxX, maxY], tris: Float32Array（x, y, h × 3）, dist（地点からの距離 m） }
//
//   shadowVector(sun, config) → { x, y, len } | null
//     … 高さ 1m の点の影が、地面のどちらへ何 m 伸びるか（太陽と反対の向き。len = 1 / tan(高度)）。太陽が低すぎれば null
//
//   shadowTriangles(model, vec) → Float32Array（x, y × 3 の並び）
//     … 建物の三角形を太陽の向きに地面へ投げた形。全部を塗りつぶした範囲が「影」になる（地図に描く）
//
//   shadeAt(model, x, y, vec) → { shaded, inside, item }
//     … 地面の点 (x, y) が建物の影か。inside は建物の中（建物の上にピンがある）
//
//   shadeDay(model, sunAt, start, end, config) → { spans: [{ start, end }], sunUp: [{ start, end }] }
//     … 1日のうち、地点が建物の影になる時間帯（太陽が出ている間だけ）。sunAt(time) → { azimuth, altitude }
//
//   roofFeatures(model) → GeoJSON の Feature の並び（地図に建物を立体で描く。屋根の三角形と高さ）
//   localToLonLat(site, x, y) / lonLatToLocal(site, lon, lat) … 平面の座標と経度・緯度の行き来
//
// 天文ライブラリは使いません（太陽の位置は呼ぶ側が渡す）。

const DEG = Math.PI / 180;
const R = 6371008.8;

export function lonLatToLocal(site, lon, lat) {
  return { x: (lon - site.lon) * DEG * R * Math.cos(site.lat * DEG), y: (lat - site.lat) * DEG * R };
}

export function localToLonLat(site, x, y) {
  return [site.lon + x / (DEG * R * Math.cos(site.lat * DEG)), site.lat + y / (DEG * R)];
}

export function prepareBuildings(buildings, site, config) {
  const reach = config.buildings.shadowReachM;
  const kx = DEG * R * Math.cos(site.lat * DEG);
  const ky = DEG * R;
  const items = [];
  let maxTop = 0;
  for (const b of buildings ?? []) {
    const src = b.tri;
    if (!src || src.length < 9) continue;
    let base = Infinity;
    for (let i = 2; i < src.length; i += 3) if (src[i] < base) base = src[i];
    const tris = new Float32Array(src.length);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let top = 0;
    for (let i = 0; i < src.length; i += 3) {
      const x = (src[i] - site.lon) * kx;
      const y = (src[i + 1] - site.lat) * ky;
      const h = src[i + 2] - base;
      tris[i] = x;
      tris[i + 1] = y;
      tris[i + 2] = h;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (h > top) top = h;
    }
    // 影の絵の範囲（reach）から大きく外れる建物は使わない
    if (maxX < -reach * 1.5 || minX > reach * 1.5 || maxY < -reach * 1.5 || minY > reach * 1.5) continue;
    if (top < 0.5) continue; // 高さのないもの（平らな面だけ）は影を作らない
    const dx = Math.max(minX, Math.min(maxX, 0));
    const dy = Math.max(minY, Math.min(maxY, 0));
    items.push({ key: b.key, props: b.props ?? null, top, box: [minX, minY, maxX, maxY], tris, dist: Math.hypot(dx, dy) });
    if (top > maxTop) maxTop = top;
  }
  return { site: { lat: site.lat, lon: site.lon }, items, count: items.length, maxTop, reachM: reach };
}

// 高さ 1m の点の影の伸び（地面の上で、東へ x・北へ y m）
export function shadowVector(sun, config) {
  if (!sun || !(sun.altitude > (config.buildings.minSunAltDeg ?? 0.5))) return null;
  const len = 1 / Math.tan(sun.altitude * DEG);
  const az = (sun.azimuth + 180) * DEG; // 影は太陽と反対の向きへ伸びる
  return { x: Math.sin(az) * len, y: Math.cos(az) * len, len };
}

// 建物の三角形を、太陽の向きに地面へ投げる。面積がほとんど無いもの（真横から見た壁など）は省く
//   reach を渡すと、絵の四角（±reach m）に全くかからない三角形も省く（0.20.1〜。朝夕は影が遠くまで伸び、数が増えるため）
export function shadowTriangles(model, vec, reach = model.reachM ?? Infinity) {
  if (!vec) return new Float32Array(0);
  let n = 0;
  for (const it of model.items) n += it.tris.length / 9;
  const out = new Float32Array(n * 6);
  let k = 0;
  for (const it of model.items) {
    const t = it.tris;
    for (let i = 0; i < t.length; i += 9) {
      const ax = t[i] + vec.x * t[i + 2];
      const ay = t[i + 1] + vec.y * t[i + 2];
      const bx = t[i + 3] + vec.x * t[i + 5];
      const by = t[i + 4] + vec.y * t[i + 5];
      const cx = t[i + 6] + vec.x * t[i + 8];
      const cy = t[i + 7] + vec.y * t[i + 8];
      const area2 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area2) < 0.02) continue;
      if (
        (ax > reach && bx > reach && cx > reach) ||
        (ax < -reach && bx < -reach && cx < -reach) ||
        (ay > reach && by > reach && cy > reach) ||
        (ay < -reach && by < -reach && cy < -reach)
      ) continue;
      out[k++] = ax;
      out[k++] = ay;
      out[k++] = bx;
      out[k++] = by;
      out[k++] = cx;
      out[k++] = cy;
    }
  }
  return out.subarray(0, k);
}

function inTri(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

// 点 (x, y) が、建物の真下（足元の形の中）か
function underRoof(it, x, y) {
  const t = it.tris;
  for (let i = 0; i < t.length; i += 9) {
    if (inTri(x, y, t[i], t[i + 1], t[i + 3], t[i + 4], t[i + 6], t[i + 7])) return true;
  }
  return false;
}

// 線分 (ax, ay)→(bx, by) が四角 [x0, y0, x1, y1] にかかるか（Liang–Barsky）
function segmentHitsBox(ax, ay, bx, by, x0, y0, x1, y1) {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return clip(-dx, ax - x0) && clip(dx, x1 - ax) && clip(-dy, ay - y0) && clip(dy, y1 - ay);
}

export function shadeAt(model, x, y, vec) {
  let inside = null;
  for (const it of model.items) {
    const [x0, y0, x1, y1] = it.box;
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && underRoof(it, x, y)) {
      inside = it;
      break;
    }
  }
  if (inside) return { shaded: Boolean(vec), inside: true, item: inside };
  if (!vec) return { shaded: false, inside: false, item: null };
  for (const it of model.items) {
    // 影が届く範囲（建物の四角を、影の向きに「屋上の高さ × 伸び」だけ広げたもの）に点が無ければ調べない
    const [x0, y0, x1, y1] = it.box;
    const ex = vec.x * it.top;
    const ey = vec.y * it.top;
    if (x < x0 + Math.min(0, ex) || x > x1 + Math.max(0, ex) || y < y0 + Math.min(0, ey) || y > y1 + Math.max(0, ey)) continue;
    // 点から太陽の方へ「屋上の高さ × 伸び」だけ進む線分が、建物の四角にかからなければ影は届かない（0.20.1〜。朝夕の速さ）
    if (!segmentHitsBox(x, y, x - ex, y - ey, x0, y0, x1, y1)) continue;
    const t = it.tris;
    for (let i = 0; i < t.length; i += 9) {
      if (
        inTri(
          x,
          y,
          t[i] + vec.x * t[i + 2],
          t[i + 1] + vec.y * t[i + 2],
          t[i + 3] + vec.x * t[i + 5],
          t[i + 4] + vec.y * t[i + 5],
          t[i + 6] + vec.x * t[i + 8],
          t[i + 7] + vec.y * t[i + 8],
        )
      ) {
        return { shaded: true, inside: false, item: it };
      }
    }
  }
  return { shaded: false, inside: false, item: null };
}

// 1日の「建物の影」の時間帯（地点＝原点）。sampleMin ごとに調べ、切り替わりは 1秒まで詰める
export function shadeDay(model, sunAt, start, end, config) {
  const step = (config.buildings.sampleMin ?? 2) * 60000;
  const t0 = start.getTime();
  const t1 = end.getTime();
  const state = (t) => {
    const vec = shadowVector(sunAt(new Date(t)), config);
    if (!vec) return 0; // 日が出ていない
    return shadeAt(model, 0, 0, vec).shaded ? 2 : 1; // 2 = 建物の影、1 = 日が当たる
  };
  const refine = (a, sa, b) => {
    // a の状態 sa から、b までのどこかで変わる。その瞬間を 1秒まで詰める
    while (b - a > 1000) {
      const m = Math.round((a + b) / 2);
      if (state(m) === sa) a = m;
      else b = m;
    }
    return b;
  };
  const marks = []; // [{ time, from, to }]
  let pt = t0;
  let ps = state(t0);
  const first = ps;
  for (let t = t0 + step; t <= t1 + step - 1; t += step) {
    const tt = Math.min(t, t1);
    const s = state(tt);
    if (s !== ps) {
      // 2分の間に2回変わることもあるので、細かく見直す
      let a = pt;
      let sa = ps;
      while (sa !== s) {
        const b = refine(a, sa, tt);
        const sb = state(b);
        marks.push({ time: b, from: sa, to: sb });
        a = b;
        sa = sb;
        if (marks.length > 400) break;
      }
    }
    pt = tt;
    ps = s;
    if (tt === t1) break;
  }
  const spans = [];
  const sunUp = [];
  const build = (target, test) => {
    let cur = test(first) ? { start: new Date(t0), startEdge: true } : null;
    for (const m of marks) {
      if (!cur && test(m.to)) cur = { start: new Date(m.time) };
      else if (cur && !test(m.to)) {
        target.push({ ...cur, end: new Date(m.time) });
        cur = null;
      }
    }
    if (cur) target.push({ ...cur, end: new Date(t1), endEdge: true });
  };
  build(spans, (s) => s === 2);
  build(sunUp, (s) => s >= 1);
  return { spans: spans.filter((s) => s.end - s.start >= 30000), sunUp };
}

// 屋根（上を向いた三角形）を、建物ごとに MultiPolygon にする（地図の立体：高さ = 屋上の高さ）。
// 上を向いた三角形が無い建物は、全部の三角形を真上から見た形にする
export function roofFeatures(model) {
  const { site } = model;
  const features = [];
  for (const it of model.items) {
    const t = it.tris;
    const polys = [];
    const pushTri = (i) => {
      const a = localToLonLat(site, t[i], t[i + 1]);
      const b = localToLonLat(site, t[i + 3], t[i + 4]);
      const c = localToLonLat(site, t[i + 6], t[i + 7]);
      polys.push([[a, b, c, a]]);
    };
    for (let i = 0; i < t.length; i += 9) {
      const ux = t[i + 3] - t[i];
      const uy = t[i + 4] - t[i + 1];
      const uz = t[i + 5] - t[i + 2];
      const vx = t[i + 6] - t[i];
      const vy = t[i + 7] - t[i + 1];
      const vz = t[i + 8] - t[i + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-6) continue;
      if (nz / len > 0.3 && Math.max(t[i + 2], t[i + 5], t[i + 8]) > 0.3) pushTri(i);
    }
    if (!polys.length) {
      for (let i = 0; i < t.length; i += 9) {
        const area2 = (t[i + 3] - t[i]) * (t[i + 7] - t[i + 1]) - (t[i + 4] - t[i + 1]) * (t[i + 6] - t[i]);
        if (Math.abs(area2) > 0.02) pushTri(i);
      }
    }
    if (!polys.length) continue;
    features.push({
      type: 'Feature',
      properties: { height: Math.round(it.top * 10) / 10 },
      geometry: { type: 'MultiPolygon', coordinates: polys },
    });
  }
  return features;
}

// 影の長さの目安：高さ h（m）の建物の影が何 m 伸びるか
export function shadowLength(heightM, sun, config) {
  const v = shadowVector(sun, config);
  return v ? heightM * v.len : null;
}
