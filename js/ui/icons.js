// 自作の SVG アイコン集（線画・24×24 の枠）。
// icon('locate', 20) のように呼ぶと、<svg>…</svg> の文字列が返ります。色は周りの文字色（currentColor）に合わせます。

const PATHS = {
  // 現在地：照準
  locate: '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
  // 背景地図：重なった紙
  layers: '<path d="M12 3.5 21 8l-9 4.5L3 8z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16 9 4.5 9-4.5"/>',
  // 地点：ピン
  pin: '<path d="M12 21s-6.5-6.2-6.5-11A6.5 6.5 0 0 1 18.5 10c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  // 外部リンク
  external: '<path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  // コピー
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 5.5v-1a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h1"/>',
  // 完了
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  // 太陽：地平線と半円（ロゴと同じ考え方）
  sun: '<path d="M7 16a5 5 0 0 1 10 0"/><path d="M3 16h18M12 5v2.5M5.6 8.6l1.7 1.7M18.4 8.6l-1.7 1.7M8 19.5h8"/>',
  // 月：三日月
  moon: '<path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z"/>',
  // 日の出：地平線の半円と上向きの矢印
  sunrise: '<path d="M7 17a5 5 0 0 1 10 0"/><path d="M3 17h18M6 20.5h12"/><path d="M12 3.5v6M9.5 6 12 3.5 14.5 6"/>',
  // 日の入り：地平線の半円と下向きの矢印
  sunset: '<path d="M7 17a5 5 0 0 1 10 0"/><path d="M3 17h18M6 20.5h12"/><path d="M12 3.5v6M9.5 7 12 9.5 14.5 7"/>',
  // 月の出：地平線から出る三日月と上向きの矢印
  moonrise: '<path d="M7.5 17a4.5 4.5 0 0 1 9 0"/><path d="M11 12.7a5 5 0 0 0 1.6 4.3"/><path d="M3 17h18M6 20.5h12"/><path d="M12 3.5v5M9.8 5.7 12 3.5l2.2 2.2"/>',
  // 月の入り：地平線へ沈む三日月と下向きの矢印
  moonset: '<path d="M7.5 17a4.5 4.5 0 0 1 9 0"/><path d="M11 12.7a5 5 0 0 0 1.6 4.3"/><path d="M3 17h18M6 20.5h12"/><path d="M12 3.5v5M9.8 6.3 12 8.5l2.2-2.2"/>',
  // 光の色帯：区切られた帯と、上に小さな太陽
  light: '<rect x="2.5" y="12" width="19" height="7" rx="1.2"/><path d="M7.5 12v7M10.5 12v7M14.5 12v7"/><path d="M9 8.5a3 3 0 0 1 6 0M12 3v1.5"/>',
  // 天気：雲と、のぞく太陽
  weather: '<path d="M9.5 8.2a3.6 3.6 0 0 1 6.3 1"/><path d="M9.5 3v1.6M4.4 5.4l1.1 1.1M3 10.2h1.6"/><path d="M7 20h10.5a3.5 3.5 0 0 0 .3-7 5 5 0 0 0-9.6-.9A4 4 0 0 0 7 20z"/>',
  // 朝焼け・夕焼け：地平線の半円の太陽と、その上のたなびく雲
  glow: '<path d="M8 18a4 4 0 0 1 8 0"/><path d="M3 18h18M6 21h12"/><path d="M4 8.5h9a2.5 2.5 0 0 0 0-5M9 12.5h9.5a2 2 0 0 1 0 4"/>',
  // 撮影の注意：三脚とカメラ
  tripod: '<rect x="7.5" y="3.5" width="9" height="6" rx="1.2"/><path d="M12 9.5v3M12 12.5 7 21M12 12.5l5 8.5M12 12.5V21"/>',
  // レンズの曇り：レンズ（二重の円）と水滴
  lens: '<circle cx="11" cy="12" r="7.5"/><circle cx="11" cy="12" r="3.5"/><path d="M19.5 3.5s-2 2.3-2 3.6a2 2 0 0 0 4 0c0-1.3-2-3.6-2-3.6z"/>',
  // 風（三脚ブレ）：流れる線
  wind: '<path d="M3 8.5h11a2.5 2.5 0 1 0-2.5-2.5"/><path d="M3 12.5h15a2.5 2.5 0 1 1-2.5 2.5"/><path d="M3 16.5h7"/>',
  // 霧・雲海：山の頂と、そのすそに広がる雲の層
  seaOfClouds: '<path d="M3 13.5 9 6l3.5 4 2-2.5 6.5 6"/><path d="M2.5 16.5c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 5 0"/><path d="M4.5 20h15"/>',
  // 霧：横に流れる線
  mist: '<path d="M4 8h12M2.5 12h16M6 16h14M4 20h9"/>',
  // 星空・天の川：点の星と、空を横切る天の川の帯
  stars: '<path d="M2.5 18.5c4-6 10.5-9.5 19-10.5" stroke-dasharray="2 2"/><path d="M2.5 21.5h19"/><circle cx="6" cy="6" r="1.3"/><circle cx="14.5" cy="4.5" r="0.9"/><circle cx="18.5" cy="14" r="1.1"/><circle cx="10.5" cy="10.5" r="0.8"/>',
  // 霞み・空の抜け：重なる山並みと、遠くほど薄い線
  haze: '<path d="M2.5 19 8 12l3.5 4 3-3.5 7 6.5"/><path d="M5 8.5h7M3 5.5h12M14.5 8.5h6" stroke-dasharray="2 2"/>',
  // 山の稜線と日の出入り：二つの山の間から出る太陽
  ridge: '<path d="M2.5 19.5 8 11l3.5 4.5L15 10l6.5 9.5z"/><path d="M9.8 8.2a3.2 3.2 0 0 1 6.2-.6M12.5 2.5V4M7 5l1 1M18.5 5l-1 1"/>',
  // 被写体の向き：建物の正面と、そこから出る向きの矢印、太陽
  facing: '<path d="M2.5 20.5h19"/><path d="M4 20.5V8h7v12.5"/><path d="M6.5 11v1.5M8.5 11v1.5M6.5 15v1.5M8.5 15v1.5"/><path d="M13.5 14.5h7M18 12l2.5 2.5L18 17"/><circle cx="17.5" cy="6" r="2"/>',
  // 海辺（潮位・波）：うねる波と、潮位の上がり下がりの目盛り
  wave: '<path d="M2.5 15c1.6-1.3 3.2-1.3 4.8 0s3.2 1.3 4.8 0 3.2-1.3 4.8 0 2.4 1.3 4.6.2"/><path d="M2.5 19.5c1.6-1.3 3.2-1.3 4.8 0s3.2 1.3 4.8 0 3.2-1.3 4.8 0 2.4 1.3 4.6.2"/><path d="M17.5 3.5v7.5M15.5 5.5l2-2 2 2M15.5 9l2 2 2-2"/><path d="M4 9.5c1.5-3 4.5-4 7-2.5"/>',
  // 満潮：上向きの三角と水面
  tideHigh: '<path d="M12 4l5 7H7z"/><path d="M3 16c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0"/><path d="M3 20h18"/>',
  // 干潮：下向きの三角と水面
  tideLow: '<path d="M12 11L7 4h10z"/><path d="M3 16c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0"/><path d="M3 20h18"/>',
  // 地図で決める：ピンと、そこへ向かう線
  pickOnMap: '<path d="M15 20s-4.5-4.3-4.5-7.6a4.5 4.5 0 0 1 9 0c0 3.3-4.5 7.6-4.5 7.6z"/><circle cx="15" cy="12.4" r="1.5"/><path d="M3.5 20.5l5-5" stroke-dasharray="2 2"/><circle cx="3.5" cy="20.5" r="1" fill="currentColor"/>',
  // 検索：虫めがね
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5.5 5.5"/>',
  // お気に入り：星（線）
  star: '<path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  // お気に入り（登録済み）：塗った星
  starFilled: '<path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" fill="currentColor"/>',
  // 共有：箱から上へ出る矢印（iPhone の共有と同じ考え方）
  share: '<path d="M12 3.5v11M8.5 7 12 3.5 15.5 7"/><path d="M8 10.5H6.5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H16"/>',
  // 表示モード：半分だけ塗った円（明るい／暗い）
  contrast: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/>',
  // 閉じる・消す：×
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  // 上へ・下へ（お気に入りの並べ替え。0.17.0〜）
  moveUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  moveDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  // 書き出す：箱から上へ出る矢印 / 読み込む：箱へ入る矢印
  exportFile: '<path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M4.5 13.5v5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5"/>',
  importFile: '<path d="M12 3.5V15M7.5 10.5 12 15l4.5-4.5"/><path d="M4.5 13.5v5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5"/>',
  // オフライン：電波の弧と斜線
  offline: '<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.8 15.8a4.6 4.6 0 0 1 6.4 0"/><circle cx="12" cy="19" r="1.2" fill="currentColor" stroke="none"/><path d="M4 3.5 20 20.5"/>',
  // ホーム画面に追加：四角に＋
  addHome: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M12 8.5v7M8.5 12h7"/>',
  // 削除：ごみ箱
  trash: '<path d="M4.5 6.5h15M9.5 6.5V4.5h5v2"/><path d="M6.5 6.5l.9 13a1 1 0 0 0 1 .9h7.2a1 1 0 0 0 1-.9l.9-13"/><path d="M10 10.5v6M14 10.5v6"/>',
  // 書き込み：鉛筆
  edit: '<path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-4-4L4 16z"/><path d="m14 6 4 4"/>',
  // 検証：チェックの付いた書類
  verify: '<path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20V4a.5.5 0 0 1 .5-.5z"/><path d="m9 13.5 2 2 4-4.5"/>',
  // 開く・畳む：下向きの山形（開いているときは CSS で上向きに回す）
  chevron: '<path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>',
  // すべて畳む：上下から真ん中へ寄せる矢印
  foldAll: '<path d="M4 12h16"/><path d="m8.5 4.5 3.5 3.5 3.5-3.5M8.5 19.5l3.5-3.5 3.5 3.5"/>',
  // すべて開く：真ん中から上下へ広げる矢印
  unfoldAll: '<path d="M4 12h16"/><path d="m8.5 8 3.5-3.5L15.5 8M8.5 16l3.5 3.5 3.5-3.5"/>',
  // 注意：三角に「！」
  // 撮影地と被写体：手前の目から、山の向こうの旗へ見通す
  // 建物と影：高さの違う2つの建物と、地面に伸びる影
  building: '<path d="M4.5 20V9.5l5-2.5V20"/><path d="M9.5 20V4.5L16 7v13"/><path d="M2.5 20h19"/><path d="M16 20l5.5-3.5"/><path d="M12 9.5h1.5M12 12.5h1.5M12 15.5h1.5M6.5 12h1M6.5 15h1"/>',
  // 立体で見る：傾けた方眼の地面
  tilt: '<path d="M7 8.5h10l4.5 11h-19z"/><path d="M10.5 8.5 9 19.5M13.5 8.5l1.5 11M4.6 14h14.8"/>',
  // 真上から見る：方眼
  topView: '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16"/>',
  sight: '<circle cx="4" cy="15.5" r="1.8"/><path d="M6 14.6 18.5 7.5" stroke-dasharray="2 2.2"/><path d="M19 12.5V3.5l4 1.8-4 1.8" stroke-width="1.5"/><path d="M2.5 20.5h19"/><path d="M8.5 20.5 12.5 16l4 4.5"/>',
  flag: '<path d="M6 21V3.5"/><path d="M6 4h11l-3 4 3 4H6"/>',
  swap: '<path d="M4 8h14M15 4.5 18.5 8 15 11.5"/><path d="M20 16H6M9 12.5 5.5 16 9 19.5"/>',
  ruler: '<rect x="2.5" y="8" width="19" height="8" rx="1"/><path d="M6.5 8v3M10 8v4.5M13.5 8v3M17 8v4.5"/>',
  compassNeedle: '<circle cx="12" cy="12" r="8.5"/><path d="M12 5.5 14.5 12 12 18.5 9.5 12z"/><path d="M9.5 12h5" stroke-width="1.2"/>',
  updown: '<path d="M2.5 20.5h19"/><path d="M4 20.5 9 13l3 3.5 4.5-8 4 12"/><path d="M19.5 3.5v5M17.5 5.5l2-2 2 2"/>',
  alert: '<path d="M12 4 21 19.5H3z"/><path d="M12 10v4.5"/><circle cx="12" cy="17" r=".6" fill="currentColor"/>',
};

export function icon(name, size = 20) {
  const body = PATHS[name] ?? PATHS.pin;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

// 地図に置くピン（色付き）
export function pinSvg(fill, stroke) {
  return `<svg class="pin" viewBox="0 0 32 40" aria-hidden="true"><path d="M16 39s-12-11.2-12-21A12 12 0 0 1 28 18c0 9.8-12 21-12 21z" fill="${fill}" stroke="${stroke}" stroke-width="2"/><circle cx="16" cy="17.5" r="4.5" fill="${stroke}"/></svg>`;
}
