// 「くわしく」：パネルのいちばん下に畳んでおく説明（0.18.3〜）。
// 開いたときに見えるのは数値・図・色の見本と操作の一言だけにして、計算のしかた・注意・地図の線の見かた・出典はここに入れます。
//
//   moreHtml(body, { title })  … <details> の HTML。body は自分で作った HTML（bullets() の箇条書きや、あとで中身を入れる <p class="note …"> など）
//   bullets([...])             … 短い箇条書き（<ul class="more__list">）。文は1項目1〜2文までにする
//   shortNotice(text)          … 見える場所に残す1行の注意（気象庁の予報ではない、など）
//
// 中に入れる文字は自分のコードで作ったものだけ（利用者が入れた文字は escapeHtml してから）。

export const MORE_TITLE = 'くわしく（計算のしかた・注意・出典）';

export function moreHtml(body, { title = MORE_TITLE, cls = '' } = {}) {
  return `<details class="more${cls ? ` ${cls}` : ''}"><summary class="more__summary">${title}</summary><div class="more__body">${body}</div></details>`;
}

export function bullets(items) {
  const list = items.filter(Boolean);
  return list.length ? `<ul class="more__list">${list.map((t) => `<li>${t}</li>`).join('')}</ul>` : '';
}

export function shortNotice(text) {
  return `<p class="note short-notice">${text}</p>`;
}
