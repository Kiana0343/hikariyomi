# ヒカリヨミ

撮影地の「光」を読むための、写真家向けのサイトです。地図で地点を選ぶと、太陽・月・天気・地形など撮影に必要な情報をまとめて表示します（作成中。今の版でできることは CHANGELOG.md を見てください）。

- サーバーを持たない静的サイトです。すべてブラウザの中で動き、GitHub Pages で公開します
- ビルド（変換作業）は不要です。HTML・CSS・JavaScript のファイルをそのまま置けば動きます
- iPhone の Safari で「ホーム画面に追加」して、アプリのように使えます

## フォルダ構成

```
hikariyomi/
├─ index.html              入口。画面の骨組み
├─ manifest.webmanifest    ホーム画面に追加したときの名前・アイコン
├─ README.md               この説明（構成を変えるたびに更新）
├─ CHANGELOG.md            変更履歴とバージョン番号
├─ PUBLISHING.md           GitHub Pages で公開・更新する手順
├─ css/
│  ├─ theme.css            色・文字の役割（明るい画面／ダークモード）
│  ├─ layout.css           地図とシートの配置（スマホは下から、PCは右側）
│  ├─ components.css       ボタン・パネルの枠・出典・地図のボタン、パネル共通の並べ方
│  └─ figures.css          図の色（光の区分の帯・コンパス・高度のグラフ・月の形）
├─ js/
│  ├─ main.js              起動の流れ：配色 → 状態 → シートとパネル → 天文ライブラリ → 地図 → 時刻の更新
│  ├─ config.js            設定を1か所に集約（配色・地図・CDN・天文計算の定義・光の区分の角度・出典・版番号）
│  ├─ core/                アプリの土台（どの機能にも依存しない）
│  │  ├─ store.js          今の状態（地点・日時・背景地図）を持ち、変化を知らせる
│  │  ├─ panel-registry.js パネルを登録してシートに並べ、変化のたびに更新する
│  │  └─ time.js           日本時間の「1日」の区切り、時刻・日付の書き方
│  ├─ calc/                計算層：入力 → 結果を返すだけ。画面には触れない
│  │  ├─ index.js          計算層の入口（パネルには ctx.calc として渡る）
│  │  ├─ astro-engine.js   天文ライブラリ Astronomy Engine の窓口（ライブラリを直接使うのはここだけ）
│  │  ├─ sun.js            日の出・南中・日の入り、薄明、ブルー／ゴールデンアワー、方位・高度
│  │  └─ moon.js           月の出・南中・月の入り、月齢、輝面比、満ち欠けの名前、空での傾き、次の新月・満月
│  ├─ map/                 地図まわり
│  │  ├─ map-view.js       MapLibre の準備、タップで地点選択、ピンの表示
│  │  ├─ basemaps.js       背景地図（地理院 標準・淡色・航空写真、OSM）の切り替え
│  │  └─ controls.js       地図右上のボタン（背景地図・現在地）
│  ├─ ui/                  共通の画面部品
│  │  ├─ bottom-sheet.js   下から引き出すシート（3段階）
│  │  ├─ attribution.js    出典・ライセンスの一覧、検証ページへのリンク
│  │  ├─ toast.js          短いお知らせ
│  │  ├─ icons.js          自作 SVG アイコン集
│  │  ├─ format.js         方位の呼び名（南南西など）・角度の書き方
│  │  ├─ compass.js        方位のコンパス図
│  │  ├─ altitude-chart.js 1日の高度のグラフ（光の区分の帯つき）
│  │  └─ moon-figure.js    月の形のイラスト
│  └─ panels/              機能パネル（1パネル＝1フォルダ）
│     ├─ index.js          使うパネルの一覧
│     ├─ location/         地点：座標、Googleマップで開く、座標をコピー
│     ├─ sun/              太陽：時刻・高度のグラフ・コンパス・光の時間帯
│     └─ moon/             月：月の形・月齢・時刻・高度のグラフ・コンパス・これからの満ち欠け
├─ tools/
│  └─ verify/              天文計算の検証ページ（国立天文台の値と自動で比べる）
│     ├─ index.html
│     ├─ verify.js         比べて表にする
│     ├─ verify.css
│     └─ reference-data.js 国立天文台 暦計算室の値（ここに行を足すと検証が増える）
└─ assets/
   ├─ logo/                ロゴ（logo.svg、夜用の赤 logo-night.svg）
   └─ icons/               ホーム画面アイコン（180・192・512px）、ファビコン
```

今後の版で `js/api/`（データ取得）や `js/map/overlays.js`（地図に線を描く窓口）が加わります。

## 層の分け方

