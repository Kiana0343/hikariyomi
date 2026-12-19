// お気に入りの管理画面（0.17.0〜）。検索欄のお気に入りの見出しの「管理」から開きます。
//
//   const manager = createFavoritesManager({ el, store, config, toast, onPick });
//   manager.open();        // 一覧のはじめから
//   manager.open(id);      // その地点の行へ移り、名前の欄を選ぶ（地点パネルの「名前・メモを直す」。0.18.0〜）
//
//   - 名前・メモを直す（打つたびに少し待って保存）
//   - ↑↓ で並べ替える（指で引っぱるより、iPhone で確実に動かせるため）。並びは検索欄の一覧と同じ
//   - 削除する（押し間違いを防ぐため、2回押す）
//   - 地図で見る（その地点へ移って閉じる）
//   - 書き出す：ファイル（JSON）にする。iPhone では共有の画面が開くので「"ファイル"に保存」など
//   - 読み込む：書き出したファイルを選ぶ。今の一覧の後ろに足す（同じ地点は足さない）
//
// お気に入りは store.favorites（端末への保存は js/main.js）。ファイルの形は js/core/storage.js の favoritesFile。
// 名前やメモは利用者が入れた文字なので、HTML としてではなく文字として画面に入れます。

import { icon } from './icons.js';
import { favoritesFile, readFavoritesFile, mergeFavorites } from '../core/storage.js';

