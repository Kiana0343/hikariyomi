// オフラインの印と、端末への保存の手伝い（0.17.0〜）。
//
//   createOffline({ el, store, config })
//     - 電波が無いとき（store.online が false）、または天気などを保存した分で出しているとき（store.savedData）に、
//       地図の左上（検索欄の下）に「オフライン」の印を出す
//     - 最初に開いたとき、ページが読み込んだファイル（このサイトのファイルと、版を固定した外のライブラリ）の一覧を
//       サービスワーカー（sw.js）に送って、まとめて端末に保存してもらう（warm）。次から電波が無くても開ける
//     - storageUsage() / clearStorage(what) … 端末に保存している数・消す（地点パネルの「端末に保存しているもの」）
//
// 保存した返事が使われたことは、js/api/http.js が window の 'hikariyomi:saved-data' で知らせる。

import { moreHtml, bullets } from './more.js';
import { icon } from './icons.js';

export function createOffline({ el, store, config }) {
  const badge = document.createElement('div');
  badge.className = 'offline-badge';
  badge.setAttribute('role', 'status');
  badge.hidden = true;
  el.append(badge);

  const render = (state) => {
    const show = !state.online || state.savedData;
    badge.hidden = !show;
    if (!show) return;
    badge.innerHTML = `${icon('offline', 16)}<span>${
      state.online ? '通信できないため、前回の情報を表示しています' : 'オフライン：保存した地図・予報で表示しています'
    }</span>`;
  };
  store.subscribe((state, prev) => {
    if (state.online !== prev.online || state.savedData !== prev.savedData) render(state);
  });
  render(store.get());

  window.addEventListener('online', () => store.set({ online: true, savedData: false }));
  window.addEventListener('offline', () => store.set({ online: false }));
  window.addEventListener('hikariyomi:saved-data', () => {
    if (!store.get().savedData) store.set({ savedData: true });
  });

  // 最初に開いたときの保存（ページが落ち着いてから）
  if ('serviceWorker' in navigator) {
    const warm = () =>
      setTimeout(() => {
        navigator.serviceWorker.ready
          .then((reg) => {
            const urls = [location.href, ...performance.getEntriesByType('resource').map((e) => e.name), ...(config.offline?.extraFiles ?? [])];
            reg.active?.postMessage({ type: 'warm', urls: [...new Set(urls)] });
          })
          .catch(() => {});
      }, (config.offline?.warmDelaySec ?? 4) * 1000);
    if (document.readyState === 'complete') warm();
    else window.addEventListener('load', warm, { once: true });
  }
}

// サービスワーカーに頼んで、返事を待つ
function ask(msg, timeoutMs = 5000) {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null);
  return navigator.serviceWorker.ready.then(
    (reg) =>
      new Promise((resolve) => {
        if (!reg.active) return resolve(null);
        const ch = new MessageChannel();
        const timer = setTimeout(() => resolve(null), timeoutMs);
        ch.port1.onmessage = (e) => {
          clearTimeout(timer);
          resolve(e.data);
        };
        reg.active.postMessage(msg, [ch.port2]);
      }),
  );
}

// 端末に保存している数 { app, lib, data, tile, dem }（使えなければ null）
export const storageUsage = () => ask({ type: 'usage' });
// 保存した分を消す（what: 'tile' 地図と標高 / 'data' 天気など / 'all' 全部）。消した後の数を返す
export const clearStorage = (what) => ask({ type: 'clear', what });

// ===== シートのいちばん下（出典の上）：端末への保存と、ホーム画面への追加の案内 =====
//   mountAppInfo({ el, config, toast, storage, store, getMap })
//     - 保存している数（地図・標高・予報・アプリのファイル）と、地図・予報の保存を消すボタン
//     - 「いま見えている範囲の地図を保存」（0.18.0〜）：撮影に出る前に、行き先の地図をまとめて端末に入れておく。
//       今の拡大率から config.offline.areaExtraZoom 段階先まで（上限 areaMaxTiles 枚）。OSM は利用方針に合わせて保存しない
//     - iPhone の Safari などで開いているとき（ホーム画面のアプリでないとき）は、ホーム画面に追加する手順。
//       iPhone の Safari で初めて開いたときは、1回だけ短いお知らせも出す（端末に「出した」と覚える）

