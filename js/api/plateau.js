// PLATEAU（国土交通省の3D都市モデル）の建物を読み込みます（https://www.mlit.go.jp/plateau/ 、出典を画面に表示）。
//
//   findBuildingData({ lat, lon }, config)
//     → Promise<{ covered, code, areaName, dataset }>
//       地点の市区町村に建物のデータがあるかを調べる。
//       1. 国土地理院の逆ジオコーダーで、緯度・経度 → 市区町村コード（5桁）
//       2. PLATEAU のデータカタログ（GraphQL）で、その市区町村（政令市の区なら市全体も）の建物モデルを探す
//       dataset = { name, areaName, year, lod, texture, url（tileset.json） }。無ければ covered: false
//       配信は「試験運用」で URL が変わることがあるので、URL は決め打ちせず毎回カタログから引きます（同じ市区町村は覚えておく）
//
//   fetchBuildings({ lat, lon }, dataset, config, { onProgress })
//     → Promise<{ buildings, tiles, bytes, truncated }>
//       地点のまわり（config.buildings.radiusM）にかかる建物ファイル（b3dm）だけを読み、建物ごとの三角形にして返す。
//       buildings = [{ key, props, tri }]（tri は [経度, 緯度, 高さ] × 3 の並び。js/api/b3dm.js）
//       onProgress(読み終えた数, 全部の数)
//
// 3D Tiles は「木」の形をしていて、上のほうは粗く、葉（いちばん下）が細かい形です。
// 地点のまわりにかかる枝だけをたどり、葉のファイルだけを読みます（tileset.json が別の tileset.json を指していれば、それもたどる）。

import { parseB3dm, geodeticToEcef, ecefToGeodetic } from './b3dm.js';

export class PlateauError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ApiError'; // 画面にそのまま出せる日本語
  }
}

const DEG = Math.PI / 180;
const R = 6371008.8;
const jsonCache = new Map(); // url → Promise<json>
const areaCache = new Map(); // 市区町村コード → { at, result }
const b3dmCache = new Map(); // url → Promise<{ buildings }>（最後に読んだ地点の分だけ覚える）

// ===== 通信の道具 =====
// label … エラーの文に入れる「何を」（例：'建物のデータ'）
async function request(url, { timeoutSec, init = {}, as = 'json', label = '建物のデータ' }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutSec * 1000);
  let res;
  try {
    res = await fetch(url, { ...init, signal: ctrl.signal });
  } catch (err) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new PlateauError('通信できません（オフラインです）。電波のある場所でもう一度試してください。');
    }
    throw new PlateauError(err?.name === 'AbortError' ? `${label}の返事が来ませんでした（時間切れ）。` : `${label}を読み込めませんでした（通信エラー）。`);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const e = new PlateauError(`${label}を読み込めませんでした（エラー ${res.status}）。`);
    e.status = res.status;
    throw e;
  }
  try {
    return as === 'buffer' ? await res.arrayBuffer() : await res.json();
  } catch {
    throw new PlateauError(`受け取った${label}を読めませんでした。`);
  }
}

// ===== 1. 地点の市区町村 =====
async function municipalityCode({ lat, lon }, config) {
  const url = `${config.buildings.reverseGeocodeUrl}?lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`;
  const body = await request(url, { timeoutSec: 10, label: '地点の市区町村（国土地理院）' });
  const cd = body?.results?.muniCd;
  if (cd == null || String(cd).trim() === '') return null; // 海の上・日本の外
  return String(cd).trim().padStart(5, '0');
}

// ===== 2. データカタログ =====
const QUERY = `query Buildings($code: AreaCode!) {
  area(code: $code) {
    code
    name
    datasets(input: { includeTypes: ["bldg"] }) { ...D }
    ... on Ward { city { code name datasets(input: { includeTypes: ["bldg"], shallow: true }) { ...D } } }
  }
}
fragment D on PlateauDataset {
  id name year cityCode wardCode
  city { name }
  ward { name }
  items { format url lod texture }
}`;

async function catalogFor(code, config) {
  const hit = areaCache.get(code);
  if (hit && Date.now() - hit.at < config.buildings.catalogCacheMin * 60000) return hit.result;
  const body = await request(config.buildings.catalogUrl, {
    timeoutSec: 20,
    label: 'PLATEAU のデータカタログ',
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: { code } }),
    },
  });
  if (body?.errors?.length && !body?.data?.area) {
    console.warn('[plateau] カタログの返事にエラー', body.errors);
  }
  const area = body?.data?.area ?? null;
  const result = { area, datasets: [...(area?.datasets ?? []), ...(area?.city?.datasets ?? [])] };
  areaCache.set(code, { at: Date.now(), result });
  return result;
}

