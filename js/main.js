// 起動の流れ：
//   1. 設定（config.js）の色を CSS 変数に書き出す
//   2. 状態の入れ物（store）を作る。共有 URL の項目 → 端末に保存した内容 → 既定値 の順に使う（被写体の向きも）
//      表示モード（ライト・ダーク）をすぐに反映し、変わった内容は端末に保存する
//   3. 下からのシート・時刻バー・検索欄・「地図で選ぶ」の案内を準備し、パネルを登録する（パネルの畳む・開くも保存する）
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
import { createStorage } from './core/storage.js';
import { readUrlState, clearUrlState, buildShareUrl } from './core/url-state.js';
import { createTheme } from './ui/theme.js';
import { createSearchBox } from './ui/search-box.js';
import { createOffline, mountAppInfo } from './ui/offline.js';
import { createMapPick } from './ui/map-pick.js';
import { normalizeSubject } from './core/subject.js';
import { normalizeTarget } from './core/target.js';
import { linkFavoriteSubject, favoriteSubject } from './core/favorite-subject.js';

// 1. 配色を CSS 変数へ（例：palette.ink → --c-ink）
for (const [name, value] of Object.entries(CONFIG.palette)) {
  document.documentElement.style.setProperty(`--c-${name}`, value);
}

// 2. 状態
const storage = createStorage(CONFIG);
const saved = storage.load(); // 端末に保存したお気に入り・設定・前回の地点
const shared = readUrlState(window.location.search, CONFIG); // 共有 URL の項目（?lat=…&lon=…&t=…）
clearUrlState(CONFIG);
const isPlainObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const isTheme = (id) => CONFIG.theme.options.some((o) => o.id === id);
// 0.18.0・0.18.1 でまとめたパネルの「開く・畳む」を、まとめた先に引き継ぐ（どちらかが開いていれば開く）
//   光の色帯 → 太陽と光（sun）、撮影の注意 → 天気（weather）、霞み → 霧・霞み（fog）、
//   撮影地と被写体 → 被写体（subject）、建物と影 → 山と建物の影（horizon）
function migratePanelsOpen(p) {
  const out = { ...p };
  for (const [from, to] of [['light-timeline', 'sun'], ['cautions', 'weather'], ['haze', 'fog'], ['target', 'subject'], ['buildings', 'horizon']]) {
    if (from in out) {
      if (out[from] === true) out[to] = true;
      delete out[from];
    }
  }
  return out;
}
const lastLocation = saved.last ? { lat: saved.last.lat, lon: saved.last.lon, source: 'last', ...(saved.last.name ? { name: saved.last.name } : {}) } : null;

const store = createStore({
  location: shared.location ?? lastLocation, // { lat, lon, source, name? }
  datetime: shared.datetime ?? new Date(), // 見たい日時（時刻バーで選ぶ）
  followNow: !shared.datetime, // true の間は datetime を今の時刻に合わせて進める。時刻バーで日時を選ぶと false、「今」で true に戻る
  basemap: [shared.basemap, saved.settings.basemap, CONFIG.defaultBasemap].find((id) => isBasemap(CONFIG, id)) ?? CONFIG.basemaps[0].id,
  theme: isTheme(saved.settings.theme) ? saved.settings.theme : CONFIG.theme.default, // 選んだ表示モード（auto など）
  darkMap: typeof saved.settings.darkMap === 'boolean' ? saved.settings.darkMap : CONFIG.theme.darkMapDefault, // ダークのとき地図も暗くするか
  appearance: 'light', // 実際の見た目（light / dark）。js/ui/theme.js が決める
  mapAppearance: 'light', // 地図の見た目（dark はダークで地図も暗くするとき）。js/ui/theme.js が決める
  favorites: saved.favorites, // お気に入り地点 [{ id, name, memo, lat, lon }]
  // 被写体の向き { mode: 'face'|'line', az }（js/core/subject.js）。決めていなければ null。
  //   共有 URL → 地点がお気に入りならその向き → 最後に決めた向き の順
  subject: shared.subject ?? favoriteSubject(saved.favorites, shared.location ?? lastLocation) ?? normalizeSubject(saved.settings.subject),
  // パネルの畳む・開く { パネルの id: true（開く）/ false（畳む） }。書いていないパネルは config.panels.defaultOpen に従う
  panelsOpen: migratePanelsOpen(isPlainObject(saved.settings.panelsOpen) ? saved.settings.panelsOpen : {}),
  // 撮影地と被写体の「被写体」の地点 { lat, lon, heightM }（js/core/target.js）。撮影地はピン（location）。共有 URL → 最後に選んだ地点
  target: shared.target ?? normalizeTarget(saved.settings.target, CONFIG),
  mapPick: null, // パネルが「地図で選ぶ」を頼んでいる間だけ入る { prompt, onPick, onCancel }（js/ui/map-pick.js）
  // 山の稜線パネルが計算した稜線 { key（地点の目印）, profile }。ほかのパネルが山の影に使う（js/calc/horizon.js の shadeFor）。保存はしない
  horizon: null,
  // 建物と影パネルが読み込んだ建物 { key（地点の目印）, model, covered }。ほかのパネルが建物の影に使う（js/calc/shade.js）。保存はしない
  //   covered が false なら、その地点は PLATEAU の対応地域の外（model は null）
  buildings: null,
  online: navigator.onLine !== false, // 電波があるか（js/ui/offline.js。0.17.0〜）
  savedData: false, // 天気などを、オフラインのため保存した分で出しているか（js/api/http.js が知らせる）
});

