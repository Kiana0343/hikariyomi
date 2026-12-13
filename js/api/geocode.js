// 地名検索（データ取得層）。地名・住所の文字から、緯度・経度の候補を探します。
//
//   searchPlaces(query, config) → Promise<[{ name, lat, lon, kind }]>
//     kind: 'coords'（座標をそのまま入れた）/ 'place'（地名・住所）
//
// 提供元は js/config.js の geocode.provider で選びます。今は国土地理院の地名検索（'gsi'）だけです。
//   国土地理院は「地理院地図用で、他のシステムからの利用は推奨しない・予告なく変わることがある」としているため、
//   個人利用の間だけ使い、一般公開の前に見直します（設計書の決定事項）。
//   別の提供元にするときは、PROVIDERS に同じ形の関数を足して、config の provider を変えるだけです。
//
// 「35.3606, 138.7274」のような座標や、Googleマップの URL（…/@35.36,138.72,…）は、通信せずにその場所を返します。

import { getJson } from './http.js';

const PROVIDERS = {
  // 国土地理院 地名検索：GeoJSON の Feature の配列が返る
  //   [{ geometry: { coordinates: [経度, 緯度] }, properties: { title: '富士山', addressCode: '' } }, …]
  async gsi(query, config) {
    const g = config.geocode;
    const url = `${g.gsiUrl}?q=${encodeURIComponent(query)}`;
    const body = await getJson(url, { cacheMin: g.cacheMin, timeoutSec: g.timeoutSec });
    if (!Array.isArray(body)) return [];
    const out = [];
    const seen = new Set();
    for (const f of body) {
      const [lon, lat] = f?.geometry?.coordinates ?? [];
      const name = String(f?.properties?.title ?? '').trim();
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const key = `${name}|${lat.toFixed(4)}|${lon.toFixed(4)}`; // 同じ名前・同じ場所の重複を除く
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name, lat, lon, kind: 'place' });
      if (out.length >= g.maxResults) break;
    }
    return out;
  },
};

export async function searchPlaces(query, config) {
  const q = String(query ?? '').trim();
  if (!q) return [];
  const coords = parseCoords(q);
  if (coords) return [{ name: `${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}`, ...coords, kind: 'coords' }];
  const provider = PROVIDERS[config.geocode.provider];
  if (!provider) throw new Error(`地名検索の提供元が見つかりません: ${config.geocode.provider}`);
  return provider(q, config);
}

// 文字の中から「緯度, 経度」を読み取る。読めなければ null
//   35.3606, 138.7274 ／ 35.3606 138.7274 ／ 北緯35.3606 東経138.7274 ／ https://www.google.com/maps/@35.36,138.72,15z
export function parseCoords(text) {
  const s = String(text).replace(/[，、]/g, ',').replace(/[０-９．－]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  const at = /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(s); // Googleマップの URL
  const plain = /^\s*(?:北緯|N)?\s*(-?\d{1,2}(?:\.\d+)?)\s*°?\s*(?:N)?\s*[,\s]\s*(?:東経|E)?\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*(?:E)?\s*$/i.exec(s);
  const m = at ?? plain;
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  // 「2026 12」のような、座標らしくない数字の組は除く（小数点が無いものは受け付けない）
  if (!at && !(/\./.test(m[1]) && /\./.test(m[2]))) return null;
  return { lat, lon };
}
