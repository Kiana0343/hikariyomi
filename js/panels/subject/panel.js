// 被写体の向きと光パネル：建物の正面・線路・海岸線などの向きを決めると、
// 順光・斜光・サイド光・半逆光・逆光になる時間帯を出します（撮り鉄にも使える汎用の機能）。
//
//   - 向きの決め方：コンパスの図を指でなぞる／角度を入れる・±ボタン／「地図で決める」で正面の先をタップ
//   - 種類：面（建物の正面など。向きは1つ）と、線（線路・海岸線など。線の両側から撮る場合を両方出す）
//   - 表示中の時刻の光、1日の光の向きの帯と時間帯の一覧（押すとその時刻へ）、朝・夕のゴールデンアワーの光
//   - 1年の早見表（毎月15日 × 時刻。押すとその日時へ）
//   - 地図に正面の向き（線なら線の向き）を描く
//
// 計算は ctx.calc.aspect（js/calc/aspect.js）、図は js/ui/aspect-figure.js・hint-strip.js。
// 向きは store の subject（形は js/core/subject.js）。端末に保存され、共有 URL にも入ります（main.js・url-state.js）。
// 設定は js/config.js の aspect。

import { icon } from '../../ui/icons.js';
import { aspectDialSvg, aspectYearSvg } from '../../ui/aspect-figure.js';
import { hintStripSvg, timeAtClick } from '../../ui/hint-strip.js';
import { azimuthName, escapeHtml } from '../../ui/format.js';
import { formatDate, formatTime, zonedParts } from '../../core/time.js';
import { normalizeSubject, norm360 } from '../../core/subject.js';
import { findFavorite } from '../../core/storage.js';

const FROM_WORD = { right: '右から', left: '左から' };
const MIN = 60000;

