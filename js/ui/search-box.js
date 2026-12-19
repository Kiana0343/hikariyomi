// 画面上の検索欄：地名・住所・座標で地点を探す。欄を押すと、お気に入りの一覧も出ます。
//
//   createSearchBox({ el, store, config, api, toast })
//
// - 文字を打ち終わって少し待つと（config.geocode.debounceMs）、ctx.api.geocode.search で候補を探す
// - 候補・お気に入りを押すと、その場所を地点にする（store.location。地図はそこへ動く）
// - お気に入りの一覧は store.favorites（並べた順）。ごみ箱を2回押すと消える（1回目は「削除」に変わるだけ）
// - 見出しの「管理」で、お気に入りの管理画面（名前・メモ・並べ替え・書き出し・読み込み。js/ui/favorites-manager.js）を開く（0.17.0〜）
//
// 地名や名前は利用者が入れた文字なので、HTML としてではなく文字（textContent）として画面に入れます。

import { icon } from './icons.js';
import { inverse } from '../calc/geo.js';
import { azimuthName } from './format.js';
import { createFavoritesManager } from './favorites-manager.js';

export function createSearchBox({ el, store, config, api, toast }) {
  el.innerHTML = `
    <form class="search__bar" role="search" action="#">
      <img class="search__logo" src="assets/logo/logo.svg" alt="" width="26" height="26">
      <span class="search__brand">${config.appName}</span>
      <label class="search__field">
        <span class="search__icon">${icon('search', 18)}</span>
        <input class="search__input" type="search" name="q" placeholder="地名・住所・座標で探す"
          aria-label="地名・住所・座標で探す" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search">
      </label>
      <button class="search__close" type="button" aria-label="検索を閉じる" hidden>${icon('close', 18)}</button>
    </form>
    <div class="search__panel" hidden>
      <p class="search__status" role="status" aria-live="polite"></p>
      <ul class="search__list search__results" aria-label="検索結果"></ul>
      <section class="search__favs" aria-labelledby="search-favs-title">
        <div class="search__heading-row">
          <h2 class="search__heading" id="search-favs-title">${icon('star', 16)}お気に入り</h2>
          <button type="button" class="search__manage">${icon('edit', 16)}管理</button>
        </div>
        <ul class="search__list search__fav-list"></ul>
        <p class="search__empty">まだありません。地点パネルの「☆ お気に入り」で登録できます。</p>
      </section>
      <p class="search__credit">地名検索：<a href="https://maps.gsi.go.jp/" target="_blank" rel="noopener">国土地理院</a></p>
    </div>`;

  const $ = (s) => el.querySelector(s);
  const form = $('.search__bar');
  const input = $('.search__input');
  const closeBtn = $('.search__close');
  const panel = $('.search__panel');
  const status = $('.search__status');
  const results = $('.search__results');
  const favSection = $('.search__favs');
  const favList = $('.search__fav-list');
  const favEmpty = $('.search__empty');

  // お気に入りの管理画面（画面全体に重ねる）
  const manager = createFavoritesManager({
    el: el.parentElement ?? document.body,
    store,
    config,
    toast,
    onPick: (f) => pick({ lat: f.lat, lon: f.lon, name: f.name }, 'favorite'),
  });
  $('.search__manage').addEventListener('click', () => {
    close();
    manager.open();
  });

  let timer = 0;
  let seq = 0; // 古い検索の返事が、新しい結果を上書きしないための通し番号

  // ===== 開く・閉じる =====
  function open() {
    if (!panel.hidden) return;
    panel.hidden = false;
    closeBtn.hidden = false;
    el.classList.add('is-open');
    fitHeight();
    renderFavorites();
    renderQuery();
  }
  function close() {
    panel.hidden = true;
    closeBtn.hidden = true;
    el.classList.remove('is-open');
    input.blur();
  }

  // キーボードが出ている間も一覧が隠れないよう、見えている高さに合わせる
  function fitHeight() {
    const vv = window.visualViewport;
    const h = vv ? vv.height : window.innerHeight;
    const top = panel.getBoundingClientRect().top || 60;
    panel.style.maxHeight = `${Math.max(160, h - top - 12)}px`;
  }
  window.visualViewport?.addEventListener('resize', () => {
    if (!panel.hidden) fitHeight();
  });

  input.addEventListener('focus', open);
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(renderQuery, config.geocode.debounceMs);
    if (!input.value.trim()) renderQuery();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(timer);
    renderQuery();
    input.blur(); // キーボードを閉じて結果を見やすく
  });
  closeBtn.addEventListener('click', () => {
    input.value = '';
    close();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });
  document.addEventListener('pointerdown', (e) => {
    if (!panel.hidden && !el.contains(e.target)) close();
  });

  // ===== 検索 =====
  async function renderQuery() {
    const q = input.value.trim();
    const my = ++seq;
    results.replaceChildren();
    favSection.hidden = q.length > 0;
    if (q.length < config.geocode.minChars) {
      status.textContent = '';
      status.hidden = true;
      return;
    }
    status.hidden = false;
    status.textContent = '探しています…';
    try {
      const found = await api.geocode.search(q);
      if (my !== seq) return;
      if (!found.length) {
        status.textContent = `「${q}」は見つかりませんでした。別の書き方（「〇〇山」「〇〇駅」、住所など）で試してください。`;
        return;
      }
      status.textContent = found[0].kind === 'coords' ? '座標として読み取りました' : `${found.length}件`;
      for (const r of found) results.append(item({ name: r.name, sub: distanceText(r), iconName: r.kind === 'coords' ? 'pin' : 'search', onPick: () => pick(r, 'search') }));
    } catch (err) {
      if (my !== seq) return;
      console.error('[search] 地名検索に失敗', err);
      status.textContent = `地名検索ができませんでした：${err?.message || '理由は分かりません。'}`;
    }
  }

  function pick(place, source) {
    const loc = { lat: place.lat, lon: place.lon, source, ...(place.kind === 'coords' ? {} : { name: place.name }) };
    store.set({ location: loc });
    if (source === 'search') input.value = place.name;
    close();
  }

  // 今の地点からの距離と方角（同じ名前の候補を見分ける手がかり）。地点を選ぶ前は緯度・経度
  function distanceText(p) {
    const from = store.get().location;
    if (!from) return `北緯 ${p.lat.toFixed(3)}°・東経 ${p.lon.toFixed(3)}°`;
    const { distanceM, azimuth } = inverse(from.lat, from.lon, p.lat, p.lon);
    if (distanceM < 50) return 'いまの地点のすぐ近く';
    const km = distanceM / 1000;
    const d = km < 10 ? `${km.toFixed(1)}km` : `${Math.round(km).toLocaleString('ja-JP')}km`;
    return `いまの地点から${azimuthName(azimuth)}へ ${d}`;
  }

  // お気に入りに覚えている被写体の向き：「正面 南」「線 北東〜南西・南東側から」
  function subjectText(s) {
    if (!s || !Number.isFinite(s.az)) return '';
    if (s.mode !== 'line') return `正面 ${azimuthName(s.az)}`;
    const side = Number.isFinite(s.side) ? `・${azimuthName(s.side)}側から` : '';
    return `線 ${azimuthName(s.az)}〜${azimuthName((s.az + 180) % 360)}${side}`;
  }

  // ===== お気に入りの一覧 =====
  function renderFavorites() {
    const favs = store.get().favorites; // 並べた順（新しく登録したものは上。管理画面で並べ替えられる）
    favList.replaceChildren();
    favEmpty.hidden = favs.length > 0;
    for (const f of favs) {
      const li = item({
        name: f.name,
        sub: [f.memo, subjectText(f.subject), distanceText(f)].filter(Boolean).join('　'),
        iconName: 'starFilled',
        onPick: () => pick({ lat: f.lat, lon: f.lon, name: f.name }, 'favorite'),
      });
      li.classList.add('is-fav');
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'search__del';
      del.setAttribute('aria-label', `「${f.name}」をお気に入りから消す`);
      del.innerHTML = icon('trash', 18);
      let armed = 0;
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!armed) {
          // 1回目：押し間違いを防ぐため「削除」に変えるだけ。3秒たつと元に戻る
          del.classList.add('is-armed');
          del.textContent = '削除';
          armed = setTimeout(() => {
            armed = 0;
            del.classList.remove('is-armed');
            del.innerHTML = icon('trash', 18);
          }, 3000);
          return;
        }
        clearTimeout(armed);
        store.set({ favorites: store.get().favorites.filter((x) => x.id !== f.id) });
        toast(`「${f.name}」をお気に入りから消しました`);
      });
      li.append(del);
      favList.append(li);
    }
  }

  store.subscribe((state, prev) => {
    if (!panel.hidden && state.favorites !== prev?.favorites) renderFavorites();
  });

  // 一覧の1行（押すとその場所へ）
  function item({ name, sub, iconName, onPick }) {
    const li = document.createElement('li');
    li.className = 'search__item';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'search__pick';
    btn.innerHTML = `<span class="search__item-icon">${icon(iconName, 18)}</span><span class="search__item-text"><span class="search__item-name"></span><span class="search__item-sub"></span></span>`;
    btn.querySelector('.search__item-name').textContent = name;
    btn.querySelector('.search__item-sub').textContent = sub ?? '';
    btn.addEventListener('click', onPick);
    li.append(btn);
    return li;
  }

  return { open, close, manageFavorites: () => manager.open() };
}