```
 [ 地図のタップ・ボタン ]  map/ ・ ui/
            │  地点・日時を書き込む
            ▼
 [ 状態 store ] ── 変化を知らせる ──▶ [ panel-registry ]
                                           │ update(state, ctx)
                                           ▼
                                  [ 各パネル panels/ ]
                                     │            │
                               ctx.calc        ctx.api（0.5.0 から）
                                     ▼            ▼
                              計算 calc/     データ取得 api/
                                     │
                              astro-engine.js ── Astronomy Engine（CDN）
                                     ▲
                    検証ページ tools/verify/ も同じ calc/ を呼ぶ

 config.js（設定）は、どの層からも読むだけ
```

- **パネル同士は直接やり取りしません。** 1つを足したり外したりしても、ほかは壊れません
- **計算（calc）は画面に触れません。** 入力から結果を返すだけの関数にして、検証ページから同じ関数を呼べるようにしています
- **天文ライブラリは後から読み込みます。** 読み込み中は太陽・月パネルに「計算の準備をしています…」と出し、地図は先に使えます。panel.js に `requiresCalc: true` と書いたパネルは、読み込みが終わってから描かれます
- **データ取得（api）は通信だけ。** 計算や表示はしません

## パネルの足し方

1. `js/panels/<名前>/panel.js` を作る（`js/panels/location/panel.js` をコピーすると早い）
2. 見た目が必要なら、同じフォルダに `panel.css` を作り、panel.js に `css: true` と書く
3. `js/panels/index.js` に import を1行足し、`PANELS` に加える

panel.js の決まりごとは `js/core/panel-registry.js` の先頭に書いてあります。

## 設定を変えるには

色・背景地図・シートの高さ・出典の一覧・ライブラリのバージョンは、すべて `js/config.js` にあります。たとえば：

- ゴールデンアワーを「太陽の高さ 6° まで」から変えたい → `sunPhases.goldenUpper`
- ブルーアワーの範囲 → `sunPhases.blueUpper`・`sunPhases.blueLower`
- 時刻を進める間隔 → `nowRefreshSec`

## 天文計算の定義と検証

太陽・月の時刻は、国立天文台 暦計算室と同じ決まりで計算しています。

| 項目 | 決まり |
| --- | --- |
| 日の出・日の入り | 太陽の**上の縁**が、標高0mの平らな地平線に接する瞬間（大気差 35分8秒） |
| 月の出・月の入り | 月の**中心**が、標高0mの平らな地平線に重なる瞬間（大気差 35分8秒） |
| 南中 | 真南（子午線）を通る瞬間。月はその日に南中しない日がある |
| 薄明 | 太陽の中心の高さ（大気差なし）：市民 −6°、航海 −12°、天文 −18° |
| ブルーアワー | 太陽の中心の高さ −6°〜−4° |
| ゴールデンアワー | 太陽の中心の高さ −4°〜+6° |
| 月齢 | 直前の新月からの日数（パネルは表示中の時刻の値、暦計算室の表は正午の値） |
| 時刻 | 日本時間で固定 |

**検証ページ**（公開中のサイトの `tools/verify/`、画面いちばん下の「検証ページ」リンクからも開けます）を開くと、`tools/verify/reference-data.js` に書き写した暦計算室の値と、アプリと同じ計算の部品の結果を並べて、自動で合否を出します。合格の目安は、時刻±1分、方位・高度±0.1°、月齢±0.1日です。0.2.0 では 374 項目すべてが合格しました（東京・根室・鹿児島・那覇の日の出入りと月の出入り、2026年の朔弦望50回）。

比べる値を増やすときは、`reference-data.js` の先頭の説明に沿って1行足してください。

## 手元で動かすには

JavaScript のモジュールを使っているため、ファイルをダブルクリックして開くだけでは動きません。次のどちらかで開いてください。

- GitHub Pages に置いて、公開された URL で開く（いちばん簡単）
- パソコンで `python3 -m http.server` をこのフォルダで実行し、ブラウザで `http://localhost:8000` を開く

## 出典・ライセンス

- 背景地図：[地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（国土地理院）、[OpenStreetMap](https://www.openstreetmap.org/copyright)（© OpenStreetMap contributors）
- 地図ライブラリ：[MapLibre GL JS](https://maplibre.org/) 6.22.0（BSD 3-Clause）
- 天文計算：[Astronomy Engine](https://github.com/cosinekitty/astronomy) 2.1.19（MIT）
- 検証用の値：[国立天文台 暦計算室](https://eco.mtk.nao.ac.jp/koyomi/)（各地のこよみ、暦要項）

画面の地図には表示中の背景地図の出典が常に表示され、シートの下にも一覧があります。
