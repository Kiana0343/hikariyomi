// ヒカリヨミの設定をすべてここに集めます。
// 色・API の URL・しきい値・バージョン番号などを変えたいときは、このファイルだけを書き換えてください。

export const CONFIG = {
  appName: 'ヒカリヨミ',
  version: '0.20.1',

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
    // 観測地の高さ（m）。0（海面の高さの平らな地平線）。山に隠れる実際の時刻は horizon（山の稜線と日の出入り）で別に計算する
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
      // 天の川の中心（星空パネル）：淡いクリーム色を濃いふちで
      'mw-path': { type: 'line', color: '#EAD9A8', width: 3, casing: 'rgba(28,34,48,0.7)' },
      'mw-ray': { type: 'line', color: '#EAD9A8', width: 2.5, casing: 'rgba(28,34,48,0.7)' },
      'mw-hour': { type: 'circle', color: '#1C2230', radius: 3, stroke: '#EAD9A8' },
      // 被写体の向き（被写体パネル）：正面の向き（面）と、線路・海岸線などの向き（線）
      'subject-face': { type: 'line', color: '#C0473A', width: 3, casing: 'rgba(255,255,255,0.85)' },
      'subject-line': { type: 'line', color: '#1C2230', width: 3, casing: 'rgba(255,255,255,0.85)', dash: [3, 1.5] },
      // 山の稜線（山の稜線と日の出入りパネル）：地平線を作っている地形の位置
      'horizon-ridge': { type: 'line', color: '#6E4F2C', width: 2, casing: 'rgba(255,255,255,0.75)' },
      // 撮影地と被写体（撮影地と被写体パネル）：2点を結ぶ線。地面が見える区間は実線、手前の地形に隠れる区間は点線
      'target-line': { type: 'line', color: '#1C2230', width: 2.5, casing: 'rgba(255,255,255,0.85)' },
      // 建物と影（建物と影パネル）：地面の影（type shade：一枚の絵にして opacity の濃さで重ねる）と、建物の立体（type fill-extrusion）
      'building-shadow': { type: 'shade', color: '#24366A', opacity: 0.42 },
      building: { type: 'fill-extrusion', color: '#DCCDAE', opacity: 0.95 },
    },
    // 地図を暗くしているときに上書きする色（書いた項目だけ styles を上書き）。暗い地図の上でも見えるように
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
        'subject-face': { color: '#E0705F', casing: 'rgba(0,0,0,0.65)' },
        'subject-line': { color: '#EDE8DE', casing: 'rgba(0,0,0,0.65)' },
        'horizon-ridge': { color: '#D9B98F', casing: 'rgba(0,0,0,0.6)' },
        'target-line': { color: '#EDE8DE', casing: 'rgba(0,0,0,0.65)' },
        'building-shadow': { color: '#000000', opacity: 0.55 },
        building: { color: '#7A7466' },
      },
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
    shortNotice: '「気象庁の予報」の欄のほかは、モデルの計算値です（気象庁の天気予報ではありません）。', // 見える場所に残す1行（全文の notice は「くわしく」の中。0.18.3〜）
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

  // ===== フェーズ2：撮影判断の目安 =====
  // 気象モデルの計算値から、決まった式で計算する「目安」です。気象庁の予報ではありません。
  // 一般公開の前に、気象業務法での扱いを気象庁に確認します（README「気象業務法への配慮」）。
  hints: {
    shortNotice: '計算値から出した目安です。気象庁の予報ではありません。', // 見える場所に残す1行（全文の notice は「くわしく」の中。0.18.3〜）
    notice: '気象モデルの計算値をもとに、ヒカリヨミが決まった式で出した目安です。気象庁の予報ではなく、外れることもよくあります。根拠の値も見て判断してください。',
  },

  // 朝焼け・夕焼けの目安（計算 js/calc/glow.js、表示 js/panels/glow/）
  //   点数 ＝ 上空の雲の点 × 低い雲の倍率 × 光の通り道の倍率 × 雨の倍率（0〜100）
  //   表は [雲量%, 点または倍率] の並び。間は直線でつなぎます
  glow: {
    // 上空の雲（高層と中層を合わせた量）→ 点。焼ける「スクリーン」になる雲が、ほどよくあるほど高い
    canvas: [[0, 15], [10, 35], [30, 85], [45, 100], [70, 95], [90, 60], [100, 40]],
    // 撮影地の低い雲 → 倍率。低い雲が多いと、上空の焼けた雲が見えない
    lowAtSite: [[0, 1], [20, 1], [50, 0.6], [80, 0.3], [100, 0.15]],
    // 光の通り道（太陽の方角の雲）→ 倍率。太陽側の地平線近くに厚い雲があると、上空の雲まで光が届かない
    pathBlock: [[0, 1], [20, 1], [50, 0.6], [80, 0.3], [100, 0.15]],
    // 光の通り道として雲を見る地点：日の出・日の入りの方角に、この距離（km）だけ進んだところ
    //   日没後に上空の雲を照らす光は、太陽側の 200〜300km 先で地面すれすれを通るため
    pathKm: [100, 250],
    pathMidWeight: 0.5, // 100km 先の中層の雲も、高い雲へ向かう光をさえぎるので、この割合で数える（250km 先は低い雲だけ）
    pathAzimuthStepDeg: 2, // 方角をこの刻み（度）に丸める（日付を1日動かしただけで取り直さないように）
    pathCoordDigits: 2, // 地点の座標を丸める桁
    pathModels: ['jma_seamless'],
    pathHourly: ['cloud_cover_low', 'cloud_cover_mid'],
    rainMm: 0.5, // 撮影地の降水量（mm/時）がこれ以上なら…
    rainFactor: 0.5, // …点数にこの倍率をかける
    // 段階（点数の下限の大きい順）
    levels: [
      { min: 70, key: 'high', label: '高い' },
      { min: 45, key: 'good', label: 'やや高い' },
      { min: 25, key: 'fair', label: '低め' },
      { min: 0, key: 'poor', label: 'ほぼない' },
    ],
  },

  // 霧・雲海の目安（通信 js/api/weather.js の fetchProfile・js/api/elevation.js、計算 js/calc/fog.js、表示 js/panels/fog/）
  //   上空の気温・湿度を高さごとに見て、霧・雲の層（湿度が satRH 以上）の底と上面を推定し、撮影地の標高と比べる
  fog: {
    // 取り寄せる気圧面（hPa）。1000hPa ≒ 海抜100m、925 ≒ 750m、850 ≒ 1500m、700 ≒ 3000m
    pressureLevels: [1000, 975, 950, 925, 900, 850, 800, 700],
    models: ['jma_seamless'], // 気象庁モデル（4日先までは MSM：約11km・3時間ごと、その先は GSM）
    satRH: 95, // この湿度（%）以上を「霧・雲の中」とみなす
    moistRH: 90, // 霧の出やすさ：この湿度から「出やすい側」に数える
    maxTopM: 2500, // 雲海として扱う層の上面の上限（海抜 m）。これより厚い層は「雲が厚い」とみなす
    aboveMarginM: 50, // 撮影地が上面よりこれだけ高ければ「見下ろせる」
    dryDropRH: 20, // 上面のすぐ上で湿度がこれだけ下がれば「乾いた空気のふた」
    lowSiteM: 150, // 撮影地がこれより低い（海抜 m）と、雲海を見下ろす条件にはなりにくい
    calmMs: 3, // 風がこれより弱いと霧が残りやすい
    windyMs: 7, // 風がこれ以上だと霧・雲海が乱れやすい
    clearPct: 30, // 夜の雲量がこれ未満なら放射冷却（冷え込み）が強い
    // 段階（点数の下限の大きい順）。朝焼け・夕焼けと同じ4段階
    levels: [
      { min: 4, key: 'high', label: '高い' },
      { min: 3, key: 'good', label: 'やや高い' },
      { min: 2, key: 'fair', label: '低め' },
      { min: -99, key: 'poor', label: 'ほぼない' },
    ],
  },

  // 地点の標高（js/api/elevation.js）。国土地理院の標高タイル（PNG）から読む。上から順に試し、値が無ければ次へ
  elevation: {
    sources: [
      { id: 'dem5a_png', zoom: 15, label: '5mメッシュ（航空レーザ測量）' },
      { id: 'dem_png', zoom: 14, label: '10mメッシュ' },
    ],
    url: 'https://cyberjapandata.gsi.go.jp/xyz/{id}/{z}/{x}/{y}.png',
    timeoutSec: 10,
  },

  // 山の稜線と実際の日の出入り（通信 js/api/elevation.js の fetchTerrain、計算 js/calc/horizon.js、表示 js/panels/horizon/）
  //   国土地理院の標高タイル（10mメッシュ dem_png）を、近くは細かく・遠くは粗いタイルで読み、
  //   地点から 360° の方向ごとに「いちばん高く見える地形の角度」（地平線のプロファイル）を出す
  horizon: {
    demId: 'dem_png', // 標高タイルの種類（ズーム 0〜14。日本全国を覆う10mメッシュ）。URL は elevation.url を使う
    // 距離ごとに使うズーム（toM までの範囲をそのズームのタイルで見る）。遠いほど粗い（1画素：z14≒8m、z12≒31m、z10≒125m、z8≒500m）
    bands: [
      { zoom: 14, toM: 1500 },
      { zoom: 12, toM: 8000 },
      { zoom: 10, toM: 35000 },
      { zoom: 8, toM: 150000 }, // 150km 先まで（富士山なら 150km 先でも地平線より上に見える）
    ],
    startM: 30, // これより近い地面は見ない（足元の細かい凹凸で角度が大きく出ないように）
    stepPx: 1, // 方向線の上を、タイルの何画素ごとに調べるか
    azStepDeg: 0.5, // 方向の刻み（度）。太陽・月の見かけの大きさ（約0.5°）に合わせる
    eyeHeightM: 1.6, // 目（カメラ）の高さ（地面から m）
    earthRadiusM: 6371008.8,
    refractionK: 0.13, // 地上の景色が光の曲がりで持ち上がって見える割合（測量で使う標準の値）。地球の丸みの影響を (1 − k) 倍にする
    sampleMin: 2, // 太陽・月の位置を調べる間隔（分）。境目は1秒の細かさまで詰める
    concurrency: 6, // 標高タイルを同時に取りにいく数
    timeoutSec: 20,
    peakLabels: 4, // 図に距離を書く山の数（高く見える順）
    // パノラマの図：横は 1° あたりの幅（px）。拡大は横にスクロールして見る
    figure: { zoomPxPerDeg: 3, fitPxPerDeg: 0.95, height: 190, minTopDeg: 8, maxTopDeg: 40, marginDeg: 4 },
    notice: '国土地理院の標高データ（地面の高さ）から計算しています。建物や木は入っていないので、街の中や林の中では実際より早く日が出て遅く沈む結果になります。遠くの山は粗いデータで見ているため、少し低めに出ることがあります。',
  },

  // 撮影地と被写体の2点（通信 js/api/elevation.js の fetchSection、計算 js/calc/sightline.js、表示 js/panels/subject/place-part.js）
  //   ピンの地点を「撮影地」、地図で選んだ点を「被写体」として、距離・方位・高低差と、2点を結ぶ線の地形の断面・見通しを出す。
  //   地球の丸み・光の曲がり（refractionK）・目の高さは horizon と同じ値を使う
  target: {
    demId: 'dem_png', // 標高タイルの種類（horizon と同じ10mメッシュ）
    maxZoom: 14, // いちばん細かいズーム（1画素 ≒ 8m）
    minZoom: 8, // いちばん粗いズーム（1画素 ≒ 500m。300km 離れていても読める）
    maxTiles: 48, // 1回に読む標高タイルの上限。線が長いと、これに収まるまでズームを下げる
    concurrency: 6,
    timeoutSec: 20,
    minDistanceM: 50, // これより近い2点は断面を出さない（撮影地と同じ場所）
    maxDistanceM: 300000, // これより遠い2点も断面を出さない（300km 先は地球の丸みでまず見えない）
    nearSkipM: 30, // 撮影地のすぐ足元と、被写体のすぐ手前（この距離 m より近い所）は、見通しをさえぎるものとして数えない
    maxHeightM: 1000, // 「被写体の高さ（地面から）」に入れられる上限（m）
    // 断面図：幅は画面に合わせて伸び縮み（viewBox の幅）、縦は px
    figure: { width: 340, height: 200, minSpanM: 60 },
    notice: '国土地理院の標高データ（地面の高さ）から計算しています。建物や木は入っていないので、手前にビルや林があると実際には見えないことがあります。塔やビルが被写体なら「被写体の高さ」に地面からの高さを入れてください。2点が遠いほど粗いデータで見るため、細い尾根は低めに出ることがあります。',
  },

  // ダイヤモンド富士・パール富士の検索（計算 js/calc/alignment.js、表示 js/panels/subject/place-part.js）
  //   太陽・月が被写体の方位を通る瞬間の高さを、被写体の頂上を見上げる角度と比べる
  alignment: {
    days: 365, // 何日分探すか（表示中の日から）
    stepMin: 60, // 方位を調べる間隔（分）。被写体の方位をまたいだら、その区間を1秒より細かく詰める
    altitudeWindowDeg: 20, // 1時間のうちに、天体の高さが被写体の角度からこれ以上離れていれば調べない（速くするため）
    maxOffsetDeg: 1.0, // 天体の中心と被写体の頂上の高さの差がこれ以内なら一覧に入れる（太陽・月の直径の約2倍）
    justRatio: 0.35, // 差が天体の半径のこの割合以内なら「頂上にぴったり」（◎）。半径以内なら「頂上にかかる」（○）、それより大きければ「少しずれる」（△）
    brightSunDeg: -6, // 月の時刻に太陽がこれより高ければ「空が明るい」（市民薄明より明るい）
    listMax: 40, // 一覧に出す数の上限
  },

  // 建物と影（PLATEAU の3D都市モデル。通信 js/api/plateau.js・b3dm.js、計算 js/calc/buildings.js、表示 js/panels/horizon/buildings-part.js）
  //   ピンのまわりの建物を読み込み、地図に建物（立体にもできる）と、表示中の時刻の影を描く。
  //   どの市区町村のデータがあるかは、PLATEAU のデータカタログ（GraphQL）で毎回調べる（配信は試験運用で、URL が変わることがあるため）
  buildings: {
    // 緯度・経度 → 市区町村コード（国土地理院の逆ジオコーダー）。コードは先頭の0が無いことがあるので5桁にそろえて使う
    reverseGeocodeUrl: 'https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress',
    catalogUrl: 'https://api.plateauview.mlit.go.jp/datacatalog/graphql', // PLATEAU データカタログ API（キー不要）
    catalogCacheMin: 24 * 60, // 同じ市区町村のカタログはこの分数のあいだ使い回す
    radiusM: 500, // ピンからこの距離（m）までの建物を読み込む
    maxTiles: 40, // 1回に読む 3D Tiles のファイル（b3dm）の上限（多すぎるときは、ピンに近いものから）
    maxBytes: 60 * 1024 * 1024, // 1回に読むデータ量の上限（これを超えたら、残りは読まない）
    concurrency: 4, // 同時に取りにいく数
    timeoutSec: 30,
    // 建物のデータが Draco という形式で圧縮されているときに、それを開く部品（必要なときだけ読み込む）
    draco: {
      wrapper: 'https://cdn.jsdelivr.net/gh/google/draco@1.5.7/javascript/draco_wasm_wrapper.js',
      wasm: 'https://cdn.jsdelivr.net/gh/google/draco@1.5.7/javascript/draco_decoder.wasm',
    },
    // 影の計算
    minSunAltDeg: 0.5, // 太陽の中心がこれより低いときは影を描かない（影が長くなりすぎるため。日の入りの直前）
    shadowReachM: 700, // 影はピンからこの距離（m）の四角の中まで描く（地図の絵の範囲）
    shadowPx: 2048, // 影の絵の大きさ（px）。1400m 四方なら 1px ≒ 0.7m
    sampleMin: 2, // 地点が建物の影かどうかを調べる間隔（分）。境目は1秒の細かさまで詰める
    // 地図の色は mapOverlay.styles の building（立体）・building-shadow（影）
    // データの選び方：LOD1（箱の形。軽い）→ LOD2（屋根の形まで）。同じ LOD ならテクスチャなし（軽い）を先に
    lodOrder: [1, 2, 3],
    notice: 'PLATEAU の3D都市モデル（建物の形と高さ）から計算しています。地面は平らとして影を落としています（坂や段差、木・看板・電柱・データの年度より後に建った建物は入っていません）。建物の高さは航空測量の値で、屋根の形は LOD1 では平らな箱として扱います。',
  },

  // 大気質（通信 js/api/air.js）。Open-Meteo の Air Quality API（元のデータは Copernicus 大気監視サービス CAMS）
  //   日本は世界全体のモデル（CAMS global：約45km・3時間ごと・5日先まで）が受け持つ
  air: {
    url: 'https://air-quality-api.open-meteo.com/v1/air-quality',
    hourly: ['pm2_5', 'pm10', 'dust', 'aerosol_optical_depth'],
    domains: 'cams_global',
    pastDays: 1,
    forecastDays: 5,
    cacheMin: 60,
    timeoutSec: 15,
  },

  // 霞み・空の抜けの目安（計算 js/calc/haze.js、表示 js/panels/fog/haze-part.js）
  //   霞みの点（0〜）＝ エアロゾルの点と PM2.5 の点の大きい方 ＋ 黄砂 ＋ 湿気。点が大きいほど霞む
  haze: {
    // エアロゾルの量（AOD、550nm の光をさえぎる度合い。0.1 未満ならかなり澄んでいる）→ 点
    aod: [0.1, 0.2, 0.4, 0.7], // これ未満で 0 点、以降 1・2・3・4 点
    pm25: [10, 25, 35, 55], // PM2.5（μg/m³）。35 は環境基準（1日平均）
    dust: [30, 80], // 黄砂（地上付近のダスト μg/m³）：これ以上で +1・+2
    humidRH: 85, // 湿度がこれ以上で、エアロゾルが少しでもあれば +1（微粒子が水を吸って大きくなり、白っぽく霞む）
    humidMinAod: 0.12,
    // 見通しの計算：地上付近のエアロゾルの層の厚さ（km）と、空気そのもの（レイリー散乱）の分
    mixingKm: 1.5,
    rayleighPerKm: 0.012,
    maxVisKm: 150,
    // 段階（霞みの点の上限の小さい順）
    levels: [
      { max: 0, key: 'high', label: 'とても良い' },
      { max: 1, key: 'good', label: '良い' },
      { max: 2, key: 'fair', label: 'やや霞む' },
      { max: 99, key: 'poor', label: '霞む' },
    ],
    // 朝焼け・夕焼けへの影響：AOD がこれ以上なら、点数にこの倍率をかける（色がくすむ）
    glowAod: 0.5,
    glowFactor: 0.85,
    ridgesKm: [10, 30, 60, 100], // 「遠くの山の見え方」の図に描く山並みの距離
  },

  // 星空・天の川の目安（計算 js/calc/stars.js、表示 js/panels/stars/）
  stars: {
    // 天の川の中心（いて座 A* の付近。J2000 の赤経（時）・赤緯（度）・距離（光年））
    galacticCenter: { ra: 17.761122, dec: -29.007806, ly: 26000 },
    gcMinAlt: 10, // 天の川の中心が「見える」とみなす高さ（度）。低いと地上の明かりと大気に埋もれる
    gcMinMinutes: 30, // この分数以上見えている夜を「見える夜」とする（次に見え始める日を探すとき）
    stepMin: 10, // 夜の間の計算の間隔（分）
    // 月明かり：月が出ていて、輝面比（低い月は lowFactor 倍）が faint 未満なら「小さい」、bright 以上なら「大きい」
    moon: { faint: 0.1, bright: 0.4, lowAlt: 10, lowFactor: 0.6 },
    // 雲（全雲量 %）：これ未満なら 0 点、以降 -1・-2・-3 点
    cloud: [20, 50, 80],
    // 段階（点の下限の大きい順）。暗い夜が 3点、天文薄明 2点から、月明かりと雲で引く
    levels: [
      { min: 3, key: 'high', label: 'とても良い' },
      { min: 2, key: 'good', label: '良い' },
      { min: 1, key: 'fair', label: 'いまいち' },
      { min: -99, key: 'poor', label: '見えにくい' },
    ],
    outlookNights: 10, // この先の一覧の夜の数（雲が分かるのは天気の値がある日だけ）
    searchDays: 370, // 天の川の中心が次に見え始める日を探す範囲
  },

  // 被写体の向きと光（計算 js/calc/aspect.js、表示 js/panels/subject/）。天文計算だけで、天気は使いません
  //   被写体の「撮りたい面」が向いている方位（正面の向き）と、太陽の方位の差（0〜180°）で光の種類を決めます。
  //   差が小さい ＝ 太陽がカメラの後ろ ＝ 順光、180° に近い ＝ 太陽が被写体の後ろ ＝ 逆光
  aspect: {
    // 差の上限（度）の小さい順。色は css/figures.css の --as-…
    kinds: [
      { max: 30, key: 'front', label: '順光', note: '太陽がカメラの後ろ。色がよく出て、影は少なめ' },
      { max: 60, key: 'oblique', label: '斜光', note: '斜め前から。色と立体感が両立しやすい' },
      { max: 120, key: 'side', label: 'サイド光', note: '横から。凹凸と影がはっきり出る' },
      { max: 150, key: 'semiback', label: '半逆光', note: '斜め後ろから。輪郭が光り、正面は暗め' },
      { max: 180, key: 'back', label: '逆光', note: '被写体の後ろから。シルエットや、葉・水の透ける光に' },
    ],
    // 太陽がこの高さ（度）以上なら、向きに関わらず「真上から」
    top: { minAlt: 60, key: 'top', label: '真上から', note: '太陽が高く、立った面にはあまり光が当たらない' },
    minAlt: 0, // 太陽の高さ（見かけ・度）がこれ未満なら直射は無い（山や建物で隠れる分はフェーズ3）
    stepMin: 5, // 1日の計算の間隔（分）。境目の時刻はさらに細かく詰めます
    yearStepMin: 30, // 1年の早見表の間隔（分）
    yearDay: 15, // 1年の早見表で使う日（毎月この日）
    stepButtons: [-5, -1, 1, 5], // 向きを少しずつ変えるボタン（度）
    // 線路のとき（0.12.1〜）
    rail: {
      // 上り・下りを決めていない線路は、この地点に近づく向きを「上り」とみなす（JR の多くは東京方面が上り）
      upToward: { lat: 35.6812, lon: 139.7671, name: '東京' },
      // 編成（斜め前から撮る構図）の向き：進行方向から立ち位置の側へ何度回した向きを撮る面とみなすか
      trainAngle: 45,
    },
  },

  // 気象庁の天気予報（通信 js/api/jma.js、表示は天気パネルの上。0.20.0〜）
  //   気象庁ホームページの中で使われているデータ（公式に案内された API ではなく、予告なく変わることがある）。
  //   利用は気象庁ホームページの利用規約（公共データ利用規約 第1.0版に準拠）に従い、
  //   アイコンと並べ方を変えているので「気象庁「天気予報」（URL）を加工して作成」と書く。発表時刻も出す
  jma: {
    areaUrl: 'https://www.jma.go.jp/bosai/common/const/area.json', // 区域表（市区町村 → 予報区 → 気象台）
    forecastUrl: 'https://www.jma.go.jp/bosai/forecast/data/forecast/{office}.json',
    pageUrl: 'https://www.jma.go.jp/bosai/forecast/#area_type=offices&area_code={office}',
    termsUrl: 'https://www.jma.go.jp/jma/kishou/info/coment.html',
    cacheMin: 30, // 予報は1日3回（5時・11時・17時）の発表なので30分ごとに見直す
    areaCacheMin: 24 * 60,
  },

  // 海辺の潮位・波（通信 js/api/marine.js、計算 js/calc/marine.js、表示 js/panels/marine/）
  //   Open-Meteo の Marine API（https://open-meteo.com/en/docs/marine-weather-api 、非商用は無料・キー不要）。
  //   元のデータ：潮位・海面水温は Copernicus Marine Service（Météo-France の SMOC・約8km）、
  //   波は Météo-France MFWAM・ECMWF WAM などを Open-Meteo が自動で選んだもの（best_match）
  marine: {
    url: 'https://marine-api.open-meteo.com/v1/marine',
    hourly: [
      'sea_level_height_msl', // 海面の高さ（m、平均海面が基準）。潮汐・気圧による変化などを含む
      'wave_height', 'wave_direction', 'wave_period', // 波（有義波高 m・来る向き・周期 秒）
      'wind_wave_height', 'swell_wave_height', 'swell_wave_direction', 'swell_wave_period', // 風浪とうねり
      'sea_surface_temperature', // 海面水温（℃）
    ],
    // いちばん近い「海の格子点」の値をそのまま使う（陸の格子には海の値が無いため）。
    // 格子点の位置は画面に出し、地点から maxGridKm より遠ければ「海から離れた地点」として値を出さない
    cellSelection: 'sea',
    maxGridKm: 12,
    // いちばん近い海の格子に潮位が無かったとき、まわりを探し直す距離（km）。8方位ずつ、まとめて1回で問い合わせる
    //   （Open-Meteo は海の格子を探す範囲が狭く、海岸から少し離れた地点では空の値を返すことがあるため。0.12.2〜）
    searchKm: [5, 10],
    pastDays: 1,
    forecastDays: 8, // Marine API で選べる最大の日数
    cacheMin: 60,
    timeoutSec: 15,
    // 満潮・干潮の見つけ方：前後の山・谷との差がこれ（m）より小さい揺れは数えない
    minTideSwingM: 0.03,
    // 波の高さの呼び方：WMO の海面状態の区分（風浪階級。有義波高 m の上限の小さい順）。tone は図の色の濃さ（0〜3）
    waveLevels: [
      { max: 0.1, label: 'さざ波', tone: 0 },
      { max: 0.5, label: 'なめらか', tone: 0 },
      { max: 1.25, label: 'やや波がある', tone: 1 },
      { max: 2.5, label: 'かなり波がある', tone: 2 },
      { max: 4, label: '波がやや高い', tone: 3 },
      { max: 6, label: '波がかなり高い', tone: 3 },
      { max: 9, label: '相当荒れている', tone: 3 },
      { max: 14, label: '非常に荒れている', tone: 3 },
      { max: Infinity, label: '異常な状態', tone: 3 },
    ],
    waveChartMinM: 1.5, // 波の棒グラフの縦軸の最大（m）の下限。これより高い波があればそれに合わせる
    // 潮名（旧暦の日付 → 呼び方）。公式に決まった区切りはないため、潮見表で広く使われる区分を使う
    tideNames: {
      大潮: [1, 2, 3, 14, 15, 16, 17, 30],
      中潮: [4, 5, 6, 12, 13, 18, 19, 20, 21, 27, 28, 29],
      小潮: [7, 8, 9, 22, 23, 24],
      長潮: [10, 25],
      若潮: [11, 26],
    },
    outlookDays: 8, // この先の一覧の日数
    // けあらし（蒸気霧）の目安（0.19.0〜）。冷えた空気が暖かい海の上に流れ出ると、海面から湯気のように霧が立つ。
    //   点数＝「海面水温 − 気温」の差の段階（diffSteps の score の最大）＋風・気温・日差しの加減。点数から levels で段階を決める。
    //   目安：留萌振興局「気温と海水温の差が15℃以上、風速3〜5m/s、気温−15℃前後」。松島・気仙沼などでは差が10℃前後の
    //   風の弱い朝にも見られるので、差 8℃から段階を付ける
    kearashi: {
      diffSteps: [
        { min: 8, score: 2 },
        { min: 12, score: 3 },
        { min: 15, score: 4 },
      ],
      windCalmMs: 1, // これ未満の無風は、霧が海面の近くに薄くたまるだけになりやすい（−0.5）
      windStrongMs: 7, // これ以上は霧が吹き飛ばされる（−1）
      windGaleMs: 11, // これ以上は「ほぼない」
      airWarmC: 5, // 気温がこれより高いと、湯気が見えにくい（−1）
      sunHighDeg: 15, // 太陽がこれより高いと、日差しで消えやすい（−1）
      levels: [
        { min: 4, key: 'high', label: '出やすい' },
        { min: 3, key: 'good', label: 'やや出やすい' },
        { min: 2, key: 'fair', label: '少し' },
        { min: -99, key: 'poor', label: 'ほぼない' },
      ],
    },
    // 水鏡（遠浅の浜の潮だまりに景色が映る）の目安（0.19.0〜）。
    //   干潮の前後 lowTideHours 時間 × 日の出・日の入りの前後 lightMin 分 × 風の弱さ。
    //   目安：父母ヶ浜の撮影案内「干潮の前後1〜2時間、日の入りの前後30分、風1m/s以下が理想・3m/sを超えると波立つ」
    mirror: {
      lowTideHours: 2,
      lightMin: 30,
      windBestMs: 1, // これ以下なら ◎
      windOkMs: 3, // これ以下なら ○、超えると △（波立つ）
      waveMaxM: 0.5, // 波がこれより高いと一段下げる（潮だまりに波が入る）
    },
    mirrorNote: '水鏡は、遠浅の砂浜や潮だまりのある場所でだけの目安です。', // 見える場所に残す1行

    shortNotice: '海のモデルの計算値です。航海・釣り・磯遊びなどの安全の判断には使わないでください。', // 見える場所に残す1行（0.18.3〜）
    notice: '海の数値モデル（Copernicus Marine ほか）の計算値を、いちばん近い海の格子点のまま表示しています。海岸の近くや湾の奥では精度が落ち、潮位表や実際の海とずれることがあります。航海・釣り・磯遊びなどの安全の判断には使わず、気象庁の潮位表・波浪の情報と警報・注意報を確認してください。',
    officialLinks: [
      { label: '気象庁の潮位表', url: 'https://www.data.jma.go.jp/kaiyou/db/tide/suisan/' },
      { label: '気象庁の沿岸波浪の実況・予想', url: 'https://www.data.jma.go.jp/waveinf/tile/jp/index_guid.html' },
      { label: '気象庁の警報・注意報', url: 'https://www.jma.go.jp/bosai/warning/' },
    ],
  },

  // 撮影の注意の目安（計算 js/calc/cautions.js、表示 js/panels/weather/cautions-section.js）
  cautions: {
    // レンズの曇り：気温と露点の差（℃）。晴れて風の弱い夜は、レンズが空気より coolC ℃ 冷えるとみなして差から引く
    lensFog: { highC: 1, midC: 3, coolC: 2, clearPct: 30, calmMs: 2 },
    // 三脚ブレ：風速と突風（m/s、地上10mの値）
    shake: { windMid: 4, windHigh: 7, gustMid: 6, gustHigh: 10 },
    levels: { low: '心配は小さい', mid: '注意', high: '要注意' },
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
    ],
    // ダークのとき、背景地図も暗くするか（表示モードのメニューで切り替え、端末に保存）。最初は暗くする
    darkMapDefault: true,
    // ブラウザの上下の帯の色（<meta name="theme-color">）
    metaColor: { light: '#F3EEE4', dark: '#12161F' },
  },

  // 背景地図の色の調整（MapLibre の raster の見た目。0〜1）。地図に描く太陽・月の線には効きません
  //   dark は「ダークで、地図も暗くする」を選んでいるときに使う
  //   invert: true … 白黒を反転して暗い地図にする（道路や文字の多い地図向け）。色合いは hueRotate で戻す
  mapTheme: {
    light: { brightnessMin: 0, brightnessMax: 1, saturation: 0, contrast: 0, hueRotate: 0 },
    dark: {
      default: { brightnessMin: 0.92, brightnessMax: 0.12, saturation: -0.35, contrast: 0.05, hueRotate: 180 }, // 地図：反転
      photo: { brightnessMin: 0, brightnessMax: 0.62, saturation: -0.2, contrast: 0, hueRotate: 0 }, // 航空写真：暗くするだけ
    },
  },

  // 端末への保存（localStorage。js/core/storage.js）
  //   key を変えると、それまでの保存内容は読まれなくなります（index.html の最初の小さなスクリプトも同じ key を使います）
  storage: { key: 'hikariyomi', maxFavorites: 200 },

  // オフラインと端末への保存（0.17.0〜。js/ui/offline.js・sw.js）
  //   保存する枚数の上限は sw.js の LIMIT（地図 2000枚・標高 1500枚・予報 80件）
  offline: {
    warmDelaySec: 4, // 開いてからこの秒数のあと、読み込んだファイルをまとめて保存してもらう
    installHintDelaySec: 8, // iPhone の Safari で初めて開いたとき、ホーム画面への追加のお知らせを出すまでの秒数
    // 最初の表示では読まないが、オフラインでも要るファイル
    // 「この範囲の地図を保存」：見えている範囲を、今の拡大率から何段階先まで保存するか・1回に保存する枚数の上限
    areaExtraZoom: 2,
    areaMaxTiles: 800,
    areaMaxZoom: 17,
    extraFiles: ['manifest.webmanifest', 'assets/icons/icon-180.png', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/favicon.svg', 'assets/logo/logo.svg'],
  },

  // URL で共有するときの項目名（js/core/url-state.js）
  //   例：?lat=35.36060&lon=138.72740&t=2027-01-01T06:30&map=photo&name=富士山
  //   t は日本時間（timeZone）。「今」を見ているときは付けない
  //   subject は被写体の向き：面なら dir=200（正面の向き）、線なら dir=L45s135h45u45（線の向き・立ち位置・進行方向・上り。js/core/subject.js）
  urlParams: { lat: 'lat', lon: 'lon', time: 't', basemap: 'map', name: 'name', zoom: 'z', subject: 'dir', target: 'tg' },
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
    red: '#C0473A',     // 赤：表示中の時刻の印・北の印など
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
      offlineSave: false, // OSM のタイル利用方針（まとめて取り込むのは不可）に合わせて、端末に保存しない
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    },
  ],
  defaultBasemap: 'pale',
  mapTiltDeg: 55, // 右上のボタンで「立体で見る」にしたときに地図を傾ける角度（0.18.2〜。それまでは buildings.pitchDeg）

  // シートに並ぶパネルの畳む・開く（js/core/panel-registry.js）
  //   defaultOpen … 初めて使うとき（一度も見出しを押していないパネル）に開いておくパネルの id。
  //   ほかのパネルは畳んだ状態で始まり、見出しの下に要点の1行が出ます。押して切り替えた状態は端末に保存されます
  panels: {
    defaultOpen: ['location', 'sun', 'weather'],
  },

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
    { name: 'Draco 1.5.7', by: 'Apache License 2.0（圧縮された建物データを開くときだけ読み込む）', url: 'https://github.com/google/draco/blob/1.5.7/LICENSE' },
    { name: 'Astronomy Engine 2.1.19', by: 'MIT License（太陽・月の計算）', url: 'https://github.com/cosinekitty/astronomy/blob/master/LICENSE' },
    { name: '地名検索', by: '国土地理院（地理院地図の地名検索）', url: 'https://maps.gsi.go.jp/' },
    { name: '逆ジオコーダー', by: '国土地理院（地点の市区町村を調べる：建物と影・気象庁の予報区）', url: 'https://maps.gsi.go.jp/' },
    { name: '天気予報（府県天気予報・週間天気予報）', by: '気象庁「天気予報」を加工して作成（天気パネルの「気象庁の予報」）', url: 'https://www.jma.go.jp/bosai/forecast/', license: { label: '気象庁ホームページの利用規約', url: 'https://www.jma.go.jp/jma/kishou/info/coment.html' } },
    { name: '標高タイル（地点の標高・山の稜線・2点の断面）', by: '国土地理院', url: 'https://maps.gsi.go.jp/development/ichiran.html#dem' },
    {
      name: '3D都市モデル（Project PLATEAU）',
      by: '国土交通省。建物の形と高さを加工して作成（建物と影）',
      url: 'https://www.mlit.go.jp/plateau/site-policy/',
      license: { label: 'CC BY 4.0 互換', url: 'https://www.mlit.go.jp/plateau/site-policy/' },
    },
    {
      name: 'Weather data by Open-Meteo.com',
      by: '天気（気象庁モデルほかの計算値）。非商用の無料枠で利用',
      url: 'https://open-meteo.com/',
      license: { label: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
    },
    {
      // CAMS の利用条件の文言（年は表示する年）
      name: `Contains modified Copernicus Atmosphere Monitoring Service Information ${new Date().getFullYear()}`,
      by: '大気質（PM2.5・エアロゾル・黄砂）。Open-Meteo 経由。欧州委員会と ECMWF は、この情報の利用について責任を負いません',
      url: 'https://atmosphere.copernicus.eu/',
    },
    {
      // Copernicus Marine の利用条件の文言（派生した表示に付ける形）。DOI は元の製品
      name: 'Generated using E.U. Copernicus Marine Service Information',
      by: '潮位・波・海面水温（Météo-France の全球海洋モデル）。Open-Meteo 経由。doi.org/10.48670/moi-00016 ・ doi.org/10.48670/moi-00017',
      url: 'https://marine.copernicus.eu/',
    },
  ],

  // 天文計算の検証ページ（国立天文台の値と比べる）
  verifyPage: 'tools/verify/',

  // Googleマップで開く（APIは使わず、公式の URL 形式だけを使う）
  googleMapsUrl: (lat, lon) => `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`,
};
