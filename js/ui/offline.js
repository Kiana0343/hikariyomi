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
function ask(msg) {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null);
  return navigator.serviceWorker.ready.then(
    (reg) =>
      new Promise((resolve) => {
        if (!reg.active) return resolve(null);
        const ch = new MessageChannel();
        const timer = setTimeout(() => resolve(null), 5000);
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
//   mountAppInfo({ el, config, toast, storage })
//     - 保存している数（地図・標高・予報・アプリのファイル）と、地図・予報の保存を消すボタン
//     - iPhone の Safari などで開いているとき（ホーム画面のアプリでないとき）は、ホーム画面に追加する手順。
//       iPhone の Safari で初めて開いたときは、1回だけ短いお知らせも出す（端末に「出した」と覚える）

export function isStandalone() {
  return window.navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

export function mountAppInfo({ el, config, toast, storage }) {
  const sec = document.createElement('section');
  sec.className = 'app-info';
  sec.innerHTML = `
    <h2>オフラインと端末への保存</h2>
    <p>一度開いたアプリのファイル、見た地図・標高、取得した天気などの予報は、この端末に保存されます。電波が無いところでは、その分で表示します（予報は取得した時刻を書きます）。お気に入りと設定も、この端末に保存しています。</p>
    <p class="app-info__usage">保存している数を調べています…</p>
    <div class="app-info__btns">
      <button type="button" class="btn" data-clear="tile">地図・標高の保存を消す</button>
      <button type="button" class="btn" data-clear="data">予報の保存を消す</button>
    </div>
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
    usageEl.textContent = `地図 ${n(u.tile)}枚・標高 ${n(u.dem)}枚・予報 ${n(u.data)}件・アプリのファイル ${n(u.app + u.lib)}個`;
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
  sec.querySelector('.app-info__btns').addEventListener('click', (e) => {
    const b = e.target.closest('[data-clear]');
    if (!b) return;
    clearStorage(b.dataset.clear).then((u) => {
      showUsage(u);
      toast(b.dataset.clear === 'tile' ? '保存していた地図・標高を消しました' : '保存していた予報を消しました');
    });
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
