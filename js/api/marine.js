// 海の計算値の取得：Open-Meteo の Marine API（https://open-meteo.com/en/docs/marine-weather-api 、非商用は無料・キー不要）。
// 潮位・海面水温は Copernicus Marine Service（Météo-France の SMOC）、波は MFWAM・ECMWF WAM などが元のデータです。
// 画面には Copernicus Marine の利用条件の文言を出します（js/config.js の credits）。
//
//   fetchMarine({ lat, lon }, config, { force })
//     → Promise<{ times, values: { sea_level_height_msl, wave_height, ... }, grid, url, fetchedAt }>
//       values の形は天気（js/api/weather.js）と同じ：1時間ごとの配列、無い時刻は null。
//       grid … 値を取った海の格子点 { lat, lon }（いちばん近い海の格子。cell_selection=sea）
//
// 加工はしません（Open-Meteo が返した格子点の値をそのまま渡します）。海から遠いかどうかの判断は表示側（パネル）です。

import { getJson, fetchedAt, forget } from './http.js';

export function marineUrl({ lat, lon }, config) {
  const m = config.marine;
  const params = new URLSearchParams({
    latitude: lat.toFixed(config.weather.coordDigits),
    longitude: lon.toFixed(config.weather.coordDigits),
    hourly: m.hourly.join(','),
    cell_selection: m.cellSelection,
    timezone: config.timeZone,
    timeformat: 'unixtime',
    past_days: String(m.pastDays),
    forecast_days: String(m.forecastDays),
  });
  return `${m.url}?${params}`;
}

export async function fetchMarine(location, config, { force = false } = {}) {
  const url = marineUrl(location, config);
  if (force) forget(url);
  const body = await getJson(url, { cacheMin: config.marine.cacheMin, timeoutSec: config.marine.timeoutSec });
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
    url,
    fetchedAt: new Date(fetchedAt(url) ?? Date.now()),
  };
}
