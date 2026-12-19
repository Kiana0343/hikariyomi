// 撮影地と被写体の2点の計算（画面には触れません。入力 → 結果を返すだけ）
//
//   pairInfo(from, to)
//     → { distanceM, azimuth（撮影地から被写体を見る方位）, backAzimuth（被写体から撮影地を見る方位） }
//       標高を読む前でも出せる部分
//
//   sightSection(section, { heightM }, config)
//     section … js/api/elevation.js の fetchSection の結果（2点を結ぶ線の標高を引ける道具）
//     heightM … 被写体の地面からの高さ（塔・ビルなど。地面そのものなら 0）
//     → {
//         distanceM, azimuth, backAzimuth,
//         fromZ, eyeZ（撮影地の地面と目の高さ m）, toZ, topZ（被写体の地面と頂上 m）, heightM,
//         heightDiffM（被写体の頂上 − 撮影地の地面）,
//         topAngle（被写体の頂上を見上げる角度 °。地球の丸みと光の曲がりを入れた「見かけ」の値）, baseAngle（被写体の地面の角度）,
//         dropM（地球の丸みで、被写体の位置が平らな地面より沈んで見える量 m）,
//         samples: { d: Float64Array（撮影地からの距離 m）, z: Float64Array（標高 m）, lat, lon（Float64Array） },
//         block: { d, z, lat, lon, angle } | null（見通しをいちばん強くさえぎる地形。足元・被写体の直前は除く）,
//         near: { d, z, lat, lon, angle } | null（被写体そのものの斜面より手前で、いちばん見通しに迫る地形。
//               被写体が山の頂上なら、その山の斜面は除く。「余裕」の説明に使う）,
//         nearLimitZ（near の頂をかすめる線が、被写体の位置で通る高さ（標高 m））,
//         visibleFromZ（被写体の位置で、これより高い所が見える（標高 m）。地面より下にはならない）,
//         limitZ（さえぎる地形の頂をかすめる「ぎりぎりの線」が、被写体の位置で通る高さ（標高 m）。さえぎる地形が無ければ -Infinity）,
//         state: 'full'（地面まで見える）| 'top'（上の一部だけ見える）| 'hidden'（見えない）,
//         visibleM（見えている高さ m）, hiddenM（地面から隠れている高さ m）, shortM（見えないとき、あと何 m 高ければ頂上が見えるか）,
//         marginM（見えるとき、頂上が見通しの線からどれだけ上にあるか m）,
//         runs: [{ fromIndex, toIndex, visible }]（線の上の地面が、撮影地から見えるか。地図の実線・点線に使う）,
//         bulge(d) … 断面図用：地球の丸みを足した高さに直すための量 m（図の中で見通しの線がまっすぐになる）
//       }
//
// 考え方（山の稜線 js/calc/horizon.js と同じ）：
//   距離 d・標高 z の地形を、目の高さ eyeZ から見上げる角度 = atan((z − eyeZ) / d − d × (1 − k) / (2R))
//   （R は地球の半径、k は光の曲がりの係数。遠いほど地球の丸みで沈み、光の曲がりで少し持ち上がる）
//   2点のあいだで、この角度がいちばん大きい地形が見通しをさえぎる。被写体の位置でその角度より高い所だけが見える。

import { destination, inverse } from './geo.js';

const RAD = Math.PI / 180;
const MAX_SAMPLES = 4000;

export function pairInfo(from, to) {
  const { distanceM, azimuth } = inverse(from.lat, from.lon, to.lat, to.lon);
  const back = inverse(to.lat, to.lon, from.lat, from.lon).azimuth;
  return { distanceM, azimuth, backAzimuth: back };
}

