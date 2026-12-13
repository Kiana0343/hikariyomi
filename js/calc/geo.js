// 地図の上の計算（画面には触れません。入力 → 結果を返すだけ）
//
//   destination(lat, lon, azimuth, distanceM) … ある地点から、方位 azimuth へ distanceM 進んだ地点
//   greatCircle(lat, lon, azimuth, distanceM, steps) … その途中の点の並び（長い線を正しく曲げて描くため）
//   metersPerPixel(lat, zoom)                 … 地図の1ピクセルが地面で何 m か（MapLibre の 512px タイル基準）
//
// 方位角は北を0°として東回り（東=90°、南=180°、西=270°）、緯度・経度は度、距離は m です。
// 地球は半径 6,371 km の球として計算します（数十 km の範囲なら、地図に描く線としては十分な精度です）。

const RAD = Math.PI / 180;
const EARTH_RADIUS_M = 6371008.8;
// 赤道の長さ（m）。Web メルカトル（地図の投影）の計算に使う
const EARTH_CIRCUMFERENCE_M = 40075016.686;

// 大円（地球の表面に沿ったいちばん短い道）で進んだ先の地点
export function destination(lat, lon, azimuth, distanceM) {
  const d = distanceM / EARTH_RADIUS_M;
  const t = azimuth * RAD;
  const p1 = lat * RAD;
  const l1 = lon * RAD;
  const sinP2 = Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(t);
  const p2 = Math.asin(Math.max(-1, Math.min(1, sinP2)));
  const l2 = l1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * sinP2);
  // 経度を -180〜180 に収める
  const lon2 = ((((l2 / RAD + 540) % 360) + 360) % 360) - 180;
  return { lat: p2 / RAD, lon: lon2 };
}

// 出発点から方位 azimuth へ、distanceM までの線を steps 個に分けた点の並び（[経度, 緯度] の形）
export function greatCircle(lat, lon, azimuth, distanceM, steps = 1) {
  const out = [[lon, lat]];
  for (let i = 1; i <= steps; i++) {
    const p = destination(lat, lon, azimuth, (distanceM * i) / steps);
    out.push([p.lon, p.lat]);
  }
  return out;
}

// 2地点の距離（m）と、出発点から見た方位角（度）。フェーズ3の「撮影地と被写体」でも使う予定
export function inverse(lat1, lon1, lat2, lon2) {
  const p1 = lat1 * RAD;
  const p2 = lat2 * RAD;
  const dp = p2 - p1;
  const dl = (lon2 - lon1) * RAD;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const distanceM = 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  const azimuth = ((Math.atan2(y, x) / RAD) % 360 + 360) % 360;
  return { distanceM, azimuth };
}

// 地図のズーム zoom で、緯度 lat の場所の1ピクセルが何 m にあたるか
export function metersPerPixel(lat, zoom) {
  return (EARTH_CIRCUMFERENCE_M * Math.cos(lat * RAD)) / (512 * 2 ** zoom);
}
