// 大気質の取得：Open-Meteo の Air Quality API（https://open-meteo.com/en/docs/air-quality-api 、非商用は無料・キー不要）。
// 元のデータは Copernicus 大気監視サービス（CAMS）。画面には CAMS の利用条件の文言を出します（js/config.js の credits）。
//
//   fetchAirQuality({ lat, lon }, config, { force })
//     → Promise<{ times, values: { pm2_5, pm10, dust, aerosol_optical_depth }, grid, url, fetchedAt }>
//       values の形は天気（js/api/weather.js）と同じ：1時間ごとの配列、無い時刻は null。
//       日本では CAMS global（約45km・3時間ごと）の値で、間の時刻は Open-Meteo がつないだ値です。

import { getJson, fetchedAt, forget, isSaved } from './http.js';

export function airUrl({ lat, lon }, config) {
  const a = config.air;
  const params = new URLSearchParams({
    latitude: lat.toFixed(config.weather.coordDigits),
    longitude: lon.toFixed(config.weather.coordDigits),
    hourly: a.hourly.join(','),
    domains: a.domains,
    timezone: config.timeZone,
    timeformat: 'unixtime',
    past_days: String(a.pastDays),
    forecast_days: String(a.forecastDays),
  });
  return `${a.url}?${params}`;
}

export async function fetchAirQuality(location, config, { force = false } = {}) {
  const url = airUrl(location, config);
  if (force) forget(url);
  const body = await getJson(url, { cacheMin: config.air.cacheMin, timeoutSec: config.air.timeoutSec });
  const h = body?.hourly;
  if (!h || !Array.isArray(h.time)) throw new Error('大気質のデータの形が想定と違います');
  const times = h.time.map((t) => new Date(typeof t === 'number' ? t * 1000 : t));
  const values = {};
  for (const name of config.air.hourly) {
    const arr = Array.isArray(h[name]) ? h[name] : [];
    values[name] = times.map((_, i) => (arr[i] != null && Number.isFinite(arr[i]) ? arr[i] : null));
  }
  return {
    times,
    values,
    grid: { lat: body.latitude, lon: body.longitude },
    url,
    fetchedAt: new Date(fetchedAt(url) ?? Date.now()),
    saved: isSaved(url), // オフラインのため、保存した返事（0.17.0〜）
  };
}
