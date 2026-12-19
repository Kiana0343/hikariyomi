// 時刻バー：見たい日付と時刻を選ぶ部品です（シートのいちばん上に常に出ます）。
//
//   ‹ 12月13日（日） ›   16:42   [今]
//   ├──────────●──────────────┤   ← タイムスライダー（0時〜24時）
//
//   - ‹ › … 前の日・次の日（時刻はそのまま）
//   - 日付を押す … カレンダーで日付を選ぶ（iPhone の標準の選び方）
//   - 時刻を押す … 時刻を数字で選ぶ
//   - スライダー … 指で左右に動かすと、その日の中で時刻が変わる。どこを押してもそこへ飛ぶ
//   - 今 … 今の日時に戻し、時刻が自動で進む状態に戻す
//
// 選んだ日時は store の datetime に書き込み、followNow を false にします（自動で進むのを止める）。
// 太陽・月のパネルや地図の線は、store の変化を受けて描き直されます。
//
// スライダーの溝（.tc-slider__band）には、選んだ地点・日付の「光の色帯」（夜→薄明→ブルー→ゴールデン→昼）を描きます。
// 太陽と光パネルの色帯と同じ計算（ctx.calc.light）と同じ色です。地点が未選択のとき・天文ライブラリの読み込み前は無地です。
// 戻り値の refreshBand() は、天文ライブラリの読み込みが終わったときに js/main.js が呼びます。

import { zonedParts, zonedDate, formatDate, formatTime } from '../core/time.js';
import { changed } from '../core/store.js';
import { bandGradient } from './light-band.js';

const DAY_MIN = 24 * 60;
const pad2 = (n) => String(n).padStart(2, '0');

