// パネル（機能のまとまり）を登録して、シートの中に並べる仕組みです。
//
// パネルは次の形のオブジェクトを export default します（js/panels/location/panel.js が見本）。
//   {
//     id: 'sun',              // 一意の名前。フォルダ名と同じにする
//     title: '太陽',           // 見出し
//     icon: 'sun',            // js/ui/icons.js のアイコン名
//     order: 20,              // 並び順（小さいほど上）
//     css: true,              // 同じフォルダの panel.css を読み込むなら true
//     requiresLocation: true, // 地点が決まるまで「地点を選んでください」と出すなら true（省略時 true）
//     requiresCalc: true,     // 天文計算（ctx.calc）を使うなら true。ライブラリの読み込みが終わるまで「準備中」と出す
//     usesCalc: true,         // 天文計算が無くても描けるが、読み込みが終わったら描き直してほしいなら true（天気パネルの光の色帯など）
//     mount(el, ctx) {},      // 最初に1回：el の中に HTML を作る
//     update(state, ctx, prev) {}, // 地点や日時が変わるたびに呼ばれる（畳んでいる間も呼ばれる。地図の線を描き続けるため）
//     unmount(ctx) {},        // 片付け（省略可）。地図に描いたものは ctx.overlays.clear(id) で消す
//     onOpenChange(open, ctx) {}, // 見出しで畳んだ・開いたとき（省略可）。開いたときは、このあと update も呼ばれる
//   }
//
// ctx（パネルに渡す道具箱）: { config, store, icons, toast, calc, overlays, api, share, view, favorites, setSummary }
//   calc     … 計算層（js/calc/index.js）。太陽・月・地図上の距離と方位・天気の値の読み取り
//   overlays … 地図に線や点を描く窓口（js/map/overlays.js）。ctx.overlays.set(パネルの id, { origin, items })
//   api      … データ取得層（js/api/index.js）。天気など、外のサービスへの問い合わせ
//   view     … 地図の見え方：view.setPitch(度) で地図を傾ける（0 で真上から。store の mapTilt を切り替える＝右上のボタンと同じ）、view.pitch() で今の傾き
//   isOpen() … このパネルが今開いているか（重いデータを開いたときだけ取りにいく、などに使う）
//   setSummary(text, { tone, figure }) … 畳んだときに見出しの下に出す「要点の1行」（省略可）
//       text   … 短い文（例：'晴れ 12℃・降水 10%'）。null や '' で消す
//       tone   … 'good'（良い条件。琥珀色）・'warn'（注意。赤）・省略（ふつう）
//       figure … 文の前に置く小さな SVG の文字列（天気のアイコン・月の形など。自分のコードで作ったものだけ）
//     このパネル専用の ctx に付いているので、mount で受け取った ctx を取っておけば、データが届いた後にも呼べます。
//
// 畳む・開く：見出しを押すと切り替わり、store の panelsOpen（{ パネルの id: true / false }）に入ります。
//   一度も切り替えていないパネルは config.panels.defaultOpen に入っていれば開いた状態で始まります。
//   新しいパネルも、ここに登録するだけで畳めるようになります。

import { icon } from '../ui/icons.js';

