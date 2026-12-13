// 地点パネル：選んだ地点の座標と「Googleマップで開く」「座標をコピー」ボタン。
// パネルの書き方の見本でもあります（決まりごとは js/core/panel-registry.js の説明を参照）。

import { icon } from '../../ui/icons.js';

// 緯度・経度を「35.68120° N」の形にする
function formatLat(v) {
  return `${Math.abs(v).toFixed(5)}° ${v >= 0 ? 'N' : 'S'}`;
}
function formatLon(v) {
  return `${Math.abs(v).toFixed(5)}° ${v >= 0 ? 'E' : 'W'}`;
}

const SOURCE_LABEL = { tap: '地図で選んだ地点', gps: '現在地', url: '共有された地点' };

export default {
  id: 'location',
  title: '地点',
  icon: 'pin',
  order: 10,
  css: true,
  requiresLocation: true,

  mount(el, ctx) {
    el.innerHTML = `
      <p class="loc__source"></p>
      <dl class="loc__coords">
        <div><dt>緯度</dt><dd class="loc__lat"></dd></div>
        <div><dt>経度</dt><dd class="loc__lon"></dd></div>
      </dl>
      <div class="loc__actions">
        <a class="btn btn--primary loc__gmaps" target="_blank" rel="noopener">${icon('external', 18)}Googleマップで開く</a>
        <button class="btn loc__copy" type="button">${icon('copy', 18)}<span>座標をコピー</span></button>
      </div>`;

    this.el = {
      source: el.querySelector('.loc__source'),
      lat: el.querySelector('.loc__lat'),
      lon: el.querySelector('.loc__lon'),
      gmaps: el.querySelector('.loc__gmaps'),
      copy: el.querySelector('.loc__copy'),
    };

    this.el.copy.addEventListener('click', async () => {
      const loc = ctx.store.get().location;
      if (!loc) return;
      const text = `${loc.lat.toFixed(6)}, ${loc.lon.toFixed(6)}`;
      try {
        await navigator.clipboard.writeText(text);
        ctx.toast(`座標をコピーしました：${text}`);
      } catch {
        ctx.toast('コピーできませんでした');
      }
    });
  },

  update(state, ctx) {
    const { lat, lon, source } = state.location;
    this.el.source.textContent = SOURCE_LABEL[source] ?? '選んだ地点';
    this.el.lat.textContent = formatLat(lat);
    this.el.lon.textContent = formatLon(lon);
    this.el.gmaps.href = ctx.config.googleMapsUrl(lat.toFixed(6), lon.toFixed(6));
  },
};