// 使うデータを1つ選ぶ：地点の区のもの → 新しい年度 → LOD（config.buildings.lodOrder の順）→ テクスチャなし
export function chooseDataset(datasets, code, config) {
  const lodRank = (lod) => {
    const i = config.buildings.lodOrder.indexOf(Number(lod));
    return i < 0 ? 99 : i;
  };
  const cands = [];
  for (const d of datasets ?? []) {
    if (!d) continue;
    const exact = d.wardCode === code || d.cityCode === code ? 0 : 1;
    for (const it of d.items ?? []) {
      if (!it?.url || !/3D ?TILES|CESIUM3DTILES/i.test(String(it.format))) continue;
      cands.push({
        name: d.name,
        areaName: [d.city?.name, d.ward?.name].filter(Boolean).join(' '),
        year: Number(d.year) || null,
        lod: it.lod ?? null,
        texture: it.texture === 'TEXTURE',
        url: it.url,
        rank: [exact, -(Number(d.year) || 0), lodRank(it.lod), it.texture === 'TEXTURE' ? 1 : 0],
      });
    }
  }
  cands.sort((a, b) => {
    for (let i = 0; i < a.rank.length; i++) if (a.rank[i] !== b.rank[i]) return a.rank[i] - b.rank[i];
    return 0;
  });
  const best = cands[0];
  if (!best) return null;
  const { rank, ...out } = best;
  return out;
}

export async function findBuildingData(location, config) {
  const code = await municipalityCode(location, config);
  if (!code) return { covered: false, code: null, areaName: null, dataset: null, reason: 'sea' };
  const { area, datasets } = await catalogFor(code, config);
  const dataset = chooseDataset(datasets, code, config);
  const areaName = dataset?.areaName || [area?.city?.name, area?.name].filter(Boolean).join(' ') || null;
  return { covered: Boolean(dataset), code, areaName, dataset, reason: dataset ? null : 'none' };
}

// ===== 3. 建物ファイル（b3dm）を選んで読む =====
function getJsonCached(url, timeoutSec) {
  if (!jsonCache.has(url)) {
    const job = request(url, { timeoutSec });
    jsonCache.set(url, job);
    job.catch(() => jsonCache.delete(url));
  }
  return jsonCache.get(url);
}

const mul4 = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
const apply4 = (t, x, y, z) => (t ? [t[0] * x + t[4] * y + t[8] * z + t[12], t[1] * x + t[5] * y + t[9] * z + t[13], t[2] * x + t[6] * y + t[10] * z + t[14]] : [x, y, z]);

// 範囲（bounding volume）が地点のまわりにかかるか。かかるなら地点からのおおよその距離（m）、かからなければ null
export function volumeDistance(bv, transform, site, radiusM) {
  if (!bv) return 0;
  if (Array.isArray(bv.region)) {
    // [西, 南, 東, 北（ラジアン）, 低い, 高い]
    const [w, s, e, n] = bv.region.map((v, i) => (i < 4 ? v / DEG : v));
    const cx = Math.max(w, Math.min(e, site.lon));
    const cy = Math.max(s, Math.min(n, site.lat));
    const d = Math.hypot((cx - site.lon) * Math.cos(site.lat * DEG), cy - site.lat) * DEG * R;
    return d <= radiusM ? d : null;
  }
  let center;
  let r;
  if (Array.isArray(bv.sphere)) {
    center = apply4(transform, bv.sphere[0], bv.sphere[1], bv.sphere[2]);
    r = bv.sphere[3];
  } else if (Array.isArray(bv.box)) {
    const b = bv.box;
    center = apply4(transform, b[0], b[1], b[2]);
    r = Math.hypot(b[3], b[4], b[5]) + Math.hypot(b[6], b[7], b[8]) + Math.hypot(b[9], b[10], b[11]);
  } else return 0;
  const g = ecefToGeodetic(center[0], center[1], center[2]);
  const s = geodeticToEcef(site.lat, site.lon, g.h);
  const d = Math.hypot(center[0] - s[0], center[1] - s[1], center[2] - s[2]);
  return d - r <= radiusM ? Math.max(0, d - r) : null;
}

