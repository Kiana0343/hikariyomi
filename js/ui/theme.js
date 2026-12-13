// 表示モード（自動・ライト・ダーク）を画面に反映します。
//
//   store の theme（選んだモード）→ 実際の見た目 appearance（'light' | 'dark'）を決め、
//   <html> に data-theme="light|dark" と data-tone="light|dark"（同じ値）を付けます。
//   さらに、ダークで「地図も暗くする」（store の darkMap）を選んでいれば data-map="dark"、それ以外は "light"。
//   色の切り替えは CSS が見て行います：
//     [data-tone="dark"] … 画面（シート・ボタン・図）の暗い色
//     [data-map="dark"]  … 地図の上の札・数字と、パネルの「線の見本」の色（暗い地図に合わせる）
//
//   theme が 'auto' のときは、端末の設定（ライト／ダーク）が変わるとすぐに追いかけます。
//   決まった値は store の appearance・mapAppearance にも書き込み、地図（背景地図の暗さ・線の色）がそれを見て変わります。
//
// ページの読み込み直後に色がちらつかないよう、index.html の <head> にも同じ判定の小さなスクリプトがあります。

export function resolveAppearance(theme, prefersDark) {
  if (theme === 'light' || theme === 'dark') return theme;
  return prefersDark ? 'dark' : 'light';
}

export function createTheme({ store, config }) {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');

  function apply() {
    const { theme, darkMap } = store.get();
    const appearance = resolveAppearance(theme, media.matches);
    const mapAppearance = appearance === 'dark' && darkMap ? 'dark' : 'light';
    root.dataset.theme = appearance;
    root.dataset.tone = appearance;
    root.dataset.map = mapAppearance;
    meta?.setAttribute('content', config.theme.metaColor[appearance]);
    const s = store.get();
    if (s.appearance !== appearance || s.mapAppearance !== mapAppearance) store.set({ appearance, mapAppearance });
  }

  store.subscribe((state, prev) => {
    if (!prev || state.theme !== prev.theme || state.darkMap !== prev.darkMap) apply();
  });
  media.addEventListener?.('change', apply);
  apply();
}
