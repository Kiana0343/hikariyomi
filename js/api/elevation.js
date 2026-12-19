// 地点の標高：国土地理院の標高タイル（https://maps.gsi.go.jp/development/ichiran.html#dem 、出典を画面に表示）。
//
//   fetchElevation({ lat, lon }, config)
//     → Promise<{ elevation: number|null（m、海抜）, source: { id, zoom, label }|null }>
//       config.elevation.sources を上から順に試し、値のある最初のものを使う（5mメッシュ → 10mメッシュ）。
//       日本の外や海の上など、どれにも値が無ければ elevation: null
//
//   fetchTerrain({ lat, lon }, config, { onProgress })
//     → Promise<Terrain>  地点のまわり（config.horizon.bands の距離まで）の標高タイルをまとめて読み込み、
//       どこの標高でも引ける道具を返す（山の稜線・地形の断面の計算に使う。計算は js/calc/horizon.js）
//       Terrain = { lat, lon, siteZ（地点の標高 m。5mメッシュを優先）, siteSource, bands, maxZ（読み込んだ範囲のいちばん高い所 m）,
//                   tileCount, heightAt(lat, lon, zoom) … その地点の標高（m）。海・値なしは 0 }
//       onProgress(読み終えた数, 全部の数) … 読み込みの進み具合（省略可）
//
//   fetchSection(from, to, config, { onProgress })
//     → Promise<Section>  撮影地 from と被写体 to を結ぶ線にかかる標高タイルだけを読み込む（地形の断面・見通しに使う。
//       計算は js/calc/sightline.js）。線が長いほど粗いズームにして、枚数を config.target.maxTiles までに抑える
//
// 標高タイルは 256×256 の PNG 画像で、1つの画素の色（R・G・B）が標高を表します（国土地理院の仕様）：
//   x = R×65536 + G×256 + B
//   x < 2^23 なら 標高 = x × 0.01 m、x > 2^23 なら 標高 = (x − 2^24) × 0.01 m、x = 2^23 は「値なし」
// 画像を canvas に描いて、その画素の色を読みます（地理院のタイルは他のサイトからの読み取りを許可しています＝CORS）。
// 同じタイルは覚えておき、近くの地点ではもう一度取りにいきません。フェーズ3（地形と影）でもこの読み方を使います。

const tileCache = new Map(); // url → Promise<Uint8ClampedArray|null>（RGBA の並び）
const MAX_TILES = 160; // 山の稜線の計算で1地点あたり 30〜60 枚、2点の断面で最大 48 枚使う
const TILE = 256;

export class ElevationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ApiError'; // 画面にそのまま出せる日本語（js/api/http.js の ApiError と同じ扱い）
  }
}

// 緯度・経度 → タイル番号と、その中の画素の位置（Web メルカトル）
export function tilePixel(lat, lon, z) {
  const n = 2 ** z;
  const xf = ((lon + 180) / 360) * n;
  const rad = (lat * Math.PI) / 180;
  const yf = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  const x = Math.floor(xf);
  const y = Math.floor(yf);
  return { x, y, px: Math.min(TILE - 1, Math.floor((xf - x) * TILE)), py: Math.min(TILE - 1, Math.floor((yf - y) * TILE)) };
}

// 画素の色 → 標高（m）。値なしは null
export function decodeElevation(r, g, b) {
  const x = r * 65536 + g * 256 + b;
  if (x === 8388608) return null; // 2^23
  return (x < 8388608 ? x : x - 16777216) * 0.01;
}