export function createTimeControl({ el, store, config, calc }) {
  const tz = config.timeZone;
  const step = config.timeControl.stepMin;
  const pageStep = config.timeControl.pageStepMin;

  el.innerHTML = `
    <div class="tc-row">
      <div class="tc-date">
        <button class="tc-step" type="button" data-days="-1" aria-label="前の日">${chevron(-1)}</button>
        <label class="tc-pick tc-pick--date">
          <span class="tc-date__text" aria-hidden="true"></span>
          <input class="tc-input" type="date" aria-label="日付を選ぶ">
        </label>
        <button class="tc-step" type="button" data-days="1" aria-label="次の日">${chevron(1)}</button>
      </div>
      <label class="tc-pick tc-pick--time">
        <span class="tc-time__text" aria-hidden="true"></span>
        <input class="tc-input" type="time" aria-label="時刻を選ぶ">
      </label>
      <button class="tc-now" type="button"></button>
    </div>
    <div class="tc-slider" role="slider" tabindex="0" aria-label="時刻" aria-valuemin="0" aria-valuemax="${DAY_MIN - 1}">
      <div class="tc-slider__track"><div class="tc-slider__band"></div></div>
      <div class="tc-slider__thumb"></div>
    </div>
    <div class="tc-scale" aria-hidden="true">${[0, 3, 6, 9, 12, 15, 18, 21, 24]
      .map((h) => `<span style="left:${((h / 24) * 100).toFixed(3)}%">${h}</span>`)
      .join('')}</div>`;

  const $ = (sel) => el.querySelector(sel);
  const dateText = $('.tc-date__text');
  const timeText = $('.tc-time__text');
  const dateInput = $('.tc-pick--date input');
  const timeInput = $('.tc-pick--time input');
  const nowBtn = $('.tc-now');
  const slider = $('.tc-slider');
  const thumb = $('.tc-slider__thumb');
  const band = $('.tc-slider__band');

  // ===== 日時を書き込む（連続して動かしても、書き込みは1コマに1回） =====
  let pending = null;
  let frame = 0;
  function commit(date) {
    pending = date;
    showMinutes(minutesOf(date)); // つまみはすぐ動かす
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const d = pending;
      pending = null;
      store.set({ datetime: d, followNow: false });
    });
  }

  // 表示中の日付の 0時からの分
  function minutesOf(date) {
    const p = zonedParts(date, tz);
    return p.hour * 60 + p.minute;
  }
  function current() {
    return pending ?? store.get().datetime;
  }
  // 表示中の日付のまま、時刻だけを minutes（0時からの分）にする
  function atMinutes(minutes) {
    const p = zonedParts(current(), tz);
    const m = Math.max(0, Math.min(DAY_MIN - 1, Math.round(minutes)));
    return zonedDate(p.year, p.month, p.day, Math.floor(m / 60), m % 60, tz);
  }
  // 時刻はそのまま、日付を days 日ずらす
  function shiftDays(days) {
    const p = zonedParts(current(), tz);
    const d = new Date(Date.UTC(p.year, p.month - 1, p.day + days));
    return zonedDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), p.hour, p.minute, tz);
  }

  // ===== 日付 =====
  for (const btn of el.querySelectorAll('.tc-step')) {
    btn.addEventListener('click', () => commit(shiftDays(Number(btn.dataset.days))));
  }
  dateInput.addEventListener('change', () => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateInput.value);
    if (!m) return;
    const p = zonedParts(current(), tz);
    commit(zonedDate(Number(m[1]), Number(m[2]), Number(m[3]), p.hour, p.minute, tz));
  });

  // ===== 時刻を数字で =====
  timeInput.addEventListener('change', () => {
    const m = /^(\d{1,2}):(\d{2})/.exec(timeInput.value);
    if (m) commit(atMinutes(Number(m[1]) * 60 + Number(m[2])));
  });

  // パソコンのブラウザ（マウス操作）では、入力欄を押しても選ぶ画面が開かないことがあるので開いてあげる。
  // iPhone は押すだけで開くので何もしない
  const finePointer = window.matchMedia('(pointer: fine)');
  for (const input of [dateInput, timeInput]) {
    input.addEventListener('click', () => {
      if (!finePointer.matches) return;
      try {
        input.showPicker?.();
      } catch {
        /* 開けないブラウザでは、そのまま入力欄として使う */
      }
    });
  }

  // ===== 今 =====
  nowBtn.addEventListener('click', () => {
    pending = null;
    store.set({ datetime: new Date(), followNow: true });
  });

  // ===== スライダー（指・マウス） =====
  let dragging = false;
  const fromPointer = (e) => {
    const r = slider.getBoundingClientRect();
    const k = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    return Math.round((k * (DAY_MIN - 1)) / step) * step;
  };
  slider.addEventListener('pointerdown', (e) => {
    dragging = true;
    slider.setPointerCapture(e.pointerId);
    slider.classList.add('is-dragging');
    commit(atMinutes(fromPointer(e)));
  });
  slider.addEventListener('pointermove', (e) => {
    if (dragging) commit(atMinutes(fromPointer(e)));
  });
  const end = () => {
    dragging = false;
    slider.classList.remove('is-dragging');
  };
  slider.addEventListener('pointerup', end);
  slider.addEventListener('pointercancel', end);

  // ===== スライダー（キーボード） =====
  slider.addEventListener('keydown', (e) => {
    const m = minutesOf(current());
    const next = {
      ArrowLeft: m - step,
      ArrowDown: m - step,
      ArrowRight: m + step,
      ArrowUp: m + step,
      PageDown: m - pageStep,
      PageUp: m + pageStep,
      Home: 0,
      End: DAY_MIN - 1,
    }[e.key];
    if (next == null) return;
    e.preventDefault();
    commit(atMinutes(next));
  });

  // ===== 表示 =====
  function showMinutes(minutes) {
    const k = minutes / (DAY_MIN - 1);
    thumb.style.left = `${(k * 100).toFixed(3)}%`;
    slider.setAttribute('aria-valuenow', String(minutes));
    slider.setAttribute('aria-valuetext', `${Math.floor(minutes / 60)}時${minutes % 60}分`);
    timeText.textContent = `${Math.floor(minutes / 60)}:${pad2(minutes % 60)}`;
    timeInput.value = `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
  }

  function render(state) {
    // 秒は四捨五入して分にそろえる（パネルの時刻の表示と同じ）
    const date = new Date(Math.round(state.datetime.getTime() / 60000) * 60000);
    const p = zonedParts(date, tz);
    const thisYear = zonedParts(new Date(), tz).year;
    // 今年なら「12月13日（日）」、ほかの年なら幅をとらない「2027/1/1（金）」
    dateText.textContent =
      p.year === thisYear ? formatDate(date, tz, { year: false }) : `${p.year}/${p.month}/${p.day}（${'日月火水木金土'[p.weekday]}）`;
    dateInput.value = `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
    if (!pending) showMinutes(p.hour * 60 + p.minute);
    nowBtn.textContent = state.followNow ? '今' : '今に戻る';
    nowBtn.classList.toggle('is-active', state.followNow);
    nowBtn.setAttribute('aria-pressed', String(state.followNow));
    nowBtn.title = state.followNow ? '今の時刻を表示中（自動で進みます）' : '今の日時に戻す';
    el.classList.toggle('is-now', state.followNow);
    el.setAttribute('aria-label', `表示中の日時：${formatDate(date, tz)} ${formatTime(date, tz)}`);
  }

  // ===== スライダーの溝の光の色帯 =====
  // 地点か日付が変わったときだけ計算し直す（スライダーを動かしている間は計算しない）
  let bandKey = null;
  function renderBand(state) {
    if (!state.location || !calc?.isReady()) {
      bandKey = null;
      band.style.backgroundImage = '';
      slider.classList.remove('has-band');
      return;
    }
    const { lat, lon } = state.location;
    const key = `${lat},${lon},${formatDate(state.datetime, tz)}`;
    if (key === bandKey) return;
    bandKey = key;
    try {
      const { start, end, segments } = calc.light.lightPhases(lat, lon, state.datetime, config);
      band.style.backgroundImage = bandGradient(segments, start, end);
      slider.classList.add('has-band');
    } catch (err) {
      console.error('[time-control] 光の色帯を計算できませんでした', err);
      band.style.backgroundImage = '';
      slider.classList.remove('has-band');
    }
  }

  store.subscribe((state, prev) => {
    if (changed(state, prev, 'datetime', 'followNow')) render(state);
    if (changed(state, prev, 'datetime', 'location')) renderBand(state);
  });
  render(store.get());
  renderBand(store.get());

  return {
    // 天文ライブラリの読み込みが終わったときに呼ぶ
    refreshBand() {
      bandKey = null;
      renderBand(store.get());
    },
  };
}

// ‹ › の矢印（自作 SVG）
function chevron(dir) {
  const d = dir < 0 ? 'M14.5 6 8.5 12l6 6' : 'M9.5 6l6 6-6 6';
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
}
