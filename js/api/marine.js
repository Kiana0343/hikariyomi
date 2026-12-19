// 海の計算値の取得：Open-Meteo の Marine API（https://open-meteo.com/en/docs/marine-weather-api 、非商用は無料・キー不要）。
// 潮位・海面水温は Copernicus Marine Service（Météo-France の SMOC）、波は MFWAM・ECMWF WAM などが元のデータです。
// 画面には Copernicus Marine の利用条件の文言を出します（js/config.js の credits）。
//
//   fetchMarine({ lat, lon }, config, { force })
//     → Promise<{ times, values: { sea_level_height_msl, wave_height, ... }, grid, url, fetchedAt }>
//       values の形は天気（js/api/weather.js）と同じ：1時間ごとの配列、無い時刻は null。
//       grid … 値を取った海の格子点 { lat, lon }（いちばん近い海の格子。cell_selection=sea）
//
//       searched … いちばん近い海の格子に潮位が無く、まわりを探し直して見つけた格子点の値なら true
//
// 加工はしません（Open-Meteo が返した格子点の値をそのまま渡します）。海から遠いかどうかの判断は表示側（パネル）です。

import { getJson, fetchedAt, forget, isSaved } from './http.js';

export function marineUrl({ lat, lon }, config) {
  return marineUrlMany([{ lat, lon }], config);
}

// 何地点かをまとめて1回で問い合わせる URL（Open-Meteo は緯度・経度をカンマ区切りで並べられる。返事は配列）
function marineUrlMany(points, config) {
  const m = config.marine;
  const d = config.weather.coordDigits;
  const params = new URLSearchParams({
    latitude: points.map((p) => p.lat.toFixed(d)).join(','),
    longitude: points.map((p) => p.lon.toFixed(d)).join(','),
    hourly: m.hourly.join(','),
    cell_selection: m.cellSelection,
    timezone: config.timeZone,
    timeformat: 'unixtime',
    past_days: String(m.pastDays),
    forecast_days: String(m.forecastDays),
  });
  return `${m.url}?${params}`;
}

// 返事の1地点ぶん → { times, values, grid }
function parseOne(body, config) {
  const h = body?.hourly;
  if (!h || !Array.isArray(h.time)) throw new Error('海の計算値のデータの形が想定と違います');
  const times = h.time.map((t) => new Date(typeof t === 'number' ? t * 1000 : t));
  const values = {};
  for (const name of config.marine.hourly) {
    const arr = Array.isArray(h[name]) ? h[name] : [];
    values[name] = times.map((_, i) => (arr[i] != null && Number.isFinite(arr[i]) ? arr[i] : null));
  }
  return {
    times,
    values,
    grid: Number.isFinite(body.latitude) && Number.isFinite(body.longitude) ? { lat: body.latitude, lon: body.longitude } : null,
  };
}

const hasSeaLevel = (one) => one.values.sea_level_height_msl?.some((v) => v != null);

// 地点のまわりの探し直す点（8方位 × config.marine.searchKm の距離）
function ringPoints({ lat, lon }, config) {
  const out = [];
  for (const km of config.marine.searchKm) {
    for (let a = 0; a < 360; a += 45) {
      const r = (a * Math.PI) / 180;
      out.push({
        lat: lat + (km / 111.32) * Math.cos(r),
        lon: lon + (km / (111.32 * Math.cos((lat * Math.PI) / 180))) * Math.sin(r),
      });
    }
  }
  return out;
}

// 2地点の距離の2乗（近さの比べ合いだけに使う。単位はおおよそ km²）
function dist2(a, b) {
  const dy = (a.lat - b.lat) * 111.32;
  const dx = (a.lon - b.lon) * 111.32 * Math.cos((a.lat * Math.PI) / 180);
  return dx * dx + dy * dy;
}

export async function fetchMarine(location, config, { force = false } = {}) {
  const m = config.marine;
  const url = marineUrl(location, config);
  if (force) forget(url);
  let one = parseOne(await getJson(url, { cacheMin: m.cacheMin, timeoutSec: m.timeoutSec }), config);
  let usedUrl = url;
  let searched = false;

  // 潮位が空のとき：Open-Meteo は海の格子を探す範囲が狭く、海岸から少し離れた地点では空の値を返すことがある。
  // まわりの点をまとめて問い合わせ、潮位のある格子点のうち、地点にいちばん近いものを使う（値は格子点のまま。混ぜたりつないだりしない）
  if (!hasSeaLevel(one) && m.searchKm?.length) {
    const ringUrl = marineUrlMany(ringPoints(location, config), config);
    if (force) forget(ringUrl);
    try {
      const body = await getJson(ringUrl, { cacheMin: m.cacheMin, timeoutSec: m.timeoutSec });
      const list = (Array.isArray(body) ? body : [body]).map((b) => {
        try {
          return parseOne(b, config);
        } catch {
          return null;
        }
      });
      const best = list
        .filter((x) => x && x.grid && hasSeaLevel(x))
        .sort((a, b) => dist2(location, a.grid) - dist2(location, b.grid))[0];
      if (best) {
        one = best;
        usedUrl = ringUrl;
        searched = true;
      }
    } catch (err) {
      console.warn('[marine] まわりの海の格子点を探し直せませんでした', err);
    }
  }

  return {
    ...one,
    searched, // true … まわりを探し直して見つけた格子点の値
    url: usedUrl,
    fetchedAt: new Date(fetchedAt(usedUrl) ?? Date.now()),
    saved: isSaved(usedUrl), // オフラインのため、保存した返事（0.17.0〜）
  };
}
