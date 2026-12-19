// 被写体の地点（撮影地と被写体パネル）の形をそろえる・URL と行き来させる道具です。
//
//   target = { lat, lon, heightM }  … 被写体の位置（度）と、地面からの高さ（m。塔・ビルなど。地面そのものなら 0）
//   撮影地は地図のピン（store の location）です。被写体はピンを動かしても残ります（端末に保存）。
//
//   normalizeTarget(v, config) … 保存・URL から読んだ値を確かめて、正しい形にする（だめなら null）
//   readTarget(text, config)   … URL の tg=35.36060,138.72740 / tg=35.71010,139.81070,634 を読む
//   writeTarget(target, config) … その逆（無ければ null）

export function normalizeTarget(v, config) {
  if (!v || typeof v !== 'object') return null;
  const lat = Number(v.lat);
  const lon = Number(v.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  let h = Number(v.heightM ?? 0);
  if (!Number.isFinite(h) || h < 0) h = 0;
  h = Math.min(config.target.maxHeightM, Math.round(h));
  return { lat, lon, heightM: h };
}

export function readTarget(text, config) {
  if (!text) return null;
  const parts = String(text).split(',').map((p) => p.trim());
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => p === '')) return null;
  const [lat, lon, h] = parts.map(Number);
  return normalizeTarget({ lat, lon, heightM: h ?? 0 }, config);
}

export function writeTarget(target, config) {
  if (!target) return null;
  const d = config.urlCoordDigits;
  const base = `${target.lat.toFixed(d)},${target.lon.toFixed(d)}`;
  return target.heightM ? `${base},${target.heightM}` : base;
}

// 2つの被写体が同じか（描き直しを省くため）
export function sameTarget(a, b) {
  if (!a || !b) return a === b;
  return a.lat === b.lat && a.lon === b.lon && a.heightM === b.heightM;
}