export function sightSection(section, { heightM = 0 } = {}, config) {
  const h = config.horizon;
  const cfg = config.target;
  const { from, to } = section;
  const { distanceM: D, azimuth, backAzimuth } = pairInfo(from, to);
  const c = (1 - h.refractionK) / (2 * h.earthRadiusM);

  // 線の上の点（画素の大きさごと。多すぎるときは間引く）
  const step = Math.max(section.metersPerPixel || 10, D / MAX_SAMPLES);
  const n = Math.max(2, Math.ceil(D / step - 1e-6) + 1);
  const d = new Float64Array(n);
  const z = new Float64Array(n);
  const lat = new Float64Array(n);
  const lon = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const di = i === n - 1 ? D : (D * i) / (n - 1);
    const p = i === 0 ? from : i === n - 1 ? to : destination(from.lat, from.lon, azimuth, di);
    d[i] = di;
    lat[i] = p.lat;
    lon[i] = p.lon;
    z[i] = i === 0 ? section.fromZ : i === n - 1 ? section.toZ : section.heightAt(p.lat, p.lon);
  }

  const fromZ = section.fromZ;
  const eyeZ = fromZ + h.eyeHeightM;
  const toZ = section.toZ;
  const topZ = toZ + heightM;
  const angleOf = (dist, zz) => Math.atan((zz - eyeZ) / dist - c * dist) / RAD;
  const topAngle = angleOf(D, topZ);
  const baseAngle = angleOf(D, toZ);

  // 見通しをいちばん強くさえぎる地形（足元と被写体の直前は除く）
  let block = null;
  for (let i = 1; i < n - 1; i++) {
    if (d[i] < cfg.nearSkipM || d[i] > D - cfg.nearSkipM) continue;
    const a = angleOf(d[i], z[i]);
    if (!block || a > block.angle) block = { index: i, d: d[i], z: z[i], lat: lat[i], lon: lon[i], angle: a };
  }

  // 被写体そのものの斜面（被写体から撮影地の側へ、下り続ける所）より手前で、いちばん見通しに迫る地形
  let own = n - 1;
  while (own > 1 && z[own - 1] < z[own]) own--;
  let near = null;
  for (let i = 1; i < own; i++) {
    if (d[i] < cfg.nearSkipM || d[i] > D - cfg.nearSkipM) continue;
    const a = angleOf(d[i], z[i]);
    if (!near || a > near.angle) near = { index: i, d: d[i], z: z[i], lat: lat[i], lon: lon[i], angle: a };
  }
  const nearLimitZ = near ? eyeZ + D * (Math.tan(near.angle * RAD) + c * D) : -Infinity;

  // 被写体の位置で、さえぎる地形の角度に届く高さ（これより上が見える）
  const needZ = block ? eyeZ + D * (Math.tan(block.angle * RAD) + c * D) : -Infinity;
  const visibleFromZ = Math.max(toZ, needZ);
  let state;
  if (needZ <= toZ) state = 'full';
  else if (needZ < topZ) state = 'top';
  else state = 'hidden';
  const visibleM = Math.max(0, topZ - visibleFromZ);
  const hiddenM = state === 'full' ? 0 : Math.min(heightM, needZ - toZ);
  const shortM = state === 'hidden' ? needZ - topZ : 0;
  // 見えるとき、頂上が見通しのぎりぎりの高さからどれだけ上にあるか（さえぎる地形が無ければ Infinity）
  const marginM = state === 'hidden' ? 0 : block ? topZ - needZ : Infinity;

  // 線の上の地面が見えるか（手前から順に、いちばん大きい角度を追いかける）。
  //   平らな所で見える・見えないが細かく入れ替わらないよう、0.3m の差は「見える」とみなす
  const raw = [];
  let maxA = -Infinity;
  for (let i = 0; i < n; i++) {
    let vis = true;
    if (i > 0 && d[i] >= cfg.nearSkipM) {
      const a = angleOf(d[i], z[i]);
      vis = a >= maxA - Math.atan(0.3 / d[i]) / RAD;
      if (a > maxA) maxA = a;
    }
    const last = raw[raw.length - 1];
    if (last && last.visible === vis) last.toIndex = i;
    else raw.push({ fromIndex: last ? last.toIndex : i, toIndex: i, visible: vis });
  }
  // 短すぎる区間（全体の 0.5% 未満）は、前の区間にまとめる
  const minRun = Math.max(2, Math.round(n * 0.005));
  const runs = [];
  for (const r of raw) {
    const last = runs[runs.length - 1];
    if (last && (r.toIndex - r.fromIndex < minRun || last.visible === r.visible)) last.toIndex = r.toIndex;
    else runs.push({ ...r });
  }

  return {
    distanceM: D,
    azimuth,
    backAzimuth,
    fromZ,
    eyeZ,
    toZ,
    topZ,
    heightM,
    heightDiffM: topZ - fromZ,
    topAngle,
    baseAngle,
    dropM: c * D * D,
    samples: { d, z, lat, lon },
    block,
    near,
    nearLimitZ,
    visibleFromZ,
    limitZ: needZ,
    state,
    visibleM,
    hiddenM,
    shortM,
    marginM,
    runs,
    bulge: (dist) => c * dist * (D - dist),
  };
}

// 2点のあいだで、見通しの線（目から被写体の頂上へ）の高さ（標高 m、地球の丸みを入れた実際の高さ）
//   断面図では bulge を足すとまっすぐになる
export function sightHeightAt(result, dist) {
  const { eyeZ, topZ, distanceM: D } = result;
  return eyeZ + ((topZ - eyeZ) * dist) / D - result.bulge(dist);
}