// タイルを1枚読み込む → RGBA の並び。その場所にタイルが無い（404：海の上・日本の外など）ときは null。
// 通信の失敗・時間切れは ElevationError（404 と区別するため、画像ではなく fetch で取りにいく）
function loadTile(url, timeoutSec) {
  if (tileCache.has(url)) return tileCache.get(url);
  const job = (async () => {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => ctrl?.abort(), timeoutSec * 1000);
    let res;
    try {
      res = await fetch(url, { mode: 'cors', signal: ctrl?.signal });
    } catch (err) {
      throw new ElevationError(err?.name === 'AbortError' ? '標高を読み込めませんでした（時間切れ）。' : '標高を読み込めませんでした（通信エラー）。');
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 404) return null;
    if (!res.ok) throw new ElevationError(`標高を読み込めませんでした（${res.status}）。`);
    try {
      const bitmap = await createImageBitmap(await res.blob());
      const canvas = document.createElement('canvas');
      canvas.width = TILE;
      canvas.height = TILE;
      const c2d = canvas.getContext('2d', { willReadFrequently: true });
      c2d.drawImage(bitmap, 0, 0);
      bitmap.close?.();
      return c2d.getImageData(0, 0, TILE, TILE).data;
    } catch {
      throw new ElevationError('標高の画像を読めませんでした。');
    }
  })();
  tileCache.set(url, job);
  // 失敗したものは覚えない（電波が戻ったら取り直せるように）
  job.catch(() => tileCache.delete(url));
  if (tileCache.size > MAX_TILES) tileCache.delete(tileCache.keys().next().value);
  return job;
}

export async function fetchElevation({ lat, lon }, config) {
  const cfg = config.elevation;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ElevationError('通信できません（オフラインです）。');
  }
  for (const src of cfg.sources) {
    const t = tilePixel(lat, lon, src.zoom);
    const url = cfg.url.replace('{id}', src.id).replace('{z}', src.zoom).replace('{x}', t.x).replace('{y}', t.y);
    const data = await loadTile(url, cfg.timeoutSec);
    if (!data) continue;
    const i = (t.py * TILE + t.px) * 4;
    if (data[i + 3] === 0) continue; // 透明な画素も「値なし」
    const h = decodeElevation(data[i], data[i + 1], data[i + 2]);
    if (h != null) return { elevation: h, source: src };
  }
  return { elevation: null, source: null };
}

// ===== 広い範囲の標高（山の稜線・地形の断面） =====

const EARTH_CIRCUMFERENCE_M = 40075016.686;

