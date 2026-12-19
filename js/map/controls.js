// 地図の右上に置く自作ボタン（背景地図の切り替え・表示モード・現在地・真上から／立体の切り替え）。
// MapLibre の「コントロール」の形（onAdd / onRemove）で作ります。

import { icon } from '../ui/icons.js';

// ボタンを押すと選択肢のメニューが開くコントロール（背景地図・表示モードで共通）
//   options: [{ id, label, note? }]、get(): 今の id、set(id): 選んだとき
class MenuControl {
  constructor({ id, title, iconName, options, get, set }) {
    Object.assign(this, { id, title, iconName, options, get, set });
  }

  onAdd() {
    const wrap = document.createElement('div');
    wrap.className = `maplibregl-ctrl map-ctrl-wrap map-ctrl-wrap--${this.id}`;
    const menuId = `${this.id}-menu`;
    const options = this.options
      .map(
        (o) =>
          `<label${o.note ? ` title="${o.note}"` : ''}><input type="radio" name="${this.id}" value="${o.id}">${o.label}</label>`,
      )
      .join('');
    wrap.innerHTML = `
      <div class="maplibregl-ctrl-group">
        <button type="button" class="map-btn" aria-label="${this.title}を切り替える" aria-expanded="false" aria-controls="${menuId}">${icon(this.iconName, 22)}</button>
      </div>
      <fieldset class="map-menu" id="${menuId}" hidden>
        <legend>${this.title}</legend>
        ${options}
      </fieldset>`;

    const button = wrap.querySelector('button');
    const menu = wrap.querySelector('fieldset');

    const sync = () => {
      for (const input of menu.querySelectorAll('input[type="radio"]')) input.checked = input.value === this.get();
    };
    const open = (yes) => {
      menu.hidden = !yes;
      button.setAttribute('aria-expanded', String(yes));
      if (yes) sync();
    };

    button.addEventListener('click', () => open(menu.hidden));
    menu.addEventListener('change', (e) => {
      this.set(e.target.value);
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

// 背景地図の切り替え
export class BasemapControl extends MenuControl {
  constructor({ config, store }) {
    super({
      id: 'basemap',
      title: '背景地図',
      iconName: 'layers',
      options: config.basemaps.map((b) => ({ id: b.id, label: b.label })),
      get: () => store.get().basemap,
      set: (id) => store.set({ basemap: id }),
    });
  }
}

// 表示モード（自動・ライト・ダーク）の切り替えと、「ダークのとき地図も暗くする」のチェック
export class ThemeControl extends MenuControl {
  constructor({ config, store }) {
    super({
      id: 'theme',
      title: '表示モード',
      iconName: 'contrast',
      options: config.theme.options,
      get: () => store.get().theme,
      set: (id) => store.set({ theme: id }),
    });
    this.store = store;
  }

  onAdd() {
    const wrap = super.onAdd();
    const menu = wrap.querySelector('fieldset');
    const label = document.createElement('label');
    label.className = 'map-menu__check';
    label.innerHTML = '<input type="checkbox" name="darkMap"><span>ダークのとき<br>地図も暗くする</span>';
    menu.append(label);
    const box = label.querySelector('input');
    const sync = () => {
      box.checked = this.store.get().darkMap;
    };
    // チェックはメニューを閉じずに切り替える（共通部品の change より先に受け取って止める）
    box.addEventListener('change', (e) => {
      e.stopPropagation();
      this.store.set({ darkMap: box.checked });
    });
    wrap.querySelector('button').addEventListener('click', sync);
    sync();
    return wrap;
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

// 真上から／立体（0.18.2〜）：押すたびに、地図を傾けて立体で見る・真上からに戻す を切り替える。
//   状態は store の mapTilt（端末に覚える）。建物と影の立体は、山と建物の影パネルで建物を読み込んだときに出る
export class TiltControl {
  constructor({ store, toast }) {
    this.store = store;
    this.toast = toast;
  }

  onAdd() {
    const group = document.createElement('div');
    group.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    group.innerHTML = '<button type="button" class="map-btn map-btn--tilt"></button>';
    const button = group.querySelector('button');
    const render = (tilt) => {
      // ボタンの絵は「押すとこうなる」方：真上からのときは立体の絵、立体のときは真上からの絵
      button.innerHTML = icon(tilt ? 'topView' : 'tilt', 22);
      button.setAttribute('aria-pressed', String(tilt));
      button.setAttribute('aria-label', tilt ? '地図を真上からに戻す' : '地図を傾けて立体で見る');
      button.title = tilt ? '真上から' : '立体で見る';
    };
    render(this.store.get().mapTilt);
    button.addEventListener('click', () => {
      const next = !this.store.get().mapTilt;
      this.store.set({ mapTilt: next });
      if (next) this.toast?.('地図を傾けました。2本の指で上下になぞると傾きを変えられます。もう一度押すと真上からに戻ります', 4000);
    });
    this.unsubscribe = this.store.subscribe((state, prev) => {
      if (state.mapTilt !== prev.mapTilt) render(state.mapTilt);
    });
    this.group = group;
    return group;
  }

  onRemove() {
    this.unsubscribe?.();
    this.group?.remove();
  }
}
