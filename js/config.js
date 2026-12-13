// ヒカリヨミの設定をすべてここに集めます。
// 色・API の URL・しきい値・バージョン番号などを変えたいときは、このファイルだけを書き換えてください。

export const CONFIG = {
  appName: 'ヒカリヨミ',
  version: '0.6.0',

  // 外部ライブラリ（jsDelivr からバージョンを固定して読み込む）
  cdn: {
    maplibreJs: 'https://cdn.jsdelivr.net/npm/maplibre-gl@6.22.0/dist/maplibre-gl.mjs',
    maplibreCss: 'https://cdn.jsdelivr.net/npm/maplibre-gl@6.22.0/dist/maplibre-gl.css',
    // 天文計算（太陽・月）。js/calc/astro-engine.js だけがこれを読み込みます
    astronomy: 'https://cdn.jsdelivr.net/npm/astronomy-engine@2.1.19/esm/astronomy.js',
  },

  // 時刻の表示（当面は日本時間で固定）
  timeZone: 'Asia/Tokyo',

  // 「今の時刻」で表示しているとき、何秒ごとに時刻を進めるか
  nowRefreshSec: 60,

  // 天文計算の決まりごと（国立天文台 暦計算室と同じ定義にそろえています）
  astro: {
    // 地平線近くでの大気差（光が曲がって、実際より高く見える量）：35分8秒
    refractionDeg: (35 + 8 / 60) / 60,
    // 太陽の半径（km）。日の出入りは「太陽の上の縁」が地平線に接する時刻なので、見かけの大きさの計算に使う
    sunRadiusKm: 696000,
    // 観測地の高さ（m）。今は 0（海面の高さの平らな地平線）。山の影はフェーズ3で扱う
    observerHeightM: 0,
  },

  // 太陽の高さ（度）による光の区分。数字はどれも「太陽の中心の高さ」で、大気差は含みません
  sunPhases: {
    goldenUpper: 6,    // ゴールデンアワー：この高さより下〜blueUpper まで
    blueUpper: -4,     // ブルーアワー：この高さ〜blueLower まで
    blueLower: -6,
    civil: -6,         // 市民薄明
    nautical: -12,     // 航海薄明
    astronomical: -18, // 天文薄明（これより暗いと「夜」）
  },

  // 時刻バー（日付とタイムスライダー）
  timeControl: {
    stepMin: 1, // スライダーの刻み（分）。キーボードの ← → でもこの刻みで動く
    pageStepMin: 60, // キーボードの PageUp / PageDown で動く量（分）
  },

  // 地図に描く太陽・月の線（js/map/overlays.js が使う）
  // 軌道は「空を真上から見た図」として描きます：地点（中心）からの距離が、
  //   地平線（高さ0°）→ 円のふち、真上（90°）→ 中心
  // になるので、中心に近いほど高い位置です。線の長さは画面の大きさに合わせ、ズームしても同じ見た目にします。
  mapOverlay: {
    skyRadius: { ratio: 0.36, minPx: 90, maxPx: 190 }, // 地平線の円の半径：画面の短い辺に対する割合と、上下限（px）
    rayLengthRatio: 1.5, // 方向線の長さ：画面の長い辺に対する割合（画面の端まで届く長さ）
    // 出・入りの時刻の札の位置：地平線の円からどれだけ外か（gap）と、線の左右どちらへずらすか（shift、px）。
    // 太陽と月の出入りが同じ向きでも札が重ならないよう、線をはさんで反対側に置く
    label: { gapPx: 26, shiftPx: { sun: -14, moon: 14 } },
    hourLabelEvery: 3, // 軌道の上の点は1時間ごと。数字はこの時間おきに付ける
    // 線・点の見た目。type: line（線）/ circle（点）。casing は線のふち取り（航空写真の上でも見えるように）
    styles: {
      'sky-ring': { type: 'line', color: '#1C2230', width: 1.2, opacity: 0.45, dash: [2, 2] },
      'sun-riseset': { type: 'line', color: '#E2A13B', width: 2, casing: 'rgba(28,34,48,0.55)' },
      'moon-riseset': { type: 'line', color: '#5B7BA6', width: 2, casing: 'rgba(255,255,255,0.8)' },
      'sun-path': { type: 'line', color: '#E2A13B', width: 3.5, casing: 'rgba(28,34,48,0.55)' },
      'moon-path': { type: 'line', color: '#5B7BA6', width: 3, casing: 'rgba(255,255,255,0.8)' },
      'moon-now': { type: 'line', color: '#44628C', width: 4, casing: 'rgba(255,255,255,0.85)' },
      'sun-now': { type: 'line', color: '#D08A1E', width: 4.5, casing: 'rgba(28,34,48,0.6)' },
      'moon-hour': { type: 'circle', color: '#FFFFFF', radius: 3, stroke: '#44628C' },
      'sun-hour': { type: 'circle', color: '#FFFFFF', radius: 3, stroke: '#B07614' },
    },
    // 表示モードごとに上書きする色（書いた項目だけ styles を上書き）。暗い地図の上でも見えるように
    themeStyles: {
      dark: {
        'sky-ring': { color: '#EDE8DE', opacity: 0.4 },
        'sun-riseset': { casing: 'rgba(0,0,0,0.6)' },
        'sun-path': { casing: 'rgba(0,0,0,0.6)' },
        'sun-now': { color: '#F0B24E', casing: 'rgba(0,0,0,0.65)' },
        'moon-riseset': { color: '#8FA9CF', casing: 'rgba(0,0,0,0.6)' },
        'moon-path': { color: '#8FA9CF', casing: 'rgba(0,0,0,0.6)' },
        'moon-now': { color: '#A9C0E0', casing: 'rgba(0,0,0,0.65)' },
        'moon-hour': { color: '#1C2230', stroke: '#A9C0E0' },
        'sun-hour': { color: '#1C2230', stroke: '#F0B24E' },
      },
      // ナイトは赤いフィルターで赤一色になるので、明るさの差で見分けられる色にしておく（ダークと同じ）
      night: 'dark',
    },
    dash: [2, 1.6], // 地平線の下にあるとき（点線）の模様：線の太さに対する倍率
    belowOpacity: 0.55, // 地平線の下にあるときの濃さ
  },

  // 天気（Open-Meteo）。通信は js/api/weather.js、判定は js/calc/weather.js、表示は js/panels/weather/
  weather: {
    url: 'https://api.open-meteo.com/v1/forecast',
    // 優先するモデルの順。気象庁モデル（MSM・GSMを自動でつなぐ jma_seamless）を基本にし、
    // 気象庁モデルにない項目（視程・降水確率・突風）は best_match（Open-Meteo の自動選択）で補う
    models: ['jma_seamless', 'best_match'],
    modelLabels: {
      jma_seamless: '気象庁モデル（MSM・GSM）',
      best_match: 'Open-Meteo 自動選択',
    },
    // 取得する1時間ごとの項目（Open-Meteo の名前）
    hourly: [
      'weather_code', 'temperature_2m', 'precipitation_probability', 'precipitation',
      'cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high',
      'visibility', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m',
      'relative_humidity_2m', 'dew_point_2m', 'is_day',
    ],
    // 気象業務法への配慮（気象庁Q&A：GPVは「そのまま」なら表示してよいが、高度による補正や
    // 空間内挿をした値を「特定地点の予報」として出すと独自の予報＝許可が必要）。
    // そこで Open-Meteo の加工を切り、いちばん近い格子の計算値をそのまま受け取る。
    elevation: 'nan', // 'nan' ＝ 標高による補正（ダウンスケーリング）をしない。格子の平均の高さの値になる
    cellSelection: 'nearest', // いちばん近い格子を使う（既定の 'land' は標高の近い陸の格子を探す）
    // 画面に出す注意書きと、気象庁の公式の予報・警報へのリンク
    notice: '数値予報モデル（気象庁ほか）の計算値をそのまま表示しています。大きな誤差を含むことがあります。気象庁が発表する天気予報ではありません。お出かけの判断や防災には、気象庁の天気予報・警報をご確認ください。',
    officialLinks: [
      { label: '気象庁の天気予報', url: 'https://www.jma.go.jp/bosai/forecast/' },
      { label: '気象庁の警報・注意報', url: 'https://www.jma.go.jp/bosai/warning/' },
    ],
    windSpeedUnit: 'ms', // 風速は m/s
    pastDays: 1, // 昨日のぶんも取る（日付を1日戻しても見られるように）
    forecastDays: 11, // 気象庁モデル（GSM）が出している日数
    cacheMin: 30, // 同じ地点はこの分数のあいだ取り直さない
    timeoutSec: 15, // この秒数で返事がなければあきらめる
    coordDigits: 2, // 地点をこの桁（小数点以下。2桁 ≒ 1km）に丸めて問い合わせる。近くを選び直しても同じ計算値を使い回す
    // 判定のしきい値（js/calc/weather.js）
    visibility: { fogM: 1000, mistM: 5000, clearM: 20000 }, // 霧 / もや・霞み / よく見える
    wind: { calmMs: 2, breezyMs: 5, strongMs: 10 }, // 弱い / やや強い / 強い（三脚の注意はフェーズ2）
    dewSpreadWarnC: 2, // 気温と露点の差がこれ以下なら「結露・霧に注意」
    // 雲の層のおおよその高さ（図の目盛り用。気象庁・WMOの区分の目安）
    cloudLayers: [
      { key: 'high', label: '高層', note: '6km より上（巻雲・巻層雲）' },
      { key: 'mid', label: '中層', note: '2〜6km（高積雲・高層雲）' },
      { key: 'low', label: '低層', note: '2km より下（層積雲・霧）' },
    ],
  },

  // 太陽・月の高度グラフの縦軸（度）
  altitudeChart: { min: -24, max: 90, stepMin: 10 },

  // 表示モード（js/ui/theme.js）。auto は端末の設定（ライト／ダーク）に合わせる
  //   色そのものは css/theme.css（画面）と下の mapTheme（背景地図）・mapOverlay.themeStyles（地図の線）で決めます
  theme: {
    default: 'auto',
    options: [
      { id: 'auto', label: '自動（端末に合わせる）' },
      { id: 'light', label: 'ライト' },
      { id: 'dark', label: 'ダーク' },
      { id: 'night', label: 'ナイト（赤）', note: '暗い場所で目を慣らしたまま使うための赤一色の画面' },
    ],
    // ブラウザの上下の帯の色（<meta name="theme-color">）
    metaColor: { light: '#F3EEE4', dark: '#12161F', night: '#000000' },
  },

  // 背景地図の色の調整（MapLibre の raster の見た目。0〜1）。地図に描く太陽・月の線には効きません
  //   invert: true … 白黒を反転して暗い地図にする（道路や文字の多い地図向け）。色合いは hueRotate で戻す
  mapTheme: {
    light: { brightnessMin: 0, brightnessMax: 1, saturation: 0, contrast: 0, hueRotate: 0 },
    dark: {
      default: { brightnessMin: 0.92, brightnessMax: 0.12, saturation: -0.35, contrast: 0.05, hueRotate: 180 }, // 地図：反転
      photo: { brightnessMin: 0, brightnessMax: 0.62, saturation: -0.2, contrast: 0, hueRotate: 0 }, // 航空写真：暗くするだけ
    },
    // ナイトは画面全体に赤いフィルター（css/theme.css の .night-veil）を重ねるので、地図はダークより少し暗くするだけ
    night: {
      default: { brightnessMin: 0.7, brightnessMax: 0.06, saturation: -1, contrast: 0.1, hueRotate: 0 },
      photo: { brightnessMin: 0, brightnessMax: 0.45, saturation: -1, contrast: 0, hueRotate: 0 },
    },
  },

  // 端末への保存（localStorage。js/core/storage.js）
  //   key を変えると、それまでの保存内容は読まれなくなります（index.html の最初の小さなスクリプトも同じ key を使います）
  storage: { key: 'hikariyomi', maxFavorites: 200 },

  // URL で共有するときの項目名（js/core/url-state.js）
  //   例：?lat=35.36060&lon=138.72740&t=2027-01-01T06:30&map=photo&name=富士山
  //   t は日本時間（timeZone）。「今」を見ているときは付けない
  urlParams: { lat: 'lat', lon: 'lon', time: 't', basemap: 'map', name: 'name', zoom: 'z' },
  urlCoordDigits: 5, // URL に入れる緯度・経度の小数点以下の桁（5桁 ≒ 1m）

  // 地名検索（js/api/geocode.js）。提供元はここで差し替え（設計書：個人利用の間は地理院、一般公開の前に見直す）
  geocode: {
    provider: 'gsi',
    gsiUrl: 'https://msearch.gsi.go.jp/address-search/AddressSearch',
    maxResults: 30,
    minChars: 1, // この文字数から検索する
    debounceMs: 450, // 打ち終わってからこの時間待って検索する（打つたびに問い合わせないように）
    timeoutSec: 10,
    cacheMin: 60,
    flyToZoom: 14, // 検索結果・お気に入りを選んだときのズーム
  },

  // 最初に地図を開いたときの場所（東京駅付近）
  defaultView: { lat: 35.6812, lon: 139.7671, zoom: 11 },

  // 配色。起動時に CSS 変数（--c-ink など）として書き出され、css/theme.css から使われます。
  palette: {
    ink: '#1C2230',     // 夜の紺：文字・暗い背景
    paper: '#F3EEE4',   // 印画紙：明るい背景
    amber: '#E2A13B',   // ゴールデン：太陽・強調
    amberText: '#9A6212', // ゴールデンを文字に使うときの濃い色（明るい背景で読める濃さ）
    dusk: '#5B7BA6',    // ブルーアワー：月・薄明
    red: '#C0473A',     // ナイトレッド：赤いナイトモード
  },

  // 背景地図。order の順にメニューへ並びます。
  basemaps: [
    {
      id: 'std',
      label: '標準地図',
      tiles: ['https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png'],
      minzoom: 2,
      maxzoom: 18,
      attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>',
    },
    {
      id: 'pale',
      label: '淡色地図',
      tiles: ['https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png'],
      minzoom: 2,
      maxzoom: 18,
      attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>',
    },
    {
      id: 'photo',
      label: '航空写真',
      tiles: ['https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg'],
      minzoom: 2,
      maxzoom: 18,
      attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>',
    },
    {
      id: 'osm',
      label: 'OpenStreetMap',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      minzoom: 0,
      maxzoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    },
  ],
  defaultBasemap: 'pale',

  // 下からのシート（スマホ）
  sheet: {
    peekPx: 244,       // いちばん低い状態で見える高さ（取っ手＋時刻バー＋パネルの見出し）
    halfRatio: 0.5,    // 中くらいの状態：画面の高さに対する割合
    topGapPx: 64,      // 全画面にしたとき、上に残す地図の高さ
    desktopMinWidth: 900, // この幅以上では右側に固定表示
  },

  // 画面の「出典・ライセンス」に並べる一覧。license を書くと、ライセンスへのリンクも並べる
  credits: [
    { name: '地理院タイル（標準地図・淡色地図・航空写真）', by: '国土地理院', url: 'https://maps.gsi.go.jp/development/ichiran.html' },
    { name: 'OpenStreetMap', by: '© OpenStreetMap contributors（ODbL）', url: 'https://www.openstreetmap.org/copyright' },
    { name: 'MapLibre GL JS 6.22.0', by: 'BSD 3-Clause License', url: 'https://github.com/maplibre/maplibre-gl-js/blob/v6.22.0/LICENSE.txt' },
    { name: 'Astronomy Engine 2.1.19', by: 'MIT License（太陽・月の計算）', url: 'https://github.com/cosinekitty/astronomy/blob/master/LICENSE' },
    { name: '地名検索', by: '国土地理院（地理院地図の地名検索）', url: 'https://maps.gsi.go.jp/' },
    {
      name: 'Weather data by Open-Meteo.com',
      by: '天気（気象庁モデルほかの計算値）。非商用の無料枠で利用',
      url: 'https://open-meteo.com/',
      license: { label: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
    },
  ],

  // 天文計算の検証ページ（国立天文台の値と比べる）
  verifyPage: 'tools/verify/',

  // Googleマップで開く（APIは使わず、公式の URL 形式だけを使う）
  googleMapsUrl: (lat, lon) => `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`,
};
