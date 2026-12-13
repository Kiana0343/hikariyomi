// 表示モード（自動・ライト・ダーク・ナイト）を画面に反映します。
//
//   store の theme（選んだモード）→ 実際の見た目 appearance（'light' | 'dark' | 'night'）を決め、
//   <html> に data-theme="light|dark|night" と data-tone="light|dark" を付けます。
//   色の切り替えは CSS（css/theme.css ほか）が data-tone・data-theme を見て行います。
//     data-tone="dark"   … ダークとナイトの両方（暗い背景の色）
//     data-theme="night" … ナイトだけ（画面全体に赤いフィルターを重ねる）
//
//   theme が 'auto' のときは、端末の設定（ライト／ダーク）が変わるとすぐに追いかけます。
//   決まった appearance は store にも書き込むので、地図（背景地図の暗さ・線の色）もそれを見て変わります。
//
// ページの読み込み直後に色がちらつかないよう、index.html の <head> にも同じ判定の小さなスクリプトがあります。

export function resolveAppearance(theme, prefersDark) {
  if (theme === 'light' || theme === 'dark' || theme === 'night') return theme;
  return prefersDark ? 'dark' : 'light';
}

export function createTheme({ store, config }) {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');

  function apply() {
    const appearance = resolveAppearance(store.get().theme, media.matches);
    root.dataset.theme = appearance;
    root.dataset.tone = appearance === 'light' ? 'light' : 'dark';
    meta?.setAttribute('content', config.theme.metaColor[appearance]);
    if (store.get().appearance !== appearance) store.set({ appearance });
  }

  store.subscribe((state, prev) => {
    if (!prev || state.theme !== prev.theme) apply();
  });
  media.addEventListener?.('change', apply);
  apply();
}
