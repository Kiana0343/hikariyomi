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
//     requiresCalc: true,     // 天文計算（ctx.calc）を使うなら true。ライブラリの読み込みが終わるまで「準備中」と出す
//     usesCalc: true,         // 天文計算が無くても描けるが、読み込みが終わったら描き直してほしいなら true（天気パネルの光の色帯など）
//     mount(el, ctx) {},      // 最初に1回：el の中に HTML を作る
//     update(state, ctx, prev) {}, // 地点や日時が変わるたびに呼ばれる
//     unmount(ctx) {},        // 片付け（省略可）。地図に描いたものは ctx.overlays.clear(id) で消す
//   }
//
// ctx（パネルに渡す道具箱）: { config, store, icons, toast, calc, overlays, api }
//   calc     … 計算層（js/calc/index.js）。太陽・月・地図上の距離と方位・天気の値の読み取り
//   overlays … 地図に線や点を描く窓口（js/map/overlays.js）。ctx.overlays.set(パネルの id, { origin, items })
//   api      … データ取得層（js/api/index.js）。天気など、外のサービスへの問い合わせ

import { icon } from '../ui/icons.js';

export function createPanelRegistry({ container, store, ctx }) {
  const entries = [];
  // 天文ライブラリの状態：'loading'（読み込み中）・'ready'（使える）・'error'（読み込めなかった）
  let calcState = 'loading';

  const CALC_MESSAGE = {
    loading: '計算の準備をしています…',
    error: '天文計算のライブラリを読み込めませんでした。通信状態を確認して、ページを開き直してください。',
  };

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
    let message = null;
    if (needsLocation && !state.location) {
      message = '地図をタップするか、上の検索欄・右上の現在地ボタンで地点を選んでください。';
    } else if (panel.requiresCalc && calcState !== 'ready') {
      message = CALC_MESSAGE[calcState];
    }
    empty.textContent = message ?? '';
    empty.hidden = !message;
    body.hidden = Boolean(message);
    if (message) return;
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
        <p class="panel__empty" hidden></p>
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

  // 天文ライブラリの読み込みが終わった（または失敗した）ときに呼ぶ。計算を使うパネルを描き直す
  function setCalcState(next) {
    calcState = next;
    for (const entry of entries) {
      if (entry.panel.requiresCalc || entry.panel.usesCalc) render(entry, store.get(), null);
    }
  }

  return { register, setCalcState };
}
