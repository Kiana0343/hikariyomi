// 地図の準備と、地図まわりの操作をまとめたところ。
//   - MapLibre GL JS を CDN から読み込む
//   - 地図をタップしたら、その場所を「地点」として store に書き込む
//     （パネルが「地図で選ぶ」を頼んでいる間＝store の mapPick があるときは、地点は変えずにその場所を渡す。js/ui/map-pick.js）
//   - store の地点・背景地図が変わったら、ピンと背景地図を更新する
//   - 地図のタップ以外（検索・お気に入り・現在地・共有URL）で地点が変わったら、その場所へ地図を動かす
//   - 地図の見た目（mapAppearance：ダークで「地図も暗くする」のとき dark）が変わったら、背景地図の明るさ・色を変える
//   - 真上から／立体（0.18.2〜）：store の mapTilt が true の間は地図を config.mapTiltDeg 度傾ける（右上のボタンで切り替え）。
//     傾けている間だけ、2本指の上下で傾きを変えられる。北が上のまま（回転はしない）。指で真上近くまで戻したら mapTilt も false にする

import { buildStyle, setBasemap, setBasemapAppearance } from './basemaps.js';
import { BasemapControl, LocateControl, ThemeControl, TiltControl } from './controls.js';
import { pinSvg } from '../ui/icons.js';
import { changed } from '../core/store.js';

function loadCss(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}

// 地図を動かさない地点の選び方（地図をタップしたときは、その場所が既に見えているので動かさない）
const STAY_SOURCES = new Set(['tap']);

export async function createMapView({ container, config, store, toast, coveredHeight, initialZoom, lastView = null, onViewChange = null }) {
  loadCss(config.cdn.maplibreCss);
  const ml = await import(config.cdn.maplibreJs);

  // 最初の表示：共有URLの地点ならそこを。そうでなければ前回の地図の中心・拡大率（lastView、0.18.0〜）、
  // それも無ければ前回の地点、なければ既定の場所
  const start = store.get().location;
  const useLast = lastView && start?.source !== 'url';
  const lat = useLast ? lastView.lat : (start?.lat ?? config.defaultView.lat);
  const lon = useLast ? lastView.lon : (start?.lon ?? config.defaultView.lon);
  const zoom = initialZoom ?? (useLast ? lastView.zoom : start ? config.geocode.flyToZoom : config.defaultView.zoom);
  const map = new ml.Map({
    container,
    style: buildStyle(config, store.get().basemap, store.get().mapAppearance),
    center: [lon, lat],
    zoom,
    maxZoom: 18,
    attributionControl: { compact: false }, // 出典は常に見える状態にする
    dragRotate: false, // 当面は北が上で固定（方位を読み違えないように）
    pitchWithRotate: false,
    touchPitch: false,
  });
  map.touchZoomRotate.disableRotation();

  map.addControl(new BasemapControl({ config, store }), 'top-right');
  map.addControl(
    new LocateControl({
      onLocate: ({ lat, lon }) => store.set({ location: { lat, lon, source: 'gps' } }),
      onError: (msg) => toast(msg, 5000),
    }),
    'top-right',
  );
  map.addControl(new ThemeControl({ config, store }), 'top-right');
  map.addControl(new TiltControl({ store, toast }), 'top-right');
  map.addControl(new ml.ScaleControl({ unit: 'metric' }), 'bottom-left');

  // ピン（地点が決まるまでは置かない）
  const pinEl = document.createElement('div');
  pinEl.innerHTML = pinSvg(config.palette.amber, config.palette.ink);
  const pin = new ml.Marker({ element: pinEl, anchor: 'bottom' });

  // 地図をタップ → 地点を書き込む（「地図で選ぶ」の途中なら、頼んだパネルに場所を渡す）
  map.on('click', (e) => {
    const pick = store.get().mapPick;
    if (pick) {
      store.set({ mapPick: null });
      pick.onPick?.({ lat: e.lngLat.lat, lon: e.lngLat.lng });
      return;
    }
    store.set({ location: { lat: e.lngLat.lat, lon: e.lngLat.lng, source: 'tap' } });
  });

  // store の変化を地図に反映
  const apply = (state, prev) => {
    if (changed(state, prev, 'location')) {
      const loc = state.location;
      if (loc) pin.setLngLat([loc.lon, loc.lat]).addTo(map);
      else pin.remove();
      // 検索・お気に入り・現在地で選んだときは、その場所へ動かす（シートに隠れない位置に）
      if (loc && prev && !STAY_SOURCES.has(loc.source)) {
        map.easeTo({
          center: [loc.lon, loc.lat],
          zoom: Math.max(map.getZoom(), config.geocode.flyToZoom),
          padding: { top: 0, right: 0, left: 0, bottom: coveredHeight() },
        });
      }
    }
    if (changed(state, prev, 'basemap') && prev) {
      setBasemap(map, config, state.basemap);
    }
    if (changed(state, prev, 'mapAppearance') && prev) {
      setBasemapAppearance(map, config, state.mapAppearance);
    }
    if (changed(state, prev, 'mapTilt')) setPitch(state.mapTilt ? config.mapTiltDeg : 0, Boolean(prev));
  };
  // 傾ける・真上からに戻す（animate が false なら、すぐその角度にする）
  function setPitch(deg, animate = true) {
    const p = Math.max(0, Math.min(60, Number(deg) || 0));
    if (p > 0) map.touchPitch.enable();
    else map.touchPitch.disable();
    if (Math.abs(map.getPitch() - p) <= 0.5) return;
    if (animate) map.easeTo({ pitch: p, bearing: 0, duration: 600 });
    else map.jumpTo({ pitch: p, bearing: 0 });
  }
  // 指で真上近くまで戻したら、ボタンも「真上から」に
  map.on('pitchend', () => {
    if (store.get().mapTilt && map.getPitch() < 3) store.set({ mapTilt: false });
  });

  store.subscribe(apply);
  apply(store.get(), null);

  // 地図を動かし終えたら、中心と拡大率を知らせる（端末に覚えて、次に開いたときに同じ見え方にする）
  if (onViewChange) {
    map.on('moveend', () => {
      const c = map.getCenter();
      onViewChange({ lat: Number(c.lat.toFixed(6)), lon: Number(c.lng.toFixed(6)), zoom: Number(map.getZoom().toFixed(2)) });
    });
  }

  return { map, ml };
}
