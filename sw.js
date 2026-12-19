// サービスワーカー：このサイトのファイルを、いつも最新の組み合わせで読み込むための小さな仕組みです（0.12.3〜）。
//
// なぜ必要か
//   GitHub Pages はファイルを 10分ほどブラウザに覚えさせます。新しい版を公開した直後に開くと、
//   「新しい main.js が、覚えていた古い config.js を読む」のように新旧のファイルが混ざり、動かないことがありました。
//
// していること
//   このサイト（同じ場所）のファイルを読むたびに、サーバーへ「変わったか」を確かめてから使います（cache: 'no-cache'）。
//   変わっていなければ「変わっていない」という短い返事（304）だけなので、通信はほとんど増えません。
//   電波が無いときは、ブラウザが覚えている分をそのまま使います（オフラインでも前回の画面は開ける）。
//   地図のタイル・天気などの外のサービスへの通信には手を出しません。
//
// 本格的なオフライン対応（フェーズ4）は、このファイルに足していきます。

self.addEventListener('install', () => {
  self.skipWaiting(); // 新しいサービスワーカーをすぐに使う
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim()); // 開いているページもすぐにこのサービスワーカーの管理に入れる
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 外のサービスはブラウザに任せる

  event.respondWith(
    fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' }).catch(() =>
      // 通信できないとき：ブラウザが覚えている分を、古くても使う
      fetch(url.href, { cache: 'force-cache', credentials: 'same-origin' }),
    ),
  );
});