// 木をたどって、地点のまわりにかかる葉のファイルを集める
async function collectLeaves(url, site, config) {
  const { radiusM, timeoutSec } = config.buildings;
  const leaves = [];
  let externals = 0;
  const walk = async (tile, base, parentT, parentRefine) => {
    if (!tile) return;
    const t = tile.transform ? mul4(parentT, tile.transform) : parentT;
    const dist = volumeDistance(tile.boundingVolume, t, site, radiusM);
    if (dist == null) return;
    const refine = String(tile.refine ?? parentRefine ?? 'REPLACE').toUpperCase();
    const content = tile.content ?? tile.contents?.[0] ?? null;
    const uri = content?.uri ?? content?.url ?? null;
    const kids = tile.children ?? [];
    if (uri) {
      const full = new URL(uri, base).href;
      if (/\.json(\?|$)/i.test(uri)) {
        // 別の tileset.json（木の続き）
        if (++externals > 200) return;
        const sub = await getJsonCached(full, timeoutSec);
        await walk(sub.root, full, t, refine);
      } else if (!kids.length || refine === 'ADD') {
        leaves.push({ url: full, transform: t ?? null, dist });
      }
    }
    for (const k of kids) await walk(k, base, t, refine);
  };
  const root = await getJsonCached(url, timeoutSec);
  await walk(root.root, url, null, 'REPLACE');
  leaves.sort((a, b) => a.dist - b.dist);
  return leaves;
}

// Draco（圧縮された形）を開く部品を CDN から読み込む（使うときだけ）
function dracoLoader(config) {
  return async () => {
    const { wrapper, wasm } = config.buildings.draco;
    if (!window.DracoDecoderModule) {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = wrapper;
        s.crossOrigin = 'anonymous';
        s.onload = resolve;
        s.onerror = () => reject(new PlateauError('圧縮された建物のデータを開く部品（Draco）を読み込めませんでした。'));
        document.head.appendChild(s);
      });
    }
    const wasmBinary = await request(wasm, { timeoutSec: 30, as: 'buffer', label: '圧縮された建物のデータを開く部品（Draco）' });
    return new Promise((resolve) => {
      window.DracoDecoderModule({ wasmBinary, onModuleLoaded: (m) => resolve(m) });
    });
  };
}

export async function fetchBuildings(site, dataset, config, { onProgress } = {}) {
  const { maxTiles, maxBytes, concurrency, timeoutSec } = config.buildings;
  const leaves = await collectLeaves(dataset.url, site, config);
  const list = leaves.slice(0, maxTiles);
  const truncated = leaves.length > list.length;
  const draco = dracoLoader(config);
  // 前の地点のファイルで、今回使わないものは忘れる（メモリを使いすぎないように）
  const want = new Set(list.map((l) => l.url));
  for (const k of b3dmCache.keys()) if (!want.has(k)) b3dmCache.delete(k);

  const buildings = [];
  let bytes = 0;
  let done = 0;
  let skipped = 0;
  let failed = 0;
  let lastError = null;
  onProgress?.(0, list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const leaf = list[next++];
      if (bytes > maxBytes) {
        skipped++;
        done++;
        onProgress?.(done, list.length);
        continue;
      }
      try {
        if (!b3dmCache.has(leaf.url)) {
          const job = request(leaf.url, { timeoutSec, as: 'buffer' }).then(async (buf) => {
            const res = await parseB3dm(buf, { transform: leaf.transform, draco });
            return { ...res, size: buf.byteLength };
          });
          b3dmCache.set(leaf.url, job);
          job.catch(() => b3dmCache.delete(leaf.url));
        }
        const res = await b3dmCache.get(leaf.url);
        bytes += res.size;
        for (const b of res.buildings) buildings.push({ key: `${leaf.url}#${b.batchId}`, props: b.props, tri: b.tri });
      } catch (err) {
        failed++;
        lastError = err;
        console.warn('[plateau] 建物のファイルを読めませんでした', leaf.url, err);
      }
      done++;
      onProgress?.(done, list.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker));
  if (list.length && failed === list.length) {
    throw lastError?.name === 'ApiError' ? lastError : new PlateauError('建物のデータを読み込めませんでした。');
  }
  return { buildings, tiles: list.length, bytes, truncated: truncated || skipped > 0, failed };
}
