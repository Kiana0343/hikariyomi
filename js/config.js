// ヒカリヨミの設定をすべてここに集めます。
// 色・API の URL・しきい値・バージョン番号などを変えたいときは、このファイルだけを書き換えてください。

export const CONFIG = {
  appName: 'ヒカリヨミ',
  version: '0.2.0',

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

  // 太陽・月の高度グラフの縦軸（度）
  altitudeChart: { min: -24, max: 90, stepMin: 10 },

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
    peekPx: 216,       // いちばん低い状態で見える高さ
    halfRatio: 0.5,    // 中くらいの状態：画面の高さに対する割合
    topGapPx: 64,      // 全画面にしたとき、上に残す地図の高さ
    desktopMinWidth: 900, // この幅以上では右側に固定表示
  },

  // 画面の「出典・ライセンス」に並べる一覧
  credits: [
    { name: '地理院タイル（標準地図・淡色地図・航空写真）', by: '国土地理院', url: 'https://maps.gsi.go.jp/development/ichiran.html' },
    { name: 'OpenStreetMap', by: '© OpenStreetMap contributors（ODbL）', url: 'https://www.openstreetmap.org/copyright' },
    { name: 'MapLibre GL JS 6.22.0', by: 'BSD 3-Clause License', url: 'https://github.com/maplibre/maplibre-gl-js/blob/v6.22.0/LICENSE.txt' },
    { name: 'Astronomy Engine 2.1.19', by: 'MIT License（太陽・月の計算）', url: 'https://github.com/cosinekitty/astronomy/blob/master/LICENSE' },
  ],

  // 天文計算の検証ページ（国立天文台の値と比べる）
  verifyPage: 'tools/verify/',

  // Googleマップで開く（APIは使わず、公式の URL 形式だけを使う）
  googleMapsUrl: (lat, lon) => `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`,
};
