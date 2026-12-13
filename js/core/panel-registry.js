// パネル（機能のまとまり）を登録して、シートの中に並べる仕組みです。
//
// パネルは次の形のオブジェクトを export default します（js/panels/location/panel.js が見本）。
//   {
//     id: 'sun',              // 一意の名前。フォルダ名と同じにする
//     title: '太陽',           // 見出し
//     icon: 'sun',            // js/ui/icons.js のアイコン名
//     order: 20,              // 並び順（小さいほど上）
//     css: true,              // 同じフォルダの panel.css を読み込むなら true
//     requiresLocation: true, // 地点が決まるまで「地点を選んでください」と出すなら true（省略時 true）
//     mount(el, ctx) {},      // 最初に1回：el の中に HTML を作る
//     update(state, ctx, prev) {}, // 地点や日時が変わるたびに呼ばれる
//     unmount() {},           // 片付け（省略可）
//   }
//
// ctx（パネルに渡す道具箱）: { config, store, icons, toast }
// 今後 api（データ取得）・calc（計算）・overlays（地図に描く窓口）が加わります。

import { icon } from '../ui/icons.js';

export function createPanelRegistry({ container, store, ctx }) {
  const entries = [];

  function loadCss(panel) {
    if (!panel.css) return;
    const href = new URL(`../panels/${panel.id}/panel.css`, import.meta.url).href;
    if (document.querySelector(`link[data-panel-css="${panel.id}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.panelCss = panel.id;
    document.head.appendChild(link);
  }

  function render(entry, state, prev) {
    const { panel, body, empty } = entry;
    const needsLocation = panel.requiresLocation !== false;
    const waiting = needsLocation && !state.location;
    empty.hidden = !waiting;
    body.hidden = waiting;
    if (waiting) return;
    try {
      panel.update?.(state, ctx, prev);
    } catch (err) {
      console.error(`[panel:${panel.id}] 更新でエラー`, err);
    }
  }

  function register(panels) {
    const sorted = [...panels].sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
    for (const panel of sorted) {
      if (entries.some((e) => e.panel.id === panel.id)) {
        console.warn(`[panel] 同じ id のパネルがあります: ${panel.id}`);
        continue;
      }
      loadCss(panel);

      const section = document.createElement('section');
      section.className = `panel panel--${panel.id}`;
      section.id = `panel-${panel.id}`;
      section.setAttribute('aria-labelledby', `panel-${panel.id}-title`);
      section.innerHTML = `
        <h2 class="panel__title" id="panel-${panel.id}-title">${icon(panel.icon, 18)}<span>${panel.title}</span></h2>
        <p class="panel__empty" hidden>地図をタップするか、右上の現在地ボタンで地点を選んでください。</p>
        <div class="panel__body"></div>`;
      container.appendChild(section);

      const entry = {
        panel,
        section,
        empty: section.querySelector('.panel__empty'),
        body: section.querySelector('.panel__body'),
      };
      try {
        panel.mount?.(entry.body, ctx);
      } catch (err) {
        console.error(`[panel:${panel.id}] 準備でエラー`, err);
      }
      entries.push(entry);
      render(entry, store.get(), null);
    }
  }

  store.subscribe((state, prev) => {
    for (const entry of entries) render(entry, state, prev);
  });

  return { register };
}
