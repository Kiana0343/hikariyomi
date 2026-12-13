// 天気の取得：Open-Meteo（https://open-meteo.com/ 、非商用は無料・キー不要、CC BY 4.0）。
//
//   fetchHourlyWeather({ lat, lon }, config, { force })
//     → Promise<{
//         times:   Date[]                 1時間ごとの時刻（その時刻ちょうどの値。降水量だけは「その前の1時間」の量）
//         values:  { 項目名: number[] }   モデルをまとめた値（無い時刻は null）
//         sources: { 項目名: string[] }   各時刻の値をどのモデルから取ったか（モデル名。無ければ null）
//         used:    { 項目名: string[] }   その項目で使ったモデルの一覧（優先順）
//         grid:    { lat, lon, elevation } 値の格子点（いちばん近い格子の中心と、その平均の高さ）
//         fetchedAt: Date                 取得した時刻
//         url:     string                 問い合わせた URL（取り直すときに使う）
//       }>
//
// 1回の通信で、config.weather.models に並べたモデル（気象庁モデル → 自動選択）を同時に受け取り、
// 項目ごと・時刻ごとに「優先順で最初に値があるモデル」の値を使います。
// 気象庁モデルには視程・降水確率・突風が無いので、そこだけ自動選択の値になります。
//
// 気象業務法への配慮で、標高による補正を切り（elevation=nan）、いちばん近い格子を使います
// （cell_selection=nearest）。理由は js/config.js の weather.elevation のところに書いています。
//
// 複数のモデルを頼むと、返事の項目名の後ろにモデル名が付きます（例：temperature_2m_jma_seamless）。
// モデルが1つのときは付かないので、両方の形に対応しています。

import { getJson, fetchedAt, forget } from './http.js';

export function weatherUrl({ lat, lon }, config) {
  const w = config.weather;
  const params = new URLSearchParams({
    latitude: lat.toFixed(w.coordDigits),
    longitude: lon.toFixed(w.coordDigits),
    hourly: w.hourly.join(','),
    models: w.models.join(','),
    elevation: w.elevation,
    cell_selection: w.cellSelection,
    wind_speed_unit: w.windSpeedUnit,
    timezone: config.timeZone,
    timeformat: 'unixtime',
    past_days: String(w.pastDays),
    forecast_days: String(w.forecastDays),
  });
  return `${w.url}?${params}`;
}

export async function fetchHourlyWeather(location, config, { force = false } = {}) {
  const url = weatherUrl(location, config);
  if (force) forget(url);
  const body = await getJson(url, { cacheMin: config.weather.cacheMin, timeoutSec: config.weather.timeoutSec });
  return { ...normalize(body, config), url, fetchedAt: new Date(fetchedAt(url) ?? Date.now()) };
}

// 返事の JSON を、モデルをまとめた形に直す
export function normalize(body, config) {
  const { models, hourly: names } = config.weather;
  const h = body?.hourly;
  if (!h || !Array.isArray(h.time)) throw new Error('天気のデータの形が想定と違います');
  const times = h.time.map((t) => new Date(typeof t === 'number' ? t * 1000 : t));
  const values = {};
  const sources = {};
  const used = {};
  for (const name of names) {
    // モデルごとの配列（優先順）
    const series = models
      .map((m) => ({ model: m, arr: h[`${name}_${m}`] ?? (models.length === 1 ? h[name] : undefined) }))
      .filter((s) => Array.isArray(s.arr));
    if (!series.length && Array.isArray(h[name])) series.push({ model: models[0], arr: h[name] });
    const v = new Array(times.length).fill(null);
    const src = new Array(times.length).fill(null);
    const usedSet = new Set();
    for (let i = 0; i < times.length; i++) {
      for (const s of series) {
        const x = s.arr[i];
        if (x != null && Number.isFinite(x)) {
          v[i] = x;
          src[i] = s.model;
          usedSet.add(s.model);
          break;
        }
      }
    }
    values[name] = v;
    sources[name] = src;
    used[name] = models.filter((m) => usedSet.has(m));
  }
  return {
    times,
    values,
    sources,
    used,
    grid: { lat: body.latitude, lon: body.longitude, elevation: body.elevation },
  };
}
