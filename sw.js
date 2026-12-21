// サービスワーカー：このサイトのファイルを、いつも最新の組み合わせで読み込みつつ、電波が無いときにも開けるようにする仕組みです。
//
// 1. このサイトのファイル（HTML・JavaScript・CSS・画像）… 0.12.3〜
//    読むたびにサーバーへ「変わったか」を確かめてから使います（cache: 'no-cache'）。変わっていなければ短い返事（304）だけです。
//    GitHub Pages はファイルを 10分ほどブラウザに覚えさせるので、そのままだと新旧のファイルが混ざることがありました。
//    0.17.0〜：取れたファイルは端末の保存場所（Cache Storage の APP）にも入れ、電波が無いときはそこから出します。
//    最初に開いたときはこの仕組みがまだ動いていないので、ページが読み込んだファイルの一覧を送ってもらい、まとめて保存します（warm。天気などの返事も）。
//
// 2. 版を固定した外のライブラリ（jsDelivr の MapLibre・Astronomy Engine・Draco）… 0.17.0〜
//    中身が変わらないので、一度取れたら保存した分を使います（LIB）。
//
// 3. 天気・大気質・海況（Open-Meteo）… 0.17.0〜。気象庁の予報と、地点の市区町村（国土地理院の逆ジオコーダー）も同じ扱い（0.20.0〜）
//    いつもは通信して最新を使い、取れた返事を保存します（DATA）。通信できないときは最後に保存した返事を出し、
//    「いつ保存したか」を x-hy-saved-at（ミリ秒）と、Content-Type の hy-saved-at として付けます（js/api/http.js が読んで、画面の取得時刻にする）。
//
// 4. 地図のタイル・標高タイル（国土地理院）… 0.17.0〜
//    いつもは通信して最新を使い、一度見た分を上限つきで保存します（TILE・DEM。古いものから消す）。電波が無いときはそこから出します。
//    OpenStreetMap のタイルは、OSM のタイル利用方針に合わせて保存しません。PLATEAU の建物・地名検索も保存しません。
//
// 5. 「この範囲の地図を保存」（0.18.0〜）… ページから頼まれたタイルを、まとめて別の保存場所（AREA）に入れます。
//    見た地図（TILE）は古いものから消えますが、AREA は利用者が消すまで残します（上限 LIMIT.area）。
//
// 保存する枚数などは下の LIMIT。保存場所の名前を変えると、古い保存場所は activate のときに消えます。

const VERSION = 'v1';
const CACHE = {
  app: `hy-app-${VERSION}`,
  lib: `hy-lib-${VERSION}`,
  data: `hy-data-${VERSION}`,
  tile: `hy-tile-${VERSION}`,
  dem: `hy-dem-${VERSION}`,
  area: `hy-area-${VERSION}`,
};
const LIMIT = { data: 80, tile: 2000, dem: 1500, area: 6000 };
const SAVED_HEADER = 'x-hy-saved-at';

self.addEventListener('install', () => {
  self.skipWaiting(); // 新しいサービスワーカーをすぐに使う
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set(Object.values(CACHE));
      for (const k of await caches.keys()) if (k.startsWith('hy-') && !keep.has(k)) await caches.delete(k);
      await self.clients.claim(); // 開いているページもすぐにこのサービスワーカーの管理に入れる
    })(),
  );
});

// どの種類の通信か
function kindOf(url) {
  if (url.origin === self.location.origin) return 'app';
  if (url.hostname === 'cdn.jsdelivr.net' && /@\d/.test(url.pathname)) return 'lib'; // 版を固定したものだけ
  if (/(^|\.)open-meteo\.com$/.test(url.hostname)) return 'data';
  if (url.hostname === 'www.jma.go.jp' && url.pathname.startsWith('/bosai/')) return 'data'; // 気象庁の予報・区域表（0.20.0〜）
  if (url.hostname === 'mreversegeocoder.gsi.go.jp') return 'data'; // 地点の市区町村（気象庁の予報区を探すのに使う）
  if (url.hostname === 'cyberjapandata.gsi.go.jp') return /\/xyz\/dem/.test(url.pathname) ? 'dem' : 'tile';
  return null; // ほかはブラウザに任せる
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const kind = kindOf(url);
  if (!kind) return;
  if (kind === 'app') event.respondWith(appFile(req, url));
  else if (kind === 'lib') event.respondWith(library(req));
  else event.respondWith(networkThenSaved(req, kind));
});

// 1. このサイトのファイル
async function appFile(req, url) {
  const isPage = req.mode === 'navigate';
  try {
    const res = await fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' });
    if (res.ok) put(CACHE.app, isPage ? pageKey(url) : url.href, res.clone());
    return res;
  } catch (err) {
    const cache = await caches.open(CACHE.app);
    const hit = (await cache.match(isPage ? pageKey(url) : url.href)) ?? (isPage ? await cache.match(pageKey(new URL('./', self.registration.scope))) : null);
    if (hit) return hit;
    // 保存していないときは、ブラウザが覚えている分を古くても使う（0.12.3 と同じ）
    return fetch(url.href, { cache: 'force-cache', credentials: 'same-origin' });
  }
}

// ページ（index.html）は ?lat=… などが付いても同じものとして保存する
function pageKey(url) {
  const u = new URL(url.href);
  u.search = '';
  u.hash = '';
  if (u.pathname.endsWith('/index.html')) u.pathname = u.pathname.slice(0, -'index.html'.length);
  return u.href;
}

// 2. 版を固定したライブラリ
async function library(req) {
  const cache = await caches.open(CACHE.lib);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type !== 'opaque') cache.put(req.url, res.clone());
  return res;
}