export function isStandalone() {
  return window.navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

// 地図の範囲にかかるタイルの URL（拡大率 zFrom〜zTo）
export function tilesForBounds(template, bounds, zFrom, zTo) {
  const urls = [];
  const lat2y = (lat, z) => {
    const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
    return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
  };
  const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
  for (let z = zFrom; z <= zTo; z++) {
    const n = 2 ** z;
    const x0 = Math.max(0, lon2x(bounds.west, z));
    const x1 = Math.min(n - 1, lon2x(bounds.east, z));
    const y0 = Math.max(0, lat2y(bounds.north, z));
    const y1 = Math.min(n - 1, lat2y(bounds.south, z));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) urls.push(template.replace('{z}', z).replace('{x}', x).replace('{y}', y));
  }
  return urls;
}

// 見えている範囲で保存するタイルの一覧。枚数が上限を超えるなら、細かい拡大率から減らす
export function areaPlan(template, bounds, zoom, basemap, off) {
  const z0 = Math.max(basemap.minzoom ?? 0, Math.floor(zoom));
  const zMax = Math.min(off.areaMaxZoom ?? 17, basemap.maxzoom ?? 18);
  let zTo = Math.min(zMax, z0 + (off.areaExtraZoom ?? 2));
  const zFrom = Math.max(basemap.minzoom ?? 0, z0 - 2); // 少し引いて見るときの分も
  let urls = tilesForBounds(template, bounds, zFrom, zTo);
  while (urls.length > (off.areaMaxTiles ?? 800) && zTo > z0) {
    zTo--;
    urls = tilesForBounds(template, bounds, zFrom, zTo);
  }
  return { urls, zFrom, zTo, tooMany: urls.length > (off.areaMaxTiles ?? 800) };
}

