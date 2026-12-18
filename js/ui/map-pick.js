// 「地図で選ぶ」の案内（地図の上の帯）。パネルが地図の上の1点を選んでほしいときに使います。
//
//   パネルから：
//     ctx.store.set({ mapPick: { prompt: '…をタップしてください', onPick: ({ lat, lon }) => { … } } });
//   すると：
//     - 地図の上に案内の帯（「やめる」ボタンつき）が出て、シートが下まで下がる
//     - 次に地図をタップした場所が onPick に渡り（地点は変わらない）、帯が消えてシートが元の高さに戻る
//       （タップの受け取りは js/map/map-view.js）
//     - 「やめる」か Esc キーで取りやめ（onCancel があれば呼ぶ）
//
// 被写体パネルの「地図で決める」が使います。フェーズ3の「撮影地と被写体の2点」でも使う予定です。

import { icon } from './icons.js';
import { escapeHtml } from './format.js';

export function createMapPick({ el, store, sheet }) {
  const bar = document.createElement('div');
  bar.className = 'map-pick';
  bar.setAttribute('role', 'status');
  bar.hidden = true;
  el.appendChild(bar);
  let restoreSnap = null;

  const cancel = () => {
    const pick = store.get().mapPick;
    if (!pick) return;
    store.set({ mapPick: null });
    pick.onCancel?.();
  };

  bar.addEventListener('click', (e) => {
    if (e.target.closest('[data-cancel]')) cancel();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancel();
  });

  store.subscribe((state, prev) => {
    if (state.mapPick === prev.mapPick) return;
    const pick = state.mapPick;
    if (pick) {
      bar.innerHTML = `${icon('pin', 18)}<span class="map-pick__text">${escapeHtml(pick.prompt ?? '地図をタップしてください')}</span><button type="button" class="map-pick__cancel" data-cancel>やめる</button>`;
      bar.hidden = false;
      el.classList.add('is-picking');
      // 地図が見えるように、シートを下げる（終わったら元に戻す）
      if (restoreSnap == null) restoreSnap = sheet.snap;
      sheet.snapTo('peek');
    } else {
      bar.hidden = true;
      el.classList.remove('is-picking');
      if (restoreSnap) sheet.snapTo(restoreSnap);
      restoreSnap = null;
    }
  });
}
