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
  // 検証：チェックの付いた書類
  verify: '<path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20V4a.5.5 0 0 1 .5-.5z"/><path d="m9 13.5 2 2 4-4.5"/>',
};

export function icon(name, size = 20) {
  const body = PATHS[name] ?? PATHS.pin;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

// 地図に置くピン（色付き）
export function pinSvg(fill, stroke) {
  return `<svg class="pin" viewBox="0 0 32 40" aria-hidden="true"><path d="M16 39s-12-11.2-12-21A12 12 0 0 1 28 18c0 9.8-12 21-12 21z" fill="${fill}" stroke="${stroke}" stroke-width="2"/><circle cx="16" cy="17.5" r="4.5" fill="${stroke}"/></svg>`;
}
