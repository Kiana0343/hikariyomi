// 地点の標高：国土地理院の標高タイル（https://maps.gsi.go.jp/development/ichiran.html#dem 、出典を画面に表示）。
//
//   fetchElevation({ lat, lon }, config)
//     → Promise<{ elevation: number|null（m、海抜）, source: { id, zoom, label }|null }>
//       config.elevation.sources を上から順に試し、値のある最初のものを使う（5mメッシュ → 10mメッシュ）。
//       日本の外や海の上など、どれにも値が無ければ elevation: null
//
// 標高タイルは 256×256 の PNG 画像で、1つの画素の色（R・G・B）が標高を表します（国土地理院の仕様）：
//   x = R×65536 + G×256 + B
//   x < 2^23 なら 標高 = x × 0.01 m、x > 2^23 なら 標高 = (x − 2^24) × 0.01 m、x = 2^23 は「値なし」
// 画像を canvas に描いて、その画素の色を読みます（地理院のタイルは他のサイトからの読み取りを許可しています）。
// 同じタイルは覚えておき、近くの地点ではもう一度取りにいきません。フェーズ3（地形と影）でもこの読み方を使います。

const tileCache = new Map(); // url → Promise<Uint8ClampedArray|null>（RGBA の並び）
const MAX_TILES = 64;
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

function loadTile(url, timeoutSec) {
  if (tileCache.has(url)) return tileCache.get(url);
  const job = new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => {
      img.src = '';
      reject(new ElevationError('標高を読み込めませんでした（時間切れ）。'));
    }, timeoutSec * 1000);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = TILE;
        canvas.height = TILE;
        const c2d = canvas.getContext('2d', { willReadFrequently: true });
        c2d.drawImage(img, 0, 0);
        resolve(c2d.getImageData(0, 0, TILE, TILE).data);
      } catch (err) {
        reject(new ElevationError('標高の画像を読めませんでした。'));
      }
    };
    // 404（その場所にタイルが無い：海の上・日本の外など）も、ここに来る
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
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
