// 画面上部に短いお知らせを数秒だけ出します。
//   const toast = createToast(document.getElementById('toast'));
//   toast('現在地を取得できませんでした');

export function createToast(el) {
  let timer = null;
  return function show(message, ms = 3200) {
    el.textContent = message;
    el.classList.add('is-shown');
    clearTimeout(timer);
    timer = setTimeout(() => el.classList.remove('is-shown'), ms);
  };
}
