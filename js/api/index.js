// データ取得層の入口です。パネルには ctx.api として渡されます。
//
//   ctx.api.weather.hourly({ lat, lon }, { force })
//     … 1時間ごとの天気（Open-Meteo。js/api/weather.js）。force: true で保存分を使わずに取り直す
//   ctx.api.weather.pathClouds([{ lat, lon, ... }], { force })
//     … 何地点かの雲（朝焼け・夕焼けの「光の通り道」。js/api/weather.js）
//   ctx.api.weather.profile({ lat, lon }, { force })
//     … 上空の気温・湿度・高さ（気圧面ごと。霧・雲海。js/api/weather.js）
//   ctx.api.air.hourly({ lat, lon }, { force })
//     … 大気質：PM2.5・PM10・黄砂・エアロゾルの量（Open-Meteo Air Quality＝CAMS。js/api/air.js）
//   ctx.api.marine.hourly({ lat, lon }, { force })
//     … 海の計算値：潮位・波・海面水温（Open-Meteo Marine＝Copernicus Marine ほか。js/api/marine.js）
//   ctx.api.elevation.at({ lat, lon })
//     … 地点の標高（国土地理院の標高タイル。js/api/elevation.js）。{ elevation, source }
//   ctx.api.elevation.terrain({ lat, lon }, { onProgress })
//     … 地点のまわり（150km 先まで）の標高をまとめて読み込み、どこの標高でも引ける道具を返す（山の稜線。js/api/elevation.js）
//   ctx.api.elevation.section(from, to, { onProgress })
//     … 撮影地と被写体を結ぶ線の標高を読み込む（地形の断面・見通し。js/api/elevation.js）
//   ctx.api.buildings.find({ lat, lon })
//     … 地点の市区町村に PLATEAU の建物データがあるか（国土地理院の逆ジオコーダー＋PLATEAU データカタログ。js/api/plateau.js）
//   ctx.api.buildings.load({ lat, lon }, dataset, { onProgress })
//     … 地点のまわりの建物（3D Tiles の b3dm）を読み、建物ごとの三角形にする（js/api/plateau.js・b3dm.js）
//   ctx.api.jma.forecast({ lat, lon }, { force })
//     … 気象庁の天気予報（府県天気予報＋週間天気予報。地点の予報区の日ごとの天気・降水確率・気温。js/api/jma.js。0.20.0〜）
//   ctx.api.geocode.search('富士山')
//     … 地名検索（国土地理院。js/api/geocode.js）。[{ name, lat, lon, kind }]
//
// ここは通信だけで、計算や表示はしません。提供元を変えたいときは、このフォルダのファイルだけを差し替えます。

import { fetchHourlyWeather, fetchPathClouds, fetchProfile } from './weather.js';
import { fetchElevation, fetchSection, fetchTerrain } from './elevation.js';
import { fetchAirQuality } from './air.js';
import { fetchMarine } from './marine.js';
import { searchPlaces } from './geocode.js';
import { findBuildingData, fetchBuildings } from './plateau.js';
import { fetchJmaForecast } from './jma.js';

export function createApi(config) {
  return {
    weather: {
      hourly: (location, opts) => fetchHourlyWeather(location, config, opts),
      pathClouds: (points, opts) => fetchPathClouds(points, config, opts),
      profile: (location, opts) => fetchProfile(location, config, opts),
    },
    air: {
      hourly: (location, opts) => fetchAirQuality(location, config, opts),
    },
    marine: {
      hourly: (location, opts) => fetchMarine(location, config, opts),
    },
    elevation: {
      at: (location) => fetchElevation(location, config),
      terrain: (location, opts) => fetchTerrain(location, config, opts),
      section: (from, to, opts) => fetchSection(from, to, config, opts),
    },
    geocode: {
      search: (query) => searchPlaces(query, config),
    },
    jma: {
      forecast: (location, opts) => fetchJmaForecast(location, config, opts),
    },
    buildings: {
      find: (location) => findBuildingData(location, config),
      load: (location, dataset, opts) => fetchBuildings(location, dataset, config, opts),
    },
  };
}
