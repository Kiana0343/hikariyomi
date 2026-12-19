// 地点パネル：選んだ地点の名前・座標と、「Googleマップで開く」「座標をコピー」「お気に入り」「共有」ボタン。
// パネルの書き方の見本でもあります（決まりごとは js/core/panel-registry.js の説明を参照）。
//
// お気に入りは store.favorites に入れます（端末への保存は js/main.js がまとめて行う）。
// 登録すると、名前とメモを書き込める欄が出ます。書いた内容はその場で保存されます。

import { icon } from '../../ui/icons.js';
import { findFavorite, newFavorite } from '../../core/storage.js';

// 緯度・経度を「35.68120° N」の形にする
function formatLat(v) {
  return `${Math.abs(v).toFixed(5)}° ${v >= 0 ? 'N' : 'S'}`;
}
function formatLon(v) {
  return `${Math.abs(v).toFixed(5)}° ${v >= 0 ? 'E' : 'W'}`;
}

const SOURCE_LABEL = {
  tap: '地図で選んだ地点',
  gps: '現在地',
  url: '共有された地点',
  search: '検索した地点',
  favorite: 'お気に入りの地点',
  last: '前回見ていた地点',
};

export default {
  id: 'location',
  title: '地点',
  icon: 'pin',
  order: 10,
  css: true,
  requiresLocation: true,

  mount(el, ctx) {
    el.innerHTML = `
      <p class="loc__name" hidden></p>
      <p class="loc__source"></p>
      <dl class="loc__coords">
        <div><dt>緯度</dt><dd class="loc__lat"></dd></div>
        <div><dt>経度</dt><dd class="loc__lon"></dd></div>
      </dl>
      <div class="loc__actions">
        <a class="btn btn--primary loc__gmaps" target="_blank" rel="noopener">${icon('external', 18)}Googleマップで開く</a>
        <button class="btn btn--stack loc__fav-btn" type="button" aria-pressed="false"><span class="loc__fav-icon"></span><span class="loc__fav-label">お気に入り</span></button>
        <button class="btn btn--stack loc__share" type="button">${icon('share', 20)}<span>共有</span></button>
        <button class="btn btn--stack loc__copy" type="button">${icon('copy', 20)}<span>座標をコピー</span></button>
      </div>
      <div class="loc__fav" hidden>
        <label class="loc__field"><span>名前</span><input class="loc__fav-name" type="text" maxlength="60" enterkeyhint="done"></label>
        <label class="loc__field"><span>メモ</span><textarea class="loc__fav-memo" rows="2" maxlength="500" placeholder="例：駐車場は北側。冬は凍結に注意"></textarea></label>
        <p class="note">書いた内容はこの端末に自動で保存されます。お気に入りの一覧は、画面上の検索欄を押すと出ます。</p>
      </div>`;

    const $ = (s) => el.querySelector(s);
    this.el = {
      name: $('.loc__name'),
      source: $('.loc__source'),
      lat: $('.loc__lat'),
      lon: $('.loc__lon'),
      gmaps: $('.loc__gmaps'),
      copy: $('.loc__copy'),
      favBtn: $('.loc__fav-btn'),
      favIcon: $('.loc__fav-icon'),
      favLabel: $('.loc__fav-label'),
      share: $('.loc__share'),
      fav: $('.loc__fav'),
      favName: $('.loc__fav-name'),
      favMemo: $('.loc__fav-memo'),
    };
    this.removed = null; // 直前に外したお気に入り（もう一度押すとメモごと戻す）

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

    // ☆ お気に入り：押すたびに登録・解除
    this.el.favBtn.addEventListener('click', () => {
      const { location: loc, favorites } = ctx.store.get();
      if (!loc) return;
      const fav = findFavorite(favorites, loc);
      if (fav) {
        this.removed = fav;
        this.removedAt = favorites.indexOf(fav);
        ctx.store.set({ favorites: favorites.filter((f) => f.id !== fav.id) });
        ctx.toast(`「${fav.name}」をお気に入りから外しました（もう一度押すと戻せます）`, 4000);
        return;
      }
      if (favorites.length >= ctx.config.storage.maxFavorites) {
        ctx.toast(`お気に入りは${ctx.config.storage.maxFavorites}件までです。検索欄のお気に入りの「管理」から、要らないものを消してください`, 5000);
        return;
      }
      // 消した直後に入れ直したときは、元のお気に入り（名前・メモ）を戻す。向きは今の向き
      const restored = this.removed && findFavorite([this.removed], loc) ? { ...this.removed, subject: ctx.store.get().subject } : null;
      const added =
        restored ??
        newFavorite({ lat: loc.lat, lon: loc.lon, name: loc.name || `地点 ${loc.lat.toFixed(3)}, ${loc.lon.toFixed(3)}`, subject: ctx.store.get().subject });
      // 一覧のいちばん上に入れる（消した直後に入れ直したときは、元の位置へ）
      const list = [...favorites];
      list.splice(restored ? Math.min(this.removedAt ?? 0, list.length) : 0, 0, added);
      this.removed = null;
      ctx.store.set({ favorites: list });
      ctx.toast(`お気に入りに入れました：${added.name}`);
    });

    // 名前・メモの書き込み：打つたびに少し待って保存
    let timer = 0;
    const saveText = () => {
      clearTimeout(timer);
      const { location: loc, favorites } = ctx.store.get();
      const fav = findFavorite(favorites, loc);
      if (!fav) return;
      const name = this.el.favName.value.trim() || fav.name;
      const memo = this.el.favMemo.value.trim();
      if (name === fav.name && memo === fav.memo) return;
      ctx.store.set({ favorites: favorites.map((f) => (f.id === fav.id ? { ...f, name, memo } : f)) });
    };
    for (const input of [this.el.favName, this.el.favMemo]) {
      input.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(saveText, 600);
      });
      input.addEventListener('change', saveText);
    }
    this.el.favName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') e.currentTarget.blur();
    });

    // 共有：iPhone では共有メニュー（LINE・メッセージなど）、使えないブラウザでは URL をコピー
    this.el.share.addEventListener('click', async () => {
      const state = ctx.store.get();
      if (!state.location) return;
      const fav = findFavorite(state.favorites, state.location);
      const name = fav?.name ?? state.location.name;
      const url = ctx.share.url({ name });
      const title = name ?? `${ctx.config.appName}の地点`;
      if (navigator.share) {
        try {
          await navigator.share({ title, url });
          return;
        } catch (err) {
          if (err?.name === 'AbortError') return; // 共有メニューを閉じただけ
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        ctx.toast('共有用の URL をコピーしました');
      } catch {
        ctx.toast('共有できませんでした');
      }
    });
  },

  update(state, ctx) {
    const loc = state.location;
    const { lat, lon, source } = loc;
    const fav = findFavorite(state.favorites, loc);
    const name = fav?.name ?? loc.name ?? '';
    this.el.name.textContent = name;
    this.el.name.hidden = !name;
    this.el.source.textContent = fav && source !== 'favorite' ? `${SOURCE_LABEL[source] ?? '選んだ地点'}（お気に入り）` : (SOURCE_LABEL[source] ?? '選んだ地点');
    this.el.lat.textContent = formatLat(lat);
    this.el.lon.textContent = formatLon(lon);
    this.el.gmaps.href = ctx.config.googleMapsUrl(lat.toFixed(6), lon.toFixed(6));

    this.el.favBtn.setAttribute('aria-pressed', String(Boolean(fav)));
    this.el.favBtn.classList.toggle('is-on', Boolean(fav));
    this.el.favIcon.innerHTML = icon(fav ? 'starFilled' : 'star', 20);
    this.el.favLabel.textContent = fav ? '登録済み' : 'お気に入り';
    this.el.fav.hidden = !fav;
    // 打っている最中の欄は書き換えない
    if (fav && document.activeElement !== this.el.favName) this.el.favName.value = fav.name;
    if (fav && document.activeElement !== this.el.favMemo) this.el.favMemo.value = fav.memo ?? '';

    // 畳んだときの要点：名前（無ければ緯度・経度）
    ctx.setSummary?.(name || `${formatLat(lat)}　${formatLon(lon)}`, { figure: fav ? icon('starFilled', 14) : '' });
  },
};