// 3・4. 天気とタイル：通信 → 取れたら保存、取れなければ保存した分
async function networkThenSaved(req, kind) {
  try {
    const res = await fetch(req);
    // 標高タイルは「海なので無い（404）」も意味があるので保存する。見えない返事（opaque）は大きいので保存しない
    const keep = res.type !== 'opaque' && (res.ok || (kind === 'dem' && res.status === 404));
    if (keep) stamp(res.clone()).then((saved) => put(CACHE[kind], req.url, saved, LIMIT[kind]), () => {});
    return res;
  } catch (err) {
    const hit = (await (await caches.open(CACHE[kind])).match(req.url)) ?? (kind === 'tile' ? await (await caches.open(CACHE.area)).match(req.url) : null);
    if (hit) return hit;
    throw err;
  }
}

// 保存した時刻を付けた返事を作る
async function stamp(res) {
  const headers = new Headers(res.headers);
  headers.set(SAVED_HEADER, String(Date.now()));
  // ページからは外のサービスの返事として見えるため、独自の見出し（x-hy-saved-at）はブラウザが隠してしまう。
  // 読める見出しの Content-Type にも「;hy-saved-at=時刻」として書き添える（JSON の読み取りには影響しない）
  const type = headers.get('content-type') || 'application/json';
  headers.set('content-type', `${type.replace(/;\s*hy-saved-at=\d+/, '')}; hy-saved-at=${Date.now()}`);
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers });
}

// 保存（上限を超えたら古いものから消す。数えるのは何回かに1回）
const putCount = {};
async function put(name, key, res, limit = 0) {
  try {
    const cache = await caches.open(name);
    await cache.put(key, res);
    if (!limit) return;
    putCount[name] = (putCount[name] ?? 0) + 1;
    if (putCount[name] % 25 !== 1) return;
    const keys = await cache.keys();
    for (let i = 0; i < keys.length - limit; i++) await cache.delete(keys[i]);
  } catch {
    /* 保存場所がいっぱいなどのときは、保存しないだけ */
  }
}

// ページからの頼み
//   { type: 'warm', urls: [...] }  … 最初に開いたときに読み込んだファイルを保存する
//   { type: 'usage' }              … 保存している数を返す（画面の「端末に保存しているもの」）
//   { type: 'clear', what: 'tile'|'area'|'data'|'all' } … 保存した分を消す
//   { type: 'saveTiles', urls: [...] } … 「この範囲の地図を保存」：タイルを AREA に入れる。{ saved, failed, skipped } を返す
self.addEventListener('message', (event) => {
  const msg = event.data ?? {};
  const reply = (body) => event.ports?.[0]?.postMessage(body);
  if (msg.type === 'warm' && Array.isArray(msg.urls)) {
    event.waitUntil(warm(msg.urls).then(() => reply({ ok: true })));
  } else if (msg.type === 'usage') {
    event.waitUntil(usage().then(reply));
  } else if (msg.type === 'saveTiles' && Array.isArray(msg.urls)) {
    event.waitUntil(saveTiles(msg.urls).then(reply));
  } else if (msg.type === 'clear') {
    event.waitUntil(clear(msg.what).then(() => usage().then(reply)));
  }
});

async function warm(urls) {
  for (const href of urls) {
    let url;
    try {
      url = new URL(href, self.registration.scope);
    } catch {
      continue;
    }
    const kind = kindOf(url);
    // 天気など（data）は、最初に開いたとき（この仕組みが動く前に取った分）を保存するため。タイルは数が多いので入れない
    if (kind !== 'app' && kind !== 'lib' && kind !== 'data') continue;
    const name = CACHE[kind];
    const key = kind === 'app' && (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) ? pageKey(url) : url.href;
    const cache = await caches.open(name);
    if (await cache.match(key)) continue;
    try {
      const res = await fetch(url.href, kind === 'app' ? { cache: 'no-cache', credentials: 'same-origin' } : { mode: 'cors' });
      if (res.ok) await cache.put(key, kind === 'data' ? await stamp(res) : res);
    } catch {
      /* 取れなければ次へ */
    }
  }
}

async function saveTiles(urls) {
  const cache = await caches.open(CACHE.area);
  let saved = 0;
  let failed = 0;
  let skipped = 0;
  const list = urls.filter((u) => {
    try {
      return kindOf(new URL(u)) === 'tile';
    } catch {
      return false;
    }
  });
  // 4本ずつ並べて取りにいく（地理院のサーバーに負担をかけすぎないように）
  let i = 0;
  const worker = async () => {
    while (i < list.length) {
      const u = list[i++];
      if (await cache.match(u)) {
        skipped++;
        continue;
      }
      try {
        const res = await fetch(u, { mode: 'cors' });
        if (res.ok) {
          await cache.put(u, res);
          saved++;
        } else failed++;
      } catch {
        failed++;
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  const keys = await cache.keys();
  for (let k = 0; k < keys.length - LIMIT.area; k++) await cache.delete(keys[k]);
  return { saved, failed, skipped };
}

async function usage() {
  const out = {};
  for (const [k, name] of Object.entries(CACHE)) out[k] = (await (await caches.open(name)).keys()).length;
  return out;
}

async function clear(what) {
  const names = what === 'all' ? Object.values(CACHE) : what === 'tile' ? [CACHE.tile, CACHE.dem] : what === 'area' ? [CACHE.area] : what === 'data' ? [CACHE.data] : [];
  for (const n of names) await caches.delete(n);
}