// お気に入りの地点ごとに被写体の向きを覚える
linkFavoriteSubject(store);

// 表示モードを画面に反映（端末の設定が変わったときも追いかける）
createTheme({ store, config: CONFIG });

// 変わった内容を端末に保存する
store.subscribe((state, prev) => {
  if (state.favorites !== prev.favorites) storage.save({ favorites: state.favorites });
  if (
    state.theme !== prev.theme ||
    state.basemap !== prev.basemap ||
    state.darkMap !== prev.darkMap ||
    state.subject !== prev.subject ||
    state.target !== prev.target ||
    state.panelsOpen !== prev.panelsOpen
  ) {
    storage.save({
      settings: {
        ...storage.load().settings,
        theme: state.theme,
        basemap: state.basemap,
        darkMap: state.darkMap,
        subject: state.subject,
        target: state.target,
        panelsOpen: state.panelsOpen,
      },
    });
  }
  if (state.location !== prev.location && state.location) {
    const { lat, lon, name } = state.location;
    storage.save({ last: { lat, lon, ...(name ? { name } : {}) } });
  }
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
const api = createApi(CONFIG); // データ取得（天気・地名検索など）
let mapRef = null; // 地図の準備ができたら入る（共有 URL にズームを入れるため）
// 地図の見え方をパネルから変える窓口（建物と影パネルの「立体で見る」）。地図の準備ができる前に頼まれた分は、準備ができてから
let mapSetPitch = null;
let pendingPitch = null;
const view = {
  setPitch: (deg) => {
    if (mapSetPitch) mapSetPitch(deg);
    else pendingPitch = deg;
  },
  pitch: () => mapRef?.getPitch() ?? pendingPitch ?? 0,
};
// 共有用の URL を作る道具（地点パネルの「共有」ボタンが使う）
//   name を渡すと、その名前を URL に入れる（お気に入りの名前など）
const share = {
  url: ({ name } = {}) => {
    const state = store.get();
    const location = state.location && name ? { ...state.location, name } : state.location;
    return buildShareUrl({ ...state, location }, CONFIG, { zoom: mapRef?.getZoom() });
  },
};
// お気に入りの管理画面を開く（0.18.0〜。地点パネルの「名前・メモを直す」から。id の行を開く）
let searchBox = null;
const favorites = { manage: (id) => searchBox?.manageFavorites(id) };
const ctx = { config: CONFIG, store, icons: { icon }, toast, calc, overlays, api, share, view, favorites };
const registry = createPanelRegistry({ container: document.getElementById('panels'), store, ctx });
registry.register(PANELS);
renderCredits(document.getElementById('credits'), CONFIG);
// オフラインの印、端末への保存とホーム画面への追加の案内（0.17.0〜）
createOffline({ el: document.getElementById('app'), store, config: CONFIG });
mountAppInfo({ el: document.getElementById('credits'), config: CONFIG, toast, storage, store, getMap: () => mapRef });
searchBox = createSearchBox({ el: document.getElementById('search'), store, config: CONFIG, api, toast });
createMapPick({ el: document.getElementById('app'), store, sheet });
if (shared.location || shared.datetime || shared.subject || shared.target) {
  const extra = [shared.subject && '被写体の向き', shared.target && '被写体の場所'].filter(Boolean).join('・');
  toast(`共有された地点・日時${extra ? `・${extra}` : ''}を表示しています`);
}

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
let viewTimer = 0;
const isView = (v) => v && [v.lat, v.lon, v.zoom].every((n) => typeof n === 'number' && Number.isFinite(n)) && Math.abs(v.lat) <= 90 && Math.abs(v.lon) <= 180;
createMapView({
  container: document.getElementById('map'),
  config: CONFIG,
  store,
  toast,
  coveredHeight: () => sheet.coveredHeight(),
  initialZoom: shared.zoom,
  // 前回の地図の中心と拡大率（0.18.0〜）。動かし終えるたびに少し待って端末に覚える
  lastView: isView(saved.settings.mapView) ? saved.settings.mapView : null,
  onViewChange: (v) => {
    clearTimeout(viewTimer);
    viewTimer = setTimeout(() => storage.save({ settings: { ...storage.load().settings, mapView: v } }), 800);
  },
})
  .then(({ map, ml, setPitch }) => {
    mapRef = map;
    mapSetPitch = setPitch;
    if (pendingPitch != null) setPitch(pendingPitch);
    overlays.setAppearance(store.get().mapAppearance);
    overlays.attach(map, ml);
  })
  .catch((err) => {
    console.error('[map] 地図を読み込めませんでした', err);
    toast('地図を読み込めませんでした。通信状態を確認して、ページを開き直してください', 8000);
  });

// 地図の線の色を、地図の暗さに合わせる
store.subscribe((state, prev) => {
  if (state.mapAppearance !== prev.mapAppearance) overlays.setAppearance(state.mapAppearance);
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
window.hikariyomi = { store, config: CONFIG, calc, overlays, api, storage, view, map: () => mapRef };
