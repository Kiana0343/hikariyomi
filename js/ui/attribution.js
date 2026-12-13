// シートのいちばん下に「出典・ライセンス」とバージョンを表示します。
// 一覧の中身は js/config.js の credits を書き換えてください。
// （地図の上の出典は、表示中の背景地図に合わせて MapLibre が自動で出します）

export function renderCredits(el, config) {
  const items = config.credits
    .map(
      (c) =>
        `<li><a href="${c.url}" target="_blank" rel="noopener">${c.name}</a>　${c.by}${
          c.license ? `（<a href="${c.license.url}" target="_blank" rel="noopener">${c.license.label}</a>）` : ''
        }</li>`,
    )
    .join('');
  el.innerHTML = `
    <h2>出典・ライセンス</h2>
    <ul>${items}</ul>
    <p class="credits__verify">太陽・月の計算は、国立天文台 暦計算室の値と照らし合わせて確認しています（<a href="${config.verifyPage}" target="_blank" rel="noopener">検証ページ</a>）。</p>
    <p class="credits__version">${config.appName} ${config.version}</p>`;
}
