// 地図の準備と、地図まわりの操作をまとめたところ。
//   - MapLibre GL JS を CDN から読み込む
//   - 地図をタップしたら、その場所を「地点」として store に書き込む
//   - store の地点・背景地図が変わったら、ピンと背景地図を更新する

import { buildStyle, setBasemap } from './basemaps.js';
import { BasemapControl, LocateControl } from './controls.js';
import { pinSvg } from '../ui/icons.js';
import { changed } from '../core/store.js';

function loadCss(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}

export async function createMapView({ container, config, store, toast, coveredHeight }) {
  loadCss(config.cdn.maplibreCss);
  const ml = await import(config.cdn.maplibreJs);

  const { lat, lon, zoom } = config.defaultView;
  const map = new ml.Map({
    container,
    style: buildStyle(config, store.get().basemap),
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
      onLocate: ({ lat, lon }) => {
        store.set({ location: { lat, lon, source: 'gps' } });
        map.easeTo({
          center: [lon, lat],
          zoom: Math.max(map.getZoom(), 14),
          padding: { top: 0, right: 0, left: 0, bottom: coveredHeight() },
        });
      },
      onError: (msg) => toast(msg, 5000),
    }),
    'top-right',
  );
  map.addControl(new ml.ScaleControl({ unit: 'metric' }), 'bottom-left');

  // ピン（地点が決まるまでは置かない）
  const pinEl = document.createElement('div');
  pinEl.innerHTML = pinSvg(config.palette.amber, config.palette.ink);
  const pin = new ml.Marker({ element: pinEl, anchor: 'bottom' });

  // 地図をタップ → 地点を書き込む
  map.on('click', (e) => {
    store.set({ location: { lat: e.lngLat.lat, lon: e.lngLat.lng, source: 'tap' } });
  });

  // store の変化を地図に反映
  const apply = (state, prev) => {
    if (changed(state, prev, 'location')) {
      if (state.location) pin.setLngLat([state.location.lon, state.location.lat]).addTo(map);
      else pin.remove();
    }
    if (changed(state, prev, 'basemap') && prev) {
      setBasemap(map, config, state.basemap);
    }
  };
  store.subscribe(apply);
  apply(store.get(), null);

  return { map, ml };
}