export function mountAppInfo({ el, config, toast, storage, store, getMap }) {
  const sec = document.createElement('section');
  sec.className = 'app-info';
  sec.innerHTML = `
    <h2>オフラインと端末への保存</h2>
    <p>見た地図や予報は端末に保存され、電波が無いところでも表示できます。</p>
    <p class="app-info__usage">保存している数を調べています…</p>
    <h3 class="app-info__sub">行き先の地図を先に保存する</h3>
    <p>行き先が画面に入るように地図を動かしてから押します。</p>
    <div class="app-info__btns">
      <button type="button" class="btn btn--primary" data-area-save>${icon('importFile', 16)}いま見えている範囲の地図を保存</button>
    </div>
    <p class="app-info__area" role="status" hidden></p>
    <div class="app-info__btns">
      <button type="button" class="btn" data-clear="tile">見た地図・標高の保存を消す</button>
      <button type="button" class="btn" data-clear="area">保存した範囲の地図を消す</button>
      <button type="button" class="btn" data-clear="data">予報の保存を消す</button>
    </div>
    ${moreHtml(
      bullets([
        '保存するのは、一度開いたアプリのファイル・見た地図と標高・取得した天気などの予報。予報は取得した時刻を書いて表示する',
        'お気に入りと設定も、この端末に保存している（サーバーには送らない）',
        '「範囲の地図を保存」は、今の拡大率の2段階手前から2段階細かいところまで。表示中の背景地図を保存する（OpenStreetMap は利用方針のため保存できない）',
        '山の影を見る地点は、山と建物の影パネルを一度開くと標高も保存される',
      ]),
      { title: 'くわしく（保存するもの）' },
    )}
    <div class="app-info__install" hidden>
      ${icon('addHome', 20)}
      <div><b>ホーム画面に追加すると、アプリのように使えます</b>（画面が広くなり、電波が無いところでも開けます）
        <ol>
          <li>Safari の下の <b>共有ボタン</b>（四角から上向きの矢印）を押す</li>
          <li><b>「ホーム画面に追加」</b>を選ぶ（見当たらないときは一覧を下へ）</li>
          <li>右上の<b>「追加」</b>を押す</li>
        </ol>
      </div>
    </div>`;
  el.before(sec);

  const usageEl = sec.querySelector('.app-info__usage');
  const showUsage = (u) => {
    if (!u) {
      usageEl.textContent = 'このブラウザでは、端末への保存を使えません（プライベートブラウズなど）。';
      sec.querySelector('.app-info__btns').hidden = true;
      return;
    }
    const n = (v) => (v ?? 0).toLocaleString('ja-JP');
    usageEl.textContent = `見た地図 ${n(u.tile)}枚・保存した範囲の地図 ${n(u.area)}枚・標高 ${n(u.dem)}枚・予報 ${n(u.data)}件・アプリのファイル ${n(u.app + u.lib)}個`;
  };
  // 見えたときに数える（開くたびに数えると重いので、シートの下まで来たときだけ）
  let counted = 0;
  const count = () => {
    if (Date.now() - counted < 5000) return;
    counted = Date.now();
    storageUsage().then(showUsage);
  };
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && count()).observe(sec);
  } else count();
  const CLEARED = { tile: '見た地図・標高の保存を消しました', area: '保存した範囲の地図を消しました', data: '保存していた予報を消しました' };
  sec.addEventListener('click', (e) => {
    const b = e.target.closest('[data-clear]');
    if (!b) return;
    clearStorage(b.dataset.clear).then((u) => {
      showUsage(u);
      toast(CLEARED[b.dataset.clear]);
    });
  });

  // いま見えている範囲の地図を保存
  const areaBtn = sec.querySelector('[data-area-save]');
  const areaEl = sec.querySelector('.app-info__area');
  areaBtn.addEventListener('click', async () => {
    const map = getMap?.();
    const bm = config.basemaps.find((b) => b.id === store.get().basemap);
    areaEl.hidden = false;
    if (!map || !bm) {
      areaEl.textContent = '地図の準備ができてから押してください。';
      return;
    }
    if (bm.offlineSave === false) {
      areaEl.textContent = `${bm.label}は、利用方針のため端末に保存できません。右上のボタンで地理院の地図に切り替えてから押してください。`;
      return;
    }
    if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) {
      areaEl.textContent = 'このブラウザでは、地図を端末に保存できません（一度開き直すと使えることがあります）。';
      return;
    }
    if (!navigator.onLine) {
      areaEl.textContent = '電波のあるところで押してください。';
      return;
    }
    const b = map.getBounds();
    const plan = areaPlan(bm.tiles[0], { west: b.getWest(), east: b.getEast(), north: b.getNorth(), south: b.getSouth() }, map.getZoom(), bm, config.offline ?? {});
    if (plan.tooMany) {
      areaEl.textContent = `範囲が広すぎます（${plan.urls.length.toLocaleString('ja-JP')}枚）。地図を拡大してから押してください。`;
      return;
    }
    areaBtn.disabled = true;
    let done = 0;
    let saved = 0;
    let failed = 0;
    const total = plan.urls.length;
    for (let i = 0; i < total; i += 40) {
      areaEl.textContent = `${bm.label}を保存しています…（${done} / ${total}枚）`;
      const r = await ask({ type: 'saveTiles', urls: plan.urls.slice(i, i + 40) }, 60000);
      done = Math.min(total, i + 40);
      if (r) {
        saved += r.saved + r.skipped;
        failed += r.failed;
      } else failed += Math.min(40, total - i);
    }
    areaBtn.disabled = false;
    areaEl.textContent = `${bm.label}を ${saved.toLocaleString('ja-JP')}枚保存しました（拡大率 ${plan.zFrom}〜${plan.zTo}）。${failed ? `${failed}枚は取れませんでした。` : ''}電波が無いところでも、この範囲は表示できます。`;
    counted = 0;
    count();
  });

  // ホーム画面への追加の案内
  //   iPhone・iPad で、ホーム画面のアプリとして開いていないときだけ（iPad は Mac と同じ名乗りなので、指で触れる画面かで見分ける）
  const ua = navigator.userAgent;
  const ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios && !isStandalone()) {
    sec.querySelector('.app-info__install').hidden = false;
    const iosSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    const settings = storage.load().settings;
    if (iosSafari && !settings.installHintShown) {
      setTimeout(() => {
        toast('ホーム画面に追加すると、アプリのように使えます（手順はシートのいちばん下）', 7000);
        storage.save({ settings: { ...storage.load().settings, installHintShown: true } });
      }, (config.offline?.installHintDelaySec ?? 8) * 1000);
    }
  }
}