export function createPanelRegistry({ container, store, ctx }) {
  const entries = [];
  // 天文ライブラリの状態：'loading'（読み込み中）・'ready'（使える）・'error'（読み込めなかった）
  let calcState = 'loading';
  const defaultOpen = new Set(ctx.config.panels?.defaultOpen ?? []);

  const CALC_MESSAGE = {
    loading: '計算の準備をしています…',
    error: '天文計算のライブラリを読み込めませんでした。通信状態を確認して、ページを開き直してください。',
  };

  function loadCss(panel) {
    if (!panel.css) return;
    const href = new URL(`../panels/${panel.id}/panel.css`, import.meta.url).href;
    if (document.querySelector(`link[data-panel-css="${panel.id}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.panelCss = panel.id;
    document.head.appendChild(link);
  }

  // ===== 畳む・開く =====
  function isOpen(id, state = store.get()) {
    const v = state.panelsOpen?.[id];
    return typeof v === 'boolean' ? v : defaultOpen.has(id);
  }

  function applyOpen(entry, open) {
    entry.section.classList.toggle('is-collapsed', !open);
    entry.toggle.setAttribute('aria-expanded', String(open));
    entry.content.hidden = !open;
  }

  // 見出しを押したとき。畳んだ見出しが画面の上に隠れたら、見える位置まで戻す
  function setOpen(ids, open) {
    const next = { ...(store.get().panelsOpen ?? {}) };
    for (const id of ids) next[id] = open;
    store.set({ panelsOpen: next });
  }

  function keepHeadVisible(entry) {
    const scroller = container.closest('.sheet__body');
    if (!scroller) return;
    const top = entry.section.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    if (top < 0) scroller.scrollTop += top - 8;
  }

  // ===== 要点の1行 =====
  function setSummary(entry, text, { tone = null, figure = '' } = {}) {
    const has = Boolean(text);
    entry.summary.hidden = !has;
    entry.summaryText.textContent = has ? String(text) : '';
    entry.summaryFig.innerHTML = has && figure ? figure : has && tone === 'warn' ? icon('alert', 14) : '';
    entry.summaryFig.hidden = !entry.summaryFig.innerHTML;
    if (has && tone) entry.summary.dataset.tone = tone;
    else delete entry.summary.dataset.tone;
  }

  function render(entry, state, prev) {
    const { panel, body, empty } = entry;
    const needsLocation = panel.requiresLocation !== false;
    let message = null;
    if (needsLocation && !state.location) {
      message = '地図をタップするか、上の検索欄・右上の現在地ボタンで地点を選んでください。';
    } else if (panel.requiresCalc && calcState !== 'ready') {
      message = CALC_MESSAGE[calcState];
    }
    empty.textContent = message ?? '';
    empty.hidden = !message;
    body.hidden = Boolean(message);
    if (message) {
      setSummary(entry, null);
      return;
    }
    try {
      panel.update?.(state, entry.ctx, prev);
    } catch (err) {
      console.error(`[panel:${panel.id}] 更新でエラー`, err);
    }
  }

  // ===== 一覧の上の「すべて開く・すべて畳む」 =====
  const bar = document.createElement('div');
  bar.className = 'panels__bar';
  bar.innerHTML = `
    <button type="button" class="panels__all" data-open="true">${icon('unfoldAll', 18)}<span>すべて開く</span></button>
    <button type="button" class="panels__all" data-open="false">${icon('foldAll', 18)}<span>すべて畳む</span></button>`;
  container.appendChild(bar);
  bar.addEventListener('click', (e) => {
    const btn = e.target.closest('.panels__all');
    if (!btn) return;
    setOpen(
      entries.map((en) => en.panel.id),
      btn.dataset.open === 'true',
    );
    const scroller = container.closest('.sheet__body');
    if (scroller && btn.dataset.open === 'false') scroller.scrollTop = 0;
  });
  function refreshBar(state) {
    const open = entries.filter((en) => isOpen(en.panel.id, state)).length;
    bar.querySelector('[data-open="true"]').disabled = open === entries.length;
    bar.querySelector('[data-open="false"]').disabled = open === 0;
  }

  function register(panels) {
    const sorted = [...panels].sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
    for (const panel of sorted) {
      if (entries.some((e) => e.panel.id === panel.id)) {
        console.warn(`[panel] 同じ id のパネルがあります: ${panel.id}`);
        continue;
      }
      loadCss(panel);

      const pid = `panel-${panel.id}`;
      const section = document.createElement('section');
      section.className = `panel panel--${panel.id}`;
      section.id = pid;
      section.setAttribute('aria-labelledby', `${pid}-title`);
      section.innerHTML = `
        <h2 class="panel__title" id="${pid}-title">
          <button type="button" class="panel__toggle" aria-controls="${pid}-content" aria-expanded="true">
            <span class="panel__icon">${icon(panel.icon, 18)}</span>
            <span class="panel__head">
              <span class="panel__name">${panel.title}</span>
              <span class="panel__summary" hidden><span class="panel__summary-fig" hidden></span><span class="panel__summary-text"></span></span>
            </span>
            <span class="panel__chevron">${icon('chevron', 20)}</span>
          </button>
        </h2>
        <div class="panel__content" id="${pid}-content">
          <p class="panel__empty" hidden></p>
          <div class="panel__body"></div>
        </div>`;
      container.appendChild(section);

      const entry = {
        panel,
        section,
        toggle: section.querySelector('.panel__toggle'),
        content: section.querySelector('.panel__content'),
        summary: section.querySelector('.panel__summary'),
        summaryFig: section.querySelector('.panel__summary-fig'),
        summaryText: section.querySelector('.panel__summary-text'),
        empty: section.querySelector('.panel__empty'),
        body: section.querySelector('.panel__body'),
      };
      // このパネル専用の道具箱：共通の ctx を引き継ぎ、要点の1行の窓口だけを足す
      entry.ctx = Object.create(ctx, {
        setSummary: { value: (text, opts) => setSummary(entry, text, opts) },
        isOpen: { value: () => isOpen(panel.id) },
      });
      entry.toggle.addEventListener('click', () => {
        const open = !isOpen(panel.id);
        setOpen([panel.id], open);
        if (!open) keepHeadVisible(entry);
      });
      applyOpen(entry, isOpen(panel.id));
      try {
        panel.mount?.(entry.body, entry.ctx);
      } catch (err) {
        console.error(`[panel:${panel.id}] 準備でエラー`, err);
      }
      entries.push(entry);
      render(entry, store.get(), null);
    }
    refreshBar(store.get());
  }

  store.subscribe((state, prev) => {
    const openChanged = state.panelsOpen !== prev.panelsOpen;
    if (openChanged) {
      for (const entry of entries) {
        const open = isOpen(entry.panel.id, state);
        if (open === isOpen(entry.panel.id, prev)) continue;
        applyOpen(entry, open);
        try {
          entry.panel.onOpenChange?.(open, entry.ctx);
        } catch (err) {
          console.error(`[panel:${entry.panel.id}] 畳む・開くでエラー`, err);
        }
        // 畳んでいる間は幅が測れず、表のスクロール位置なども合わないので、開いたら描き直す
        if (open) render(entry, state, null);
      }
      refreshBar(state);
    }
    // 畳む・開くだけが変わったときは、パネルの中身は描き直さない
    const others = Object.keys(state).some((k) => k !== 'panelsOpen' && state[k] !== prev[k]);
    if (!others) return;
    for (const entry of entries) render(entry, state, prev);
  });

  // 天文ライブラリの読み込みが終わった（または失敗した）ときに呼ぶ。計算を使うパネルを描き直す
  function setCalcState(next) {
    calcState = next;
    for (const entry of entries) {
      if (entry.panel.requiresCalc || entry.panel.usesCalc) render(entry, store.get(), null);
    }
  }

  // id のパネルを開いて、見える位置までスクロールする（ほかの部品から使う）
  function open(id) {
    const entry = entries.find((e) => e.panel.id === id);
    if (!entry) return;
    if (!isOpen(id)) setOpen([id], true);
    entry.section.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  return { register, setCalcState, open, isOpen };
}
