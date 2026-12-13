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
├─ PUBLISHING.md           GitHub Pages で公開する手順
├─ css/
│  ├─ theme.css            色・文字の役割（明るい画面／ダークモード）
│  ├─ layout.css           地図とシートの配置（スマホは下から、PCは右側）
│  └─ components.css       ボタン・パネルの枠・出典・地図のボタンなどの部品
├─ js/
│  ├─ main.js              起動の流れ：配色 → 状態 → シートとパネル → 地図
│  ├─ config.js            設定を1か所に集約（配色・地図・CDN・シートの高さ・出典・版番号）
│  ├─ core/                アプリの土台（どの機能にも依存しない）
│  │  ├─ store.js          今の状態（地点・日時・背景地図）を持ち、変化を知らせる
│  │  └─ panel-registry.js パネルを登録してシートに並べ、変化のたびに更新する
│  ├─ map/                 地図まわり
│  │  ├─ map-view.js       MapLibre の準備、タップで地点選択、ピンの表示
│  │  ├─ basemaps.js       背景地図（地理院 標準・淡色・航空写真、OSM）の切り替え
│  │  └─ controls.js       地図右上のボタン（背景地図・現在地）
│  ├─ ui/                  共通の画面部品
│  │  ├─ bottom-sheet.js   下から引き出すシート（3段階）
│  │  ├─ attribution.js    出典・ライセンスの一覧
│  │  ├─ toast.js          短いお知らせ
│  │  └─ icons.js          自作 SVG アイコン集
│  └─ panels/              機能パネル（1パネル＝1フォルダ）
│     ├─ index.js          使うパネルの一覧
│     └─ location/         地点：座標、Googleマップで開く、座標をコピー
│        ├─ panel.js
│        └─ panel.css
└─ assets/
   ├─ logo/                ロゴ（logo.svg、夜用の赤 logo-night.svg）
   └─ icons/               ホーム画面アイコン（180・192・512px）、ファビコン
```

今後の版で `js/api/`（データ取得）、`js/calc/`（天文・地形の計算）、`tools/verify/`（天文計算の検証ページ）が加わります。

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
                               ctx.calc        ctx.api      ← 0.2.0 以降
                                     ▼            ▼
                              計算 calc/     データ取得 api/

 config.js（設定）は、どの層からも読むだけ
```

- **パネル同士は直接やり取りしません。** 1つを足したり外したりしても、ほかは壊れません
- **計算（calc）は画面に触れません。** 入力から結果を返すだけの関数にして、検証ページから同じ関数を呼べるようにします
- **データ取得（api）は通信だけ。** 計算や表示はしません

## パネルの足し方

1. `js/panels/<名前>/panel.js` を作る（`js/panels/location/panel.js` をコピーすると早い）
2. 見た目が必要なら、同じフォルダに `panel.css` を作り、panel.js に `css: true` と書く
3. `js/panels/index.js` に import を1行足し、`PANELS` に加える

panel.js の決まりごとは `js/core/panel-registry.js` の先頭に書いてあります。

## 設定を変えるには

色・背景地図・シートの高さ・出典の一覧・ライブラリのバージョンは、すべて `js/config.js` にあります。

## 手元で動かすには

JavaScript のモジュールを使っているため、ファイルをダブルクリックして開くだけでは動きません。次のどちらかで開いてください。

- GitHub Pages に置いて、公開された URL で開く（いちばん簡単）
- パソコンで `python3 -m http.server` をこのフォルダで実行し、ブラウザで `http://localhost:8000` を開く

## 出典・ライセンス

- 背景地図：[地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（国土地理院）、[OpenStreetMap](https://www.openstreetmap.org/copyright)（© OpenStreetMap contributors）
- 地図ライブラリ：[MapLibre GL JS](https://maplibre.org/) 6.22.0（BSD 3-Clause）

画面の地図には表示中の背景地図の出典が常に表示され、シートの下にも一覧があります。
