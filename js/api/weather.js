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
//   fetchPathClouds(points, config, { force })
//     → Promise<{ points: [{ ...points[i], times, values, sources, used, grid }], fetchedAt, url }>
//     … 朝焼け・夕焼けの「光の通り道」（日の出・日の入りの方角に 100km・250km 進んだ地点など）の雲。
//       何地点でも1回の通信で頼む（Open-Meteo は緯度・経度をカンマで並べると、地点ごとの返事を配列で返す）。
//       まとめて頼んで断られたときは、1地点ずつ頼み直す。
//
//   fetchProfile(location, config, { force })
//     … 上空の気温・湿度・高さ（気圧面ごと。霧・雲海の目安に使う。下の方に説明）
//       項目とモデルは config.glow.pathHourly・pathModels
//
// 複数のモデルを頼むと、返事の項目名の後ろにモデル名が付きます（例：temperature_2m_jma_seamless）。
// モデルが1つのときは付かないので、両方の形に対応しています。

import { getJson, fetchedAt, forget, isSaved } from './http.js';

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
  return { ...normalize(body, config), url, fetchedAt: new Date(fetchedAt(url) ?? Date.now()), saved: isSaved(url) };
}

// 返事の JSON を、モデルをまとめた形に直す。
// models・names を渡すと、config.weather の代わりにそれを使う（光の通り道の雲など、別の頼み方をしたとき）
export function normalize(body, config, { models = config.weather.models, names = config.weather.hourly } = {}) {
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

// ===== 光の通り道の雲（朝焼け・夕焼けの目安に使う） =====
export function pathCloudUrl(points, config) {
  const w = config.weather;
  const g = config.glow;
  const d = g.pathCoordDigits;
  const params = new URLSearchParams({
    latitude: points.map((p) => p.lat.toFixed(d)).join(','),
    longitude: points.map((p) => p.lon.toFixed(d)).join(','),
    hourly: g.pathHourly.join(','),
    models: g.pathModels.join(','),
    // 複数地点のときは、高さも地点の数だけカンマで並べる（数が合わないと Open-Meteo がエラーを返す）
    elevation: points.map(() => w.elevation).join(','),
    cell_selection: w.cellSelection,
    timezone: config.timeZone,
    timeformat: 'unixtime',
    past_days: String(w.pastDays),
    forecast_days: String(w.forecastDays),
  });
  return `${w.url}?${params}`;
}

export async function fetchPathClouds(points, config, { force = false } = {}) {
  if (!points?.length) throw new Error('地点がありません');
  const opts = { models: config.glow.pathModels, names: config.glow.pathHourly };
  const ask = async (pts) => {
    const url = pathCloudUrl(pts, config);
    if (force) forget(url);
    const body = await getJson(url, { cacheMin: config.weather.cacheMin, timeoutSec: config.weather.timeoutSec });
    // 1地点だけのときは配列でなく1つの返事になる
    const list = Array.isArray(body) ? body : [body];
    if (list.length !== pts.length) throw new Error('光の通り道の雲：返事の地点の数が合いません');
    return { list, url };
  };
  let list;
  let url;
  try {
    ({ list, url } = await ask(points));
  } catch (err) {
    // まとめて頼めなかったとき（問い合わせの形を受け付けてもらえない等）は、1地点ずつ頼み直す
    if (points.length === 1 || !(err?.status >= 400 && err.status < 500 && err.status !== 429)) throw err;
    console.warn('[weather] 光の通り道の雲をまとめて取れなかったので、1地点ずつ取り直します', err);
    const parts = await Promise.all(points.map((p) => ask([p])));
    list = parts.map((x) => x.list[0]);
    url = parts[0].url;
  }
  return {
    points: points.map((p, i) => ({ ...p, ...normalize(list[i], config, opts) })),
    url,
    fetchedAt: new Date(fetchedAt(url) ?? Date.now()),
    saved: isSaved(url),
  };
}

// ===== 上空の気温・湿度（霧・雲海の目安に使う） =====
//   fetchProfile({ lat, lon }, config, { force })
//     → Promise<{ times, values, sources, used, grid, levels, url, fetchedAt }>
//       values の項目名は Open-Meteo のまま（temperature_925hPa・relative_humidity_925hPa・geopotential_height_925hPa など）
//       levels … 頼んだ気圧面（hPa）の一覧（config.fog.pressureLevels）
export function profileNames(config) {
  const out = [];
  for (const p of config.fog.pressureLevels) {
    out.push(`temperature_${p}hPa`, `relative_humidity_${p}hPa`, `geopotential_height_${p}hPa`);
  }
  return out;
}

export function profileUrl({ lat, lon }, config) {
  const w = config.weather;
  const params = new URLSearchParams({
    latitude: lat.toFixed(w.coordDigits),
    longitude: lon.toFixed(w.coordDigits),
    hourly: profileNames(config).join(','),
    models: config.fog.models.join(','),
    elevation: w.elevation,
    cell_selection: w.cellSelection,
    timezone: config.timeZone,
    timeformat: 'unixtime',
    past_days: String(w.pastDays),
    forecast_days: String(w.forecastDays),
  });
  return `${w.url}?${params}`;
}

export async function fetchProfile(location, config, { force = false } = {}) {
  const url = profileUrl(location, config);
  if (force) forget(url);
  const body = await getJson(url, { cacheMin: config.weather.cacheMin, timeoutSec: config.weather.timeoutSec });
  const data = normalize(body, config, { models: config.fog.models, names: profileNames(config) });
  return { ...data, levels: [...config.fog.pressureLevels], url, fetchedAt: new Date(fetchedAt(url) ?? Date.now()), saved: isSaved(url) };
}
