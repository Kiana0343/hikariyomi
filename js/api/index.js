// データ取得層の入口です。パネルには ctx.api として渡されます。
//
//   ctx.api.weather.hourly({ lat, lon }, { force })
//     … 1時間ごとの天気（Open-Meteo。js/api/weather.js）。force: true で保存分を使わずに取り直す
//   ctx.api.geocode.search('富士山')
//     … 地名検索（国土地理院。js/api/geocode.js）。[{ name, lat, lon, kind }]
//
// ここは通信だけで、計算や表示はしません。提供元を変えたいときは、このフォルダのファイルだけを差し替えます。

import { fetchHourlyWeather } from './weather.js';
import { searchPlaces } from './geocode.js';

export function createApi(config) {
  return {
    weather: {
      hourly: (location, opts) => fetchHourlyWeather(location, config, opts),
    },
    geocode: {
      search: (query) => searchPlaces(query, config),
    },
  };
}
