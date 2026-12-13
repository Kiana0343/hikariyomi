// 地図の右上に置く自作ボタン（背景地図の切り替え・現在地）。
// MapLibre の「コントロール」の形（onAdd / onRemove）で作ります。

import { icon } from '../ui/icons.js';

// 背景地図の切り替えボタンとメニュー
export class BasemapControl {
  constructor({ config, store }) {
    this.config = config;
    this.store = store;
  }

  onAdd() {
    const wrap = document.createElement('div');
    wrap.className = 'maplibregl-ctrl map-ctrl-wrap';
    const options = this.config.basemaps
      .map(
        (b) =>
          `<label><input type="radio" name="basemap" value="${b.id}">${b.label}</label>`,
      )
      .join('');
    wrap.innerHTML = `
      <div class="maplibregl-ctrl-group">
        <button type="button" class="map-btn" aria-label="背景地図を切り替える" aria-expanded="false" aria-controls="basemap-menu">${icon('layers', 22)}</button>
      </div>
      <fieldset class="basemap-menu" id="basemap-menu" hidden>
        <legend>背景地図</legend>
        ${options}
      </fieldset>`;

    const button = wrap.querySelector('button');
    const menu = wrap.querySelector('fieldset');

    const sync = () => {
      for (const input of menu.querySelectorAll('input')) {
        input.checked = input.value === this.store.get().basemap;
      }
    };
    const open = (yes) => {
      menu.hidden = !yes;
      button.setAttribute('aria-expanded', String(yes));
      if (yes) sync();
    };

    button.addEventListener('click', () => open(menu.hidden));
    menu.addEventListener('change', (e) => {
      this.store.set({ basemap: e.target.value });
      open(false);
    });
    // メニューの外をタップしたら閉じる
    this.onDocClick = (e) => {
      if (!wrap.contains(e.target)) open(false);
    };
    document.addEventListener('pointerdown', this.onDocClick);

    this.wrap = wrap;
    return wrap;
  }

  onRemove() {
    document.removeEventListener('pointerdown', this.onDocClick);
    this.wrap.remove();
  }
}

// 現在地ボタン：iPhone の位置情報を1回だけ取得して、その場所を地点にする
export class LocateControl {
  constructor({ onLocate, onError }) {
    this.onLocate = onLocate;
    this.onError = onError;
  }

  onAdd() {
    const group = document.createElement('div');
    group.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    group.innerHTML = `<button type="button" class="map-btn" aria-label="現在地を地点にする">${icon('locate', 22)}</button>`;
    const button = group.querySelector('button');

    button.addEventListener('click', () => {
      if (!('geolocation' in navigator)) {
        this.onError('この端末では現在地を取得できません');
        return;
      }
      button.classList.add('is-busy');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          button.classList.remove('is-busy');
          this.onLocate({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy });
        },
        (err) => {
          button.classList.remove('is-busy');
          const msg =
            err.code === err.PERMISSION_DENIED
              ? '位置情報の利用が許可されていません。設定アプリで、このサイトの位置情報の許可を確認してください'
              : '現在地を取得できませんでした。電波の良い場所でもう一度お試しください';
          this.onError(msg);
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
      );
    });

    this.group = group;
    return group;
  }

  onRemove() {
    this.group.remove();
  }
}
