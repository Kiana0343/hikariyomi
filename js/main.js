// 起動の流れ：
//   1. 設定（config.js）の色を CSS 変数に書き出す
//   2. 状態の入れ物（store）を作る
//   3. 下からのシートと時刻バーを準備し、パネルを登録する
//   4. 天文計算のライブラリを読み込み始める（終わったらパネルとスライダーの色帯を描き直す）
//   5. 地図を準備し、パネルが線を描く窓口（overlays）をつなぐ
//   6. 「今の時刻」を1分ごとに進める（時刻バーで日時を選んでいる間は止める）
// 新しい機能は、ここではなく js/panels/ にパネルとして足すのが基本です。

import { CONFIG } from './config.js';
import { createStore } from './core/store.js';
import { createPanelRegistry } from './core/panel-registry.js';
import { createBottomSheet } from './ui/bottom-sheet.js';
import { renderCredits } from './ui/attribution.js';
import { createToast } from './ui/toast.js';
import { createTimeControl } from './ui/time-control.js';
import { icon } from './ui/icons.js';
import { createMapView } from './map/map-view.js';
import { createOverlays } from './map/overlays.js';
import { createCalc } from './calc/index.js';
import { createApi } from './api/index.js';
import { isBasemap } from './map/basemaps.js';
import { PANELS } from './panels/index.js';

// 1. 配色を CSS 変数へ（例：palette.ink → --c-ink）
for (const [name, value] of Object.entries(CONFIG.palette)) {
  document.documentElement.style.setProperty(`--c-${name}`, value);
}

// 2. 状態
const store = createStore({
  location: null, // { lat, lon, source }
  datetime: new Date(), // 見たい日時（時刻バーで選ぶ）
  followNow: true, // true の間は datetime を今の時刻に合わせて進める。時刻バーで日時を選ぶと false、「今」で true に戻る
  basemap: isBasemap(CONFIG, CONFIG.defaultBasemap) ? CONFIG.defaultBasemap : CONFIG.basemaps[0].id,
});

const toast = createToast(document.getElementById('toast'));

// 3. シートとパネル
const sheet = createBottomSheet({
  sheet: document.getElementById('sheet'),
  grip: document.getElementById('sheet-grip'),
  config: CONFIG,
});

const calc = createCalc(CONFIG);
// 時刻バー。スライダーの溝に光の色帯を描くため、計算層（calc）も渡す
const timeControl = createTimeControl({ el: document.getElementById('time-control'), store, config: CONFIG, calc });

const overlays = createOverlays({ config: CONFIG }); // 地図の準備ができる前に描いた分は、準備ができてから出る
const api = createApi(CONFIG); // データ取得（天気など）
const ctx = { config: CONFIG, store, icons: { icon }, toast, calc, overlays, api };
const registry = createPanelRegistry({ container: document.getElementById('panels'), store, ctx });
registry.register(PANELS);
renderCredits(document.getElementById('credits'), CONFIG);

// 4. 天文計算のライブラリ（地図とは別に読み込み、失敗しても地図は使える）
calc
  .ready()
  .then(() => {
    registry.setCalcState('ready');
    timeControl.refreshBand();
  })
  .catch((err) => {
    console.error('[calc] 天文計算のライブラリを読み込めませんでした', err);
    registry.setCalcState('error');
  });

// 5. 地図
createMapView({
  container: document.getElementById('map'),
  config: CONFIG,
  store,
  toast,
  coveredHeight: () => sheet.coveredHeight(),
})
  .then(({ map, ml }) => overlays.attach(map, ml))
  .catch((err) => {
    console.error('[map] 地図を読み込めませんでした', err);
    toast('地図を読み込めませんでした。通信状態を確認して、ページを開き直してください', 8000);
  });

// 6. 今の時刻に合わせる：1分ごと、またホーム画面のアプリに戻ってきたとき
function followNow() {
  if (store.get().followNow) store.set({ datetime: new Date() });
}
setInterval(followNow, CONFIG.nowRefreshSec * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') followNow();
});

// 開発中の確認用（ブラウザのコンソールで hikariyomi.store.get() など）
window.hikariyomi = { store, config: CONFIG, calc, overlays, api };