// 緯度・経度 → Web メルカトルの 0〜1 の座標
export function toMercator(lat, lon) {
  const rad = (lat * Math.PI) / 180;
  return { mx: (lon + 180) / 360, my: (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 };
}

// その緯度で、ズーム z のタイルの1画素が何 m か
export function tileMetersPerPixel(lat, z) {
  return (EARTH_CIRCUMFERENCE_M * Math.cos((lat * Math.PI) / 180)) / (TILE * 2 ** z);
}

// 地点から radiusM までを覆うタイルのうち、innerM より外側の輪にかかるもの（タイル番号の一覧）
function tilesForRing(lat, lon, z, innerM, radiusM) {
  const { mx, my } = toMercator(lat, lon);
  const world = TILE * 2 ** z;
  const cx = mx * world;
  const cy = my * world;
  // メルカトルは緯度で縮尺が変わるので、少し広めに取る
  const rPx = (radiusM / tileMetersPerPixel(lat, z)) * 1.04 + 2;
  const inPx = Math.max(0, (innerM / tileMetersPerPixel(lat, z)) * 0.96 - 2);
  const n = 2 ** z;
  const out = [];
  for (let ty = Math.max(0, Math.floor((cy - rPx) / TILE)); ty <= Math.min(n - 1, Math.floor((cy + rPx) / TILE)); ty++) {
    for (let tx = Math.floor((cx - rPx) / TILE); tx <= Math.floor((cx + rPx) / TILE); tx++) {
      // タイルの四角の中で、中心にいちばん近い点・いちばん遠い点
      const x0 = tx * TILE;
      const y0 = ty * TILE;
      const nx = Math.max(x0, Math.min(cx, x0 + TILE)) - cx;
      const ny = Math.max(y0, Math.min(cy, y0 + TILE)) - cy;
      if (Math.hypot(nx, ny) > rPx) continue;
      const fx = Math.max(Math.abs(x0 - cx), Math.abs(x0 + TILE - cx));
      const fy = Math.max(Math.abs(y0 - cy), Math.abs(y0 + TILE - cy));
      if (Math.hypot(fx, fy) < inPx) continue;
      out.push({ x: ((tx % n) + n) % n, y: ty });
    }
  }
  return out;
}

// RGBA の並び → 標高（m）の並び（値なし・透明は 0＝海面とみなす）と、いちばん高い値
function decodeTile(rgba) {
  const out = new Float32Array(TILE * TILE);
  let max = 0;
  for (let i = 0, j = 0; j < out.length; i += 4, j++) {
    if (rgba[i + 3] === 0) continue;
    const h = decodeElevation(rgba[i], rgba[i + 1], rgba[i + 2]);
    if (h == null) continue;
    out[j] = h;
    if (h > max) max = h;
  }
  return { heights: out, max };
}

// 読み込んだタイルから、ズーム z の画素の位置（小数）での標高を引く（まわり4画素から直線で補う）
function makeSampler(tiles) {
  const n = (z) => 2 ** z;
  const get = (z, gx, gy) => {
    const N = n(z);
    const tx = Math.floor(gx / TILE);
    const ty = Math.floor(gy / TILE);
    const t = tiles.get(`${z}/${((tx % N) + N) % N}/${ty}`);
    if (!t) return 0;
    return t[(gy - ty * TILE) * TILE + (gx - tx * TILE)];
  };
  return (z, px, py) => {
    const u = px - 0.5;
    const v = py - 0.5;
    const x0 = Math.floor(u);
    const y0 = Math.floor(v);
    const fx = u - x0;
    const fy = v - y0;
    const a = get(z, x0, y0);
    const b = get(z, x0 + 1, y0);
    const c = get(z, x0, y0 + 1);
    const d = get(z, x0 + 1, y0 + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

// タイルの一覧 jobs（{ z, x, y }）をまとめて読み込む → { tiles: Map('z/x/y' → 標高の並び), maxZ }
//   concurrency 枚ずつ同時に取りにいく。1枚でも読めなければ残りは取りにいかずに ElevationError
async function loadTileSet(jobs, config, { demId, concurrency, timeoutSec, onProgress }) {
  const tiles = new Map();
  let maxZ = 0;
  let done = 0;
  onProgress?.(0, jobs.length);
  const queue = [...jobs];
  let failed = false;
  const worker = async () => {
    while (queue.length && !failed) {
      const j = queue.shift();
      const url = config.elevation.url.replace('{id}', demId).replace('{z}', j.z).replace('{x}', j.x).replace('{y}', j.y);
      let rgba;
      try {
        rgba = await loadTile(url, timeoutSec);
      } catch (err) {
        failed = true; // 1枚でも読めなければ、残りは取りにいかない（欠けたまま計算しないよう、あとで取り直す）
        throw err;
      }
      if (rgba) {
        const { heights, max } = decodeTile(rgba);
        tiles.set(`${j.z}/${j.x}/${j.y}`, heights);
        if (max > maxZ) maxZ = max;
      }
      done += 1;
      onProgress?.(done, jobs.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker));
  return { tiles, maxZ };
}

// 地点の標高（5m メッシュを優先）。読めなければ fallback() の値（読み込んだタイルから補う）
async function pointElevation(loc, config, fallback) {
  try {
    const e = await fetchElevation(loc, config);
    if (e.elevation != null) return { z: e.elevation, source: e.source };
  } catch {
    // 1点だけ読めなくても、読み込んだタイルから補う
  }
  return { z: fallback(), source: null };
}

export async function fetchTerrain({ lat, lon }, config, { onProgress } = {}) {
  const cfg = config.horizon;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ElevationError('通信できません（オフラインです）。');
  }
  // 読み込むタイルの一覧（距離の帯ごとに、その帯の輪にかかるもの）
  const jobs = [];
  let inner = 0;
  for (const band of cfg.bands) {
    for (const t of tilesForRing(lat, lon, band.zoom, inner, band.toM)) jobs.push({ z: band.zoom, ...t });
    inner = band.toM;
  }
  const { tiles, maxZ } = await loadTileSet(jobs, config, { demId: cfg.demId, concurrency: cfg.concurrency, timeoutSec: cfg.timeoutSec, onProgress });

  const sample = makeSampler(tiles);
  const heightAt = (la, lo, z) => {
    const { mx, my } = toMercator(la, lo);
    const world = TILE * 2 ** z;
    return sample(z, mx * world, my * world);
  };
  // 地点の標高は 5m メッシュを優先（無ければ読み込んだ 10m メッシュから）
  const site = await pointElevation({ lat, lon }, config, () => heightAt(lat, lon, cfg.bands[0].zoom));
  return { lat, lon, siteZ: site.z, siteSource: site.source, bands: cfg.bands, maxZ, tileCount: tiles.size, heightAt, sampleMercator: sample };
}

// ===== 2点を結ぶ線の標高（撮影地と被写体の地形の断面） =====

// 2点を結ぶ線（メルカトルの上の直線で近似）にかかるタイル。双一次の補間で隣の画素も使うので、その分も入れる
function tilesAlongLine(a, b, z) {
  const world = TILE * 2 ** z;
  const A = toMercator(a.lat, a.lon);
  const B = toMercator(b.lat, b.lon);
  const ax = A.mx * world;
  const ay = A.my * world;
  const bx = B.mx * world;
  const by = B.my * world;
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 4)); // 4画素ごと
  const n = 2 ** z;
  const set = new Map();
  for (let i = 0; i <= steps; i++) {
    const x = ax + ((bx - ax) * i) / steps;
    const y = ay + ((by - ay) * i) / steps;
    for (const dx of [-1, 1]) {
      for (const dy of [-1, 1]) {
        const tx = Math.floor((x + dx) / TILE);
        const ty = Math.floor((y + dy) / TILE);
        if (ty < 0 || ty >= n) continue;
        const xx = ((tx % n) + n) % n;
        set.set(`${xx}/${ty}`, { z, x: xx, y: ty });
      }
    }
  }
  return [...set.values()];
}

// 線の長さから、読み込む枚数が maxTiles を超えないいちばん細かいズームを選ぶ
export function sectionZoom(from, to, cfg) {
  for (let z = cfg.maxZoom; z > cfg.minZoom; z--) {
    if (tilesAlongLine(from, to, z).length <= cfg.maxTiles) return z;
  }
  return cfg.minZoom;
}

//   fetchSection(from, to, config, { onProgress })
//     → Promise<Section>  2点を結ぶ線にかかる標高タイルを読み込み、線の上の標高を引ける道具を返す
//       Section = { from, to, zoom, metersPerPixel（線の上での1画素の大きさ m）, fromZ, toZ（両端の標高 m。5mメッシュを優先）,
//                   fromSource, toSource, tileCount, heightAt(lat, lon) … その地点の標高（m。海・値なしは 0） }
export async function fetchSection(from, to, config, { onProgress } = {}) {
  const cfg = config.target;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ElevationError('通信できません（オフラインです）。');
  }
  const z = sectionZoom(from, to, cfg);
  const jobs = tilesAlongLine(from, to, z);
  const { tiles } = await loadTileSet(jobs, config, { demId: cfg.demId, concurrency: cfg.concurrency, timeoutSec: cfg.timeoutSec, onProgress });
  const sample = makeSampler(tiles);
  const world = TILE * 2 ** z;
  const heightAt = (la, lo) => {
    const { mx, my } = toMercator(la, lo);
    return sample(z, mx * world, my * world);
  };
  const [a, b] = await Promise.all([
    pointElevation(from, config, () => heightAt(from.lat, from.lon)),
    pointElevation(to, config, () => heightAt(to.lat, to.lon)),
  ]);
  return {
    from: { lat: from.lat, lon: from.lon },
    to: { lat: to.lat, lon: to.lon },
    zoom: z,
    metersPerPixel: tileMetersPerPixel((from.lat + to.lat) / 2, z),
    fromZ: a.z,
    toZ: b.z,
    fromSource: a.source,
    toSource: b.source,
    tileCount: tiles.size,
    heightAt,
  };
}