export function createFavoritesManager({ el, store, config, toast, onPick }) {
  const root = document.createElement('div');
  root.className = 'fm';
  root.hidden = true;
  root.innerHTML = `
    <div class="fm__box" role="dialog" aria-modal="true" aria-labelledby="fm-title">
      <header class="fm__head">
        <h2 class="fm__title" id="fm-title">${icon('star', 18)}お気に入りの管理</h2>
        <button type="button" class="fm__close" aria-label="閉じる">${icon('close', 20)}</button>
      </header>
      <div class="fm__tools">
        <button type="button" class="btn fm__export">${icon('exportFile', 18)}書き出す</button>
        <button type="button" class="btn fm__import">${icon('importFile', 18)}読み込む</button>
        <input type="file" class="fm__file" accept=".json,application/json" hidden>
        <span class="fm__count"></span>
      </div>
      <p class="note fm__help">↑↓ で並べ替えると、検索欄の一覧も同じ順になります。書き出したファイルは、機種変更のときや、ほかの端末で「読み込む」と使えます。</p>
      <ol class="fm__list"></ol>
      <p class="fm__empty" hidden>まだありません。地点パネルの「☆ お気に入り」で登録できます。</p>
    </div>`;
  el.append(root);

  const $ = (s) => root.querySelector(s);
  const list = $('.fm__list');
  let lastFocus = null;
  let editing = false; // 自分で名前・メモを書き換えている間は、一覧を作り直さない（打っている欄が消えないように）

  function open(id = null) {
    lastFocus = document.activeElement;
    root.hidden = false;
    document.documentElement.classList.add('has-modal');
    render();
    const li = id ? [...list.children].find((x) => x.dataset.id === id) : null;
    if (!li) {
      $('.fm__close').focus();
      return;
    }
    for (const x of list.querySelectorAll('.is-focus')) x.classList.remove('is-focus');
    li.classList.add('is-focus');
    li.scrollIntoView({ block: 'center' });
    li.querySelector('.fm__name').focus({ preventScroll: true });
  }
  function close() {
    root.hidden = true;
    document.documentElement.classList.remove('has-modal');
    lastFocus?.focus?.();
  }
  $('.fm__close').addEventListener('click', close);
  root.addEventListener('click', (e) => {
    if (e.target === root) close(); // 外側を押したら閉じる
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });

  const favs = () => store.get().favorites;
  const setFavs = (next) => store.set({ favorites: next });

  function render(focusSel = null) {
    const all = favs();
    $('.fm__count').textContent = `${all.length}件（${config.storage.maxFavorites}件まで）`;
    $('.fm__empty').hidden = all.length > 0;
    $('.fm__export').disabled = all.length === 0;
    list.replaceChildren(...all.map((f, i) => row(f, i, all.length)));
    if (focusSel) list.querySelector(focusSel)?.focus();
  }

  function row(f, i, n) {
    const li = document.createElement('li');
    li.className = 'fm__item';
    li.dataset.id = f.id;
    li.innerHTML = `
      <span class="fm__num">${i + 1}</span>
      <div class="fm__fields">
        <label class="fm__field"><span>名前</span><input class="fm__name" type="text" maxlength="60" enterkeyhint="done"></label>
        <label class="fm__field"><span>メモ</span><input class="fm__memo" type="text" maxlength="500" enterkeyhint="done" placeholder="例：駐車場は北側"></label>
        <p class="fm__where"></p>
      </div>
      <div class="fm__acts">
        <button type="button" class="fm__btn fm__up" aria-label="上へ" ${i === 0 ? 'disabled' : ''}>${icon('moveUp', 18)}</button>
        <button type="button" class="fm__btn fm__down" aria-label="下へ" ${i === n - 1 ? 'disabled' : ''}>${icon('moveDown', 18)}</button>
        <button type="button" class="fm__btn fm__go" aria-label="地図で見る">${icon('pin', 18)}</button>
        <button type="button" class="fm__btn fm__del" aria-label="削除">${icon('trash', 18)}</button>
      </div>`;
    const name = li.querySelector('.fm__name');
    const memo = li.querySelector('.fm__memo');
    name.value = f.name;
    memo.value = f.memo ?? '';
    li.querySelector('.fm__where').textContent = `${f.lat.toFixed(5)}, ${f.lon.toFixed(5)}`;
    for (const b of li.querySelectorAll('.fm__btn')) b.setAttribute('aria-label', `「${f.name}」を${b.getAttribute('aria-label')}`);

    // 名前・メモ：打つたびに少し待って保存
    let timer = 0;
    const save = () => {
      clearTimeout(timer);
      const nm = name.value.trim() || f.name;
      const mm = memo.value.trim();
      const cur = favs().find((x) => x.id === f.id);
      if (!cur || (cur.name === nm && (cur.memo ?? '') === mm)) return;
      editing = true;
      setFavs(favs().map((x) => (x.id === f.id ? { ...x, name: nm, memo: mm } : x)));
      editing = false;
    };
    for (const inp of [name, memo]) {
      inp.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(save, 400);
      });
      inp.addEventListener('change', save);
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') inp.blur();
      });
    }
    name.addEventListener('blur', () => {
      if (!name.value.trim()) name.value = favs().find((x) => x.id === f.id)?.name ?? f.name; // 空にはしない
    });

    // 並べ替え
    const move = (d) => {
      const all = [...favs()];
      const k = all.findIndex((x) => x.id === f.id);
      const j = k + d;
      if (k < 0 || j < 0 || j >= all.length) return;
      [all[k], all[j]] = [all[j], all[k]];
      setFavs(all);
      // 続けて押せるように、動かした先の同じボタンに戻る（端まで来たらもう片方）
      const edge = (d < 0 && j === 0) || (d > 0 && j === all.length - 1);
      render(`[data-id="${f.id}"] ${edge ? (d < 0 ? '.fm__down' : '.fm__up') : d < 0 ? '.fm__up' : '.fm__down'}`);
    };
    li.querySelector('.fm__up').addEventListener('click', () => move(-1));
    li.querySelector('.fm__down').addEventListener('click', () => move(1));

    li.querySelector('.fm__go').addEventListener('click', () => {
      close();
      onPick?.(f);
    });

    // 削除：1回目は「削除」に変わるだけ。3秒たつと元に戻る
    const del = li.querySelector('.fm__del');
    let armed = 0;
    del.addEventListener('click', () => {
      if (!armed) {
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
      setFavs(favs().filter((x) => x.id !== f.id));
      toast(`「${f.name}」をお気に入りから消しました`);
      render();
    });
    return li;
  }

  // ほかの場所（地点パネルなど）でお気に入りが変わったら作り直す
  store.subscribe((state, prev) => {
    if (!root.hidden && !editing && state.favorites !== prev.favorites) {
      const active = document.activeElement;
      if (active && root.contains(active) && active.tagName === 'INPUT') return; // 打っている途中は作り直さない
      render();
    }
  });

  // ===== 書き出す =====
  $('.fm__export').addEventListener('click', async () => {
    const all = favs();
    if (!all.length) return;
    const text = favoritesFile(all, config);
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const fileName = `hikariyomi-favorites-${stamp}.json`;
    const file = new File([text], fileName, { type: 'application/json' });
    // iPhone：共有の画面（「"ファイル"に保存」・AirDrop など）。使えなければダウンロード
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'ヒカリヨミのお気に入り' });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return; // 利用者が閉じた
      }
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast(`${all.length}件を書き出しました（${fileName}）`);
  });

  // ===== 読み込む =====
  const fileInput = $('.fm__file');
  $('.fm__import').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) {
      toast('ファイルが大きすぎます（ヒカリヨミで書き出したファイルを選んでください）', 5000);
      return;
    }
    const res = readFavoritesFile(await f.text());
    if (res.error) {
      toast(res.error, 6000);
      return;
    }
    const m = mergeFavorites(favs(), res.favorites, config.storage.maxFavorites);
    if (m.added) setFavs(m.list);
    const notes = [m.same ? `同じ地点の${m.same}件は入れませんでした` : null, m.over ? `上限（${config.storage.maxFavorites}件）のため${m.over}件は入れられませんでした` : null].filter(Boolean);
    toast(`${m.added}件を読み込みました${notes.length ? `（${notes.join('。')}）` : ''}`, 6000);
    render();
  });

  return { open, close };
}