export default {
  id: 'subject',
  title: '被写体の向きと光',
  icon: 'facing',
  order: 18.9,
  css: true,
  requiresLocation: true,
  requiresCalc: true,

  mount(el, ctx) {
    const { config, store } = ctx;
    const a = config.aspect;
    el.innerHTML = `
      <div class="sj-mode" role="group" aria-label="被写体の種類">
        <button type="button" data-mode="face" aria-pressed="true"><b>面</b><small>建物の正面など</small></button>
        <button type="button" data-mode="line" aria-pressed="false"><b>線</b><small>線路・海岸線など</small></button>
      </div>
      <div class="sj-dialrow">
        <div class="sj-dial" title="図をなぞって向きを決める"></div>
        <div class="sj-ctrl">
          <p class="sj-dirlabel"></p>
          <p class="sj-dir"><b></b><small></small></p>
          <div class="sj-steps">
            ${a.stepButtons.filter((d) => d < 0).map((d) => `<button type="button" data-step="${d}" aria-label="${-d}° 左へ回す">${d}</button>`).join('')}
            <input type="number" inputmode="numeric" min="0" max="359" step="1" aria-label="向き（度）">
            ${a.stepButtons.filter((d) => d > 0).map((d) => `<button type="button" data-step="${d}" aria-label="${d}° 右へ回す">+${d}</button>`).join('')}
          </div>
          <button type="button" class="btn sj-pick">${icon('pickOnMap', 18)}地図で決める</button>
          <button type="button" class="sj-clear">向きを消す</button>
        </div>
      </div>
      <p class="note sj-hint"></p>

      <div class="sj-result">
        <div class="sj-sides" role="group" aria-label="どちら側から撮るか"></div>
        <div class="sj-now">
          <i class="sj-now__sw"></i>
          <div class="sj-now__body">
            <p class="sj-now__when"></p>
            <p class="sj-now__kind"></p>
            <p class="sj-now__text"></p>
          </div>
        </div>

        <h3 class="sub">1日の光の向き</h3>
        <figure class="fig">
          <div class="sj-strip" data-jump></div>
          <figcaption class="fig__legend">
            ${a.kinds.map((k) => `<span><i class="sw as-${k.key}"></i>${escapeHtml(k.label)}</span>`).join('')}
            <span><i class="sw as-top"></i>${escapeHtml(a.top.label)}</span>
          </figcaption>
        </figure>
        <div class="sj-runs"></div>
        <ul class="sj-golden"></ul>

        <h3 class="sub sj-year-title"></h3>
        <figure class="fig">
          <div class="sj-year"></div>
          <figcaption class="note">押すとその日時へ移ります。赤い線は表示中の月・時刻です。</figcaption>
        </figure>
      </div>
      <div class="sj-foot">
        <p class="note">${a.kinds.map((k) => `<b>${escapeHtml(k.label)}</b>：${escapeHtml(k.note)}`).join('。')}。<b>${escapeHtml(a.top.label)}</b>（太陽の高さ ${a.top.minAlt}° 以上）：${escapeHtml(a.top.note)}。</p>
        <p class="note">正面の向きと太陽の方位の差で分けています（順光 ${a.kinds[0].max}° まで、斜光 ${a.kinds[1].max}°、サイド光 ${a.kinds[2].max}°、半逆光 ${a.kinds[3].max}° まで、その先が逆光）。「右から・左から」はカメラから見た向きです。</p>
        <p class="note">太陽の位置は天文計算です。山や建物で日が隠れる分は入っていません（後の版で地形を入れます）。雲も入っていないので、天気は天気パネルで確かめてください。</p>
      </div>`;

    this.$ = (sel) => el.querySelector(sel);
    this.mode = 'face'; // 向きを決める前に選んでいる種類
    this.side = 0; // 線のとき、図と「表示中の時刻」で見る側（0 か 1）
    this.cache = { dayKey: null, day: null, yearKey: null, ys: null };

    const setSubject = (s) => store.set({ subject: normalizeSubject(s) });
    const cur = () => store.get().subject;

    // 種類（面・線）の切り替え。向きが決まっていれば、なるべく同じ撮り方のまま変える
    this.$('.sj-mode').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mode]');
      if (!btn) return;
      const mode = btn.dataset.mode;
      const s = cur();
      this.mode = mode;
      if (!s || s.mode === mode) return this.render(store.get(), ctx);
      if (mode === 'line') {
        // 面 → 線：正面の向きに直角な線。正面の側を選んでおく
        const faces = ctx.calc.aspect.facesOf({ mode: 'line', az: s.az + 90 });
        this.side = Math.max(0, faces.findIndex((f) => Math.round(f.az) === s.az));
        setSubject({ mode: 'line', az: s.az + 90 });
      } else {
        // 線 → 面：選んでいる側を正面に
        const faces = ctx.calc.aspect.facesOf(s);
        setSubject({ mode: 'face', az: faces[this.side]?.az ?? s.az + 90 });
      }
    });

    // コンパスの図をなぞる
    const dial = this.$('.sj-dial');
    let dragging = false;
    let frame = 0;
    let pending = null;
    const azAt = (e) => {
      const r = dial.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      if (Math.hypot(dx, dy) < r.width * 0.06) return null; // 真ん中は向きが決まらない
      return norm360((Math.atan2(dx, -dy) * 180) / Math.PI);
    };
    const apply = (az) => {
      pending = az;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (pending == null) return;
        const s = cur();
        setSubject({ mode: s?.mode ?? this.mode, az: pending });
      });
    };
    dial.addEventListener('pointerdown', (e) => {
      const az = azAt(e);
      if (az == null) return;
      dragging = true;
      dial.setPointerCapture(e.pointerId);
      apply(az);
    });
    dial.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const az = azAt(e);
      if (az != null) apply(az);
    });
    const end = () => {
      dragging = false;
    };
    dial.addEventListener('pointerup', end);
    dial.addEventListener('pointercancel', end);

    // ±ボタンと数字
    this.$('.sj-steps').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-step]');
      if (!btn) return;
      const s = cur() ?? { mode: this.mode, az: this.mode === 'line' ? 0 : 180 };
      setSubject({ ...s, az: s.az + Number(btn.dataset.step) });
    });
    this.$('.sj-steps input').addEventListener('change', (e) => {
      const v = Number(e.target.value);
      if (!Number.isFinite(v) || e.target.value === '') return this.render(store.get(), ctx);
      setSubject({ mode: cur()?.mode ?? this.mode, az: v });
    });

    // 地図で決める：正面の先（面）・線の上の1点（線）をタップ
    this.$('.sj-pick').addEventListener('click', () => {
      const mode = cur()?.mode ?? this.mode;
      store.set({
        mapPick: {
          prompt: mode === 'line' ? '線路・海岸線などの上で、ピンから離れた1点をタップしてください' : '撮りたい面の前（カメラを置く側）をタップしてください',
          onPick: ({ lat, lon }) => {
            const loc = store.get().location;
            if (!loc) return;
            const { distanceM, azimuth } = ctx.calc.geo.inverse(loc.lat, loc.lon, lat, lon);
            if (distanceM < 3) {
              ctx.toast('ピンに近すぎて向きが決まりません。少し離れた場所をタップしてください', 4000);
              return;
            }
            setSubject({ mode, az: azimuth });
            const s = cur();
            ctx.toast(mode === 'line' ? `線の向きを ${dirWord(s.az, true)} にしました` : `正面の向きを ${dirWord(s.az)} にしました`);
          },
        },
      });
    });

    this.$('.sj-clear').addEventListener('click', () => store.set({ subject: null }));

    // 線のとき、どちら側から撮るか
    this.$('.sj-sides').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-side]');
      if (!btn) return;
      this.side = Number(btn.dataset.side);
      this.render(store.get(), ctx);
    });

    // 押すとその時刻へ
    this.$('.sj-strip').addEventListener('click', (e) => {
      const svg = e.currentTarget.querySelector('svg');
      const t = svg && timeAtClick(svg, e.clientX, config.aspect.stepMin);
      if (t) store.set({ datetime: t, followNow: false });
    });
    const jumpTo = (ms) => store.set({ datetime: new Date(Math.ceil(ms / MIN) * MIN), followNow: false });
    this.$('.sj-runs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-time]');
      if (btn) jumpTo(Number(btn.dataset.time));
    });
    this.$('.sj-golden').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-time]');
      if (btn) jumpTo(Number(btn.dataset.time));
    });
    this.$('.sj-year').addEventListener('click', (e) => {
      const cell = e.target.closest('[data-t]');
      if (cell) jumpTo(Number(cell.dataset.t) + (config.aspect.yearStepMin / 2) * MIN);
    });
  },

  update(state, ctx) {
    this.render(state, ctx);
  },

  unmount(ctx) {
    ctx.overlays.clear(this.id);
  },

  render(state, ctx) {
    const { config, calc } = ctx;
    const a = config.aspect;
    const tz = config.timeZone;
    const $ = this.$;
    if (!state.location) return;
    const { lat, lon } = state.location;
    const subject = state.subject;
    const mode = subject?.mode ?? this.mode;
    this.mode = mode;
    const faces = calc.aspect.facesOf(subject);
    if (this.side >= faces.length) this.side = 0;
    const face = faces[this.side] ?? null;

    // 1日の太陽の位置（地点・日付が変わったときだけ計算し直す）
    const dayKey = `${lat},${lon},${formatDate(state.datetime, tz)}`;
    if (this.cache.dayKey !== dayKey) {
      this.cache.day = calc.aspect.daySamples(lat, lon, state.datetime, config);
      this.cache.dayKey = dayKey;
    }
    const day = this.cache.day;
    const sunNow = calc.sun.sunPosition(lat, lon, state.datetime, config);

    // 種類の切り替え・向きの文字
    $('.sj-mode').querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    $('.sj-dirlabel').textContent = mode === 'line' ? '線の向き' : '正面の向き';
    const input = $('.sj-steps input');
    input.max = mode === 'line' ? '179' : '359';
    if (document.activeElement !== input) input.value = subject ? String(subject.az) : '';
    input.placeholder = '—';
    if (subject) {
      $('.sj-dir b').textContent = dirWord(subject.az, mode === 'line');
      $('.sj-dir small').textContent =
        mode === 'line' ? '両側から撮る場合を出します' : `カメラは${azimuthName(norm360(subject.az + 180))}向きに構える`;
    } else {
      $('.sj-dir b').textContent = 'まだ決めていません';
      $('.sj-dir small').textContent = '';
    }
    $('.sj-clear').hidden = !subject;
    const isFav = Boolean(findFavorite(state.favorites, state.location));
    $('.sj-hint').textContent = subject
      ? `図をなぞる・±ボタン・地図で、いつでも向きを変えられます。${isFav ? 'この地点はお気に入りなので、向きはお気に入りにも覚えておき、次にこの地点を開いたときに戻します。' : '向きはこの端末に保存され、共有の URL にも入ります。お気に入りに入れると、地点ごとに向きを覚えます。'}`
      : mode === 'line'
        ? '線路や海岸線の向きを決めてください。図の上で線の向きに指をなぞるか、「地図で決める」で線の上の1点をタップします。'
        : '撮りたい面（建物の正面など）が向いている方角を決めてください。図の上でその方角に指を置くか、「地図で決める」で面の前（カメラを置く側）をタップします。';

    // コンパスの図（太陽の通り道と表示中の太陽）
    const path = day.samples.map((s) => {
      const p = zonedParts(s.time, tz);
      return { azimuth: s.azimuth, altitude: s.altitude, label: p.minute === 0 && p.hour % 3 === 0 && s.time < day.end ? String(p.hour) : null };
    });
    $('.sj-dial').innerHTML = aspectDialSvg({
      subject,
      face,
      kinds: a.kinds,
      path,
      now: { azimuth: sunNow.azimuth, altitude: sunNow.altitude },
      title: subject ? `${dirWord(subject.az, mode === 'line')}の被写体と、${formatDate(state.datetime, tz, { year: false })}の太陽の通り道` : '太陽の通り道',
    });

    $('.sj-result').hidden = !subject;
    if (!subject) {
      ctx.overlays.clear(this.id);
      return;
    }

    // 1日の光の向き
    const result = calc.aspect.aspectDay(day, faces, config);
    const sideName = (f) => `${azimuthName(f.az)}側`;

    // 線のとき：どちら側から撮るか
    const sides = $('.sj-sides');
    sides.hidden = mode !== 'line';
    if (mode === 'line') {
      sides.innerHTML = faces
        .map((f, i) => `<button type="button" data-side="${i}" aria-pressed="${i === this.side}">${escapeHtml(sideName(f))}から撮る<small>カメラは${azimuthName(norm360(f.az + 180))}向き</small></button>`)
        .join('');
    }

    // 表示中の時刻の光
    const sel = result[this.side];
    const light = calc.aspect.lightOn(face.az, sunNow.azimuth, sunNow.altitude, config);
    const nowEl = $('.sj-now');
    nowEl.dataset.kind = light?.key ?? 'none';
    $('.sj-now__sw').className = `sj-now__sw${light ? ` as-${light.key}` : ''}`;
    $('.sj-now__when').textContent = `${formatTime(state.datetime, tz)} の光${mode === 'line' ? `（${sideName(face)}から撮るとき）` : ''}`;
    if (light) {
      const kind = light.key === 'top' ? a.top : a.kinds.find((k) => k.key === light.key);
      $('.sj-now__kind').textContent = `${light.label}${light.from ? `（${FROM_WORD[light.from]}）` : ''}`;
      const parts = [`太陽は正面の向きから ${Math.round(light.off)}° ずれた${azimuthName(sunNow.azimuth)}、高さ ${Math.round(sunNow.altitude)}°。`];
      parts.push(light.lit ? `撮る面に直射が当たります（強さ ${Math.round(light.share * 100)}%）。` : '撮る面には直射が当たらず、影になります。');
      if (kind?.note) parts.push(`${kind.note}。`);
      $('.sj-now__text').textContent = parts.join('');
    } else {
      $('.sj-now__kind').textContent = '日が当たらない時間';
      const next = sel.runs.find((r) => r.start > state.datetime);
      $('.sj-now__text').textContent = `太陽は地平線の下です（高さ ${Math.round(sunNow.altitude)}°）。${next ? `この日は ${formatTime(next.start, tz)} から${next.label}です。` : 'この日はこの先、直射は当たりません。'}`;
    }

    // 1日の帯（光の色帯の下に、撮る面ごとの光の向き）
    let lightSegs = null;
    let golden = [];
    try {
      const lp = calc.light.lightPhases(lat, lon, state.datetime, config);
      lightSegs = lp.segments;
      golden = lp.segments.filter((s) => s.key === 'golden');
    } catch {
      /* 光の帯は無くてもよい */
    }
    $('.sj-strip').innerHTML = hintStripSvg({
      from: day.start,
      to: day.end,
      rows: result.map((r) => ({ label: mode === 'line' ? sideName(r) : '正面', palette: 'aspect', spans: r.runs.map((x) => ({ start: x.start, end: x.end, level: x.key })) })),
      lightSegments: lightSegs,
      now: state.datetime,
      timeZone: tz,
      title: `${formatDate(state.datetime, tz, { year: false })}の光の向き`,
    });

    // 時間帯の一覧（3分未満の短い区切りは省く）
    $('.sj-runs').innerHTML = result
      .map((r) => {
        const items = r.runs
          .filter((x) => x.end - x.start >= 3 * MIN)
          .map((x) => {
            const on = state.datetime >= x.start && state.datetime < x.end;
            const sub = [x.from ? FROM_WORD[x.from] : null, `高さ ${Math.max(0, Math.round(x.altMin))}〜${Math.round(x.altMax)}°`].filter(Boolean).join('・');
            return `<li><button type="button" data-time="${x.start.getTime()}" data-kind="${x.key}"${on ? ' aria-current="true"' : ''}><i class="sw as-${x.key}"></i><span class="sj-run__kind">${escapeHtml(x.label)}</span><span class="sj-run__time">${formatTime(x.start, tz)}〜${formatTime(x.end, tz)}</span><small>${escapeHtml(sub)}</small></button></li>`;
          })
          .join('');
        const head = mode === 'line' ? `<h4 class="sj-runs__head">${escapeHtml(sideName(r))}から撮る<small>カメラは${azimuthName(norm360(r.az + 180))}向き</small></h4>` : '';
        return `<div class="sj-runs__group">${head}<ul>${items || '<li class="sj-runs__none">この日は直射が当たりません</li>'}</ul></div>`;
      })
      .join('');

    // 朝・夕のゴールデンアワーの光（選んでいる側）
    const gItems = golden.map((g) => {
      const mid = new Date((g.start.getTime() + g.end.getTime()) / 2);
      const word = zonedParts(mid, tz).hour < 12 ? '朝' : '夕';
      const l = calc.aspect.dominantIn(sel, g.start, g.end);
      const text = l ? `${l.label}${l.from ? `（${FROM_WORD[l.from]}）` : ''}` : '日が地平線の下で、直射はありません';
      return `<li><button type="button" data-time="${g.start.getTime()}"><i class="sw band-golden"></i><span>${word}のゴールデンアワー <small>${formatTime(g.start, tz)}〜${formatTime(g.end, tz)}</small></span><b>${escapeHtml(text)}</b></button></li>`;
    });
    $('.sj-golden').innerHTML = gItems.join('');

    // 1年の早見表（選んでいる側）
    const year = zonedParts(state.datetime, tz).year;
    const yKey = `${lat.toFixed(2)},${lon.toFixed(2)},${year}`;
    if (this.cache.yearKey !== yKey) {
      this.cache.ys = calc.aspect.yearSamples(lat, lon, year, config);
      this.cache.yearKey = yKey;
    }
    $('.sj-year-title').textContent = `1年の早見表（${year}年・毎月${a.yearDay}日${mode === 'line' ? `・${sideName(face)}から撮るとき` : ''}）`;
    $('.sj-year').innerHTML = aspectYearSvg({
      year: calc.aspect.aspectYear(this.cache.ys, face.az, config),
      now: state.datetime,
      timeZone: tz,
      title: `${year}年の光の向きの早見表`,
    });

    this.drawMap(state, ctx, subject);
  },

  // 地図：正面の向き（面）、線の向き（線）
  drawMap(state, ctx, subject) {
    const { lat, lon } = state.location;
    const items =
      subject.mode === 'line'
        ? [
            { type: 'ray', role: 'subject-line', azimuth: subject.az, label: '線の向き', tone: 'subject', labelGapPx: 34, labelShiftPx: 12 },
            { type: 'ray', role: 'subject-line', azimuth: norm360(subject.az + 180) },
          ]
        : [{ type: 'ray', role: 'subject-face', azimuth: subject.az, label: `正面 ${azimuthName(subject.az)}`, tone: 'subject', labelGapPx: 34, labelShiftPx: 12 }];
    ctx.overlays.set(this.id, { origin: { lat, lon }, items });
  },
};

// 「南南西 200°」
function dirWord(az, line = false) {
  if (line) return `${azimuthName(az)}〜${azimuthName(norm360(az + 180))}（${az}°）`;
  return `${azimuthName(az)}（${az}°）`;
}
