// 「被写体」パネルの向きの部分（0.18.1〜。それまでの「被写体の向きと光」パネル。まとめ方は ./panel.js）：建物の正面・線路・海岸線などの向きを決めると、
// 順光・斜光・サイド光・半逆光・逆光になる時間帯を出します（撮り鉄にも使える汎用の機能）。
//
//   - 向きの決め方：コンパスの図を指でなぞる／角度を入れる・±ボタン／「地図で決める」で正面の先をタップ
//   - 種類：面（建物の正面など。向きは1つ）と、線（線路・海岸線など）
//   - 線のとき：立ち位置（線のどちら側から撮るか）と、列車の進行方向（上り・下り）を選べる（0.12.1〜）。
//     進行方向を選ぶと、編成（斜め前から）・前面・側面の3つで光を出す（計算は calc/aspect.js の facesOf）
//   - 表示中の時刻の光、1日の光の向きの帯と時間帯の一覧（押すとその時刻へ）、朝・夕のゴールデンアワーの光
//   - 1年の早見表（毎月15日 × 時刻。押すとその日時へ）
//   - 地図に正面の向き（線なら線の向き）を描く
//   - 山の影（0.13.1〜）・建物の影（0.16.1〜）：山の稜線パネル・建物と影パネルで計算済みなら、
//     日は出ているのに地点が影になる時間帯を「山の影」「建物の影」として切り出す（ctx.calc.shade、js/calc/shade.js）
//
// 計算は ctx.calc.aspect（js/calc/aspect.js）、図は js/ui/aspect-figure.js・hint-strip.js。
// 向きは store の subject（形は js/core/subject.js）。端末に保存され、共有 URL にも入ります（main.js・url-state.js）。
// 設定は js/config.js の aspect。

import { icon } from '../../ui/icons.js';
import { moreHtml, bullets } from '../../ui/more.js';
import { aspectDialSvg, aspectYearSvg } from '../../ui/aspect-figure.js';
import { hintStripSvg, timeAtClick } from '../../ui/hint-strip.js';
import { azimuthName, escapeHtml } from '../../ui/format.js';
import { formatDate, formatTime, zonedParts } from '../../core/time.js';
import { normalizeSubject, norm360, defaultSide } from '../../core/subject.js';
import { findFavorite } from '../../core/storage.js';

const FROM_WORD = { right: '右から', left: '左から' };
// 山・建物の影：計算済みなら、時間帯の一覧から隠れる部分をこれに置き換える（label は「山の影」「建物の影」「山と建物の影」）
const shadeRun = (h) => ({ key: 'shade', label: h.label, shadeNote: h.note, from: null });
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
        <div class="sj-rail">
          <p class="sj-rail__label">立ち位置（線のどちら側から撮るか）</p>
          <div class="sj-sides" role="group" aria-label="立ち位置"></div>
          <p class="sj-rail__label">列車の進行方向</p>
          <div class="sj-heads" role="group" aria-label="列車の進行方向"></div>
          <p class="sj-upline"><button type="button" class="sj-swap">上り・下りを入れ替える</button><small class="sj-upnote"></small></p>
        </div>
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
            <span class="sj-shade-key" hidden><i class="sw as-shade"></i><span class="sj-shade-key__label">山の影</span></span>
          </figcaption>
        </figure>
        <div class="sj-runs" data-runs></div>
        <details class="sj-more">
          <summary></summary>
          <div class="sj-runs" data-runs></div>
        </details>
        <ul class="sj-golden"></ul>

        <h3 class="sub sj-year-title"></h3>
        <figure class="fig">
          <div class="sj-year"></div>
          <figcaption class="note">押すとその日時へ移ります。赤い線は表示中の月・時刻です。</figcaption>
        </figure>
      </div>
      <div class="sj-foot">
        <p class="note sj-shadenote"></p>
        ${moreHtml(
          `<h4>光の種類</h4>${bullets([
            ...a.kinds.map((k) => `<b>${escapeHtml(k.label)}</b>：${escapeHtml(k.note)}`),
            `<b>${escapeHtml(a.top.label)}</b>（太陽の高さ ${a.top.minAlt}° 以上）：${escapeHtml(a.top.note)}`,
          ])}<h4>分け方</h4>${bullets([
            `正面の向きと太陽の方位の差：順光 ${a.kinds[0].max}° まで、斜光 ${a.kinds[1].max}°、サイド光 ${a.kinds[2].max}°、半逆光 ${a.kinds[3].max}° まで、その先が逆光`,
            '「右から・左から」はカメラから見た向き',
            '太陽の位置は天文計算。雲は入っていないので、天気は天気パネルで確かめる',
          ])}<h4>向きの保存</h4>${bullets([
            '向きはこの端末に保存され、共有の URL にも入る',
            'お気に入りの地点では、地点ごとに向きを覚え、次に開いたときに戻す',
          ])}<div class="sj-railnote"><h4>線路のとき</h4>${bullets([
            `編成は、列車が向かってくる先の線路わき（立ち位置の側）から、先頭の顔と側面を斜めに入れる構図とみなし、進行方向から立ち位置の側へ ${a.rail.trainAngle}° 回した向きで光を見る`,
            '後追い（去っていく列車を後ろから）は、進行方向を逆にすると同じように見られる',
            `上り・下りは、決めていなければ${escapeHtml(a.rail.upToward.name)}に近づく向きを上りとみなす。違うときは「上り・下りを入れ替える」で直す`,
          ])}</div>`,
          { title: 'くわしく（光の種類・分け方）' },
        )}
      </div>`;

    this.$ = (sel) => el.querySelector(sel);
    this.mode = 'face'; // 向きを決める前に選んでいる種類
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
        // 面 → 線：正面の向きに直角な線。正面の側を立ち位置に
        setSubject({ mode: 'line', az: s.az + 90, side: s.az });
      } else {
        // 線 → 面：立ち位置の側を正面に
        setSubject({ mode: 'face', az: s.side ?? defaultSide(s.az) });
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
        setSubject({ ...s, mode: s?.mode ?? this.mode, az: pending });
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
      setSubject({ ...cur(), mode: cur()?.mode ?? this.mode, az: v });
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
            setSubject({ ...cur(), mode, az: azimuth });
            const s = cur();
            ctx.toast(mode === 'line' ? `線の向きを ${dirWord(s.az, true)} にしました` : `正面の向きを ${dirWord(s.az)} にしました`);
          },
        },
      });
    });

    this.$('.sj-clear').addEventListener('click', () => store.set({ subject: null }));

    // 線のとき：立ち位置（どちら側から撮るか）
    this.$('.sj-sides').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-side]');
      const s = cur();
      if (btn && s) setSubject({ ...s, side: Number(btn.dataset.side) });
    });
    // 線のとき：列車の進行方向（data-head が空なら「指定しない」）
    this.$('.sj-heads').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-head]');
      const s = cur();
      if (!btn || !s) return;
      const { head, ...rest } = s;
      setSubject(btn.dataset.head === '' ? rest : { ...rest, head: Number(btn.dataset.head) });
    });
    // 上り・下りを入れ替える
    this.$('.sj-swap').addEventListener('click', () => {
      const s = cur();
      const loc = store.get().location;
      if (!s || s.mode !== 'line' || !loc) return;
      const up = ctx.calc.aspect.upHeading(s, loc.lat, loc.lon, config);
      setSubject({ ...s, up: up + 180 });
    });

    // 押すとその時刻へ
    this.$('.sj-strip').addEventListener('click', (e) => {
      const svg = e.currentTarget.querySelector('svg');
      const t = svg && timeAtClick(svg, e.clientX, config.aspect.stepMin);
      if (t) store.set({ datetime: t, followNow: false });
    });
    const jumpTo = (ms) => store.set({ datetime: new Date(Math.ceil(ms / MIN) * MIN), followNow: false });
    el.querySelectorAll('[data-runs]').forEach((runs) =>
      runs.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-time]');
        if (btn) jumpTo(Number(btn.dataset.time));
      }),
    );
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
    const faces = calc.aspect.facesOf(subject, config);
    const face = faces[0] ?? null; // 主に使う面（図・表示中の時刻・ゴールデンアワー・1年の早見表）
    const isLine = mode === 'line';
    const hasHead = isLine && subject?.head != null;
    const up = isLine && subject ? calc.aspect.upHeading(subject, lat, lon, config) : null;
    const updown = (h) => (h === up ? '上り' : '下り');
    const name = (f) => faceName(f, subject, updown);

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
      $('.sj-dir small').textContent = isLine
        ? `${hasHead ? `${updown(subject.head)}列車を` : ''}${azimuthName(subject.side)}側から撮る`
        : `カメラは${azimuthName(norm360(subject.az + 180))}向きに構える`;
    } else {
      $('.sj-dir b').textContent = 'まだ決めていません';
      $('.sj-dir small').textContent = '';
    }
    $('.sj-clear').hidden = !subject;
    const isFav = Boolean(findFavorite(state.favorites, state.location));
    $('.sj-hint').textContent = subject
      ? `図をなぞる・±・地図で向きを変えられます。${isFav ? 'お気に入りにも覚えます。' : ''}`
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
      ctx.setSummary?.('向きを決めると、順光・逆光の時間帯が出ます');
      return;
    }

    // 1日の光の向き
    // 山・建物の影（山の稜線パネル・建物と影パネルで計算済みのときだけ）：日は出ているのに地点が影になる時間帯を切り出す
    const shade = calc.shade.siteShadeFor(state, config);
    const result = calc.aspect.aspectDay(day, faces, config).map((r) => (shade ? { ...r, runs: calc.horizon.splitRuns(r.runs, shade.hidden, shadeRun) } : r));
    $('.sj-shade-key').hidden = !shade?.hidden.length;
    if (shade?.hidden.length) {
      const kinds = new Set(shade.hidden.map((h) => h.by));
      $('.sj-shade-key__label').textContent = kinds.size === 1 ? shade.hidden[0].label : `${shade.sources}の影`;
    }
    $('.sj-shadenote').textContent = `${
      shade ? `${shade.sources}の影は入れています。` : ''
    }${(() => {
      // 山と建物の影パネル（0.18.1〜）を開くと、山も建物も入る
      const out = calc.shade.buildingStatus(state) === 'none';
      const need = [!shade?.ridge && '山', !shade?.building && !out && '建物'].filter(Boolean);
      return `${need.length ? `${need.join('と')}の影は、山と建物の影パネルを開くと入ります${!shade?.building && !out ? '（建物は PLATEAU の対応地域だけ）' : ''}。` : ''}${!shade?.building && out ? '建物の影は、この地点が PLATEAU の対応地域の外のため入っていません。' : ''}`;
    })()}`;

    // 線のとき：立ち位置と列車の進行方向
    $('.sj-rail').hidden = !isLine;
    $('.sj-railnote').hidden = !isLine;
    if (isLine) {
      // 並び：最初は東寄り（真東・真西に近い線なら南寄り）の側を先に。向きを回している間は、並びが入れ替わらないように前の並びに合わせる
      const pair = [defaultSide(subject.az), norm360(defaultSide(subject.az) + 180)];
      const gap = (x, y) => Math.abs(((((x - y) % 360) + 540) % 360) - 180);
      const first = this.sideFirst == null ? pair[0] : gap(pair[0], this.sideFirst) <= 90 ? pair[0] : pair[1];
      this.sideFirst = first;
      const sides = [first, norm360(first + 180)];
      $('.sj-sides').innerHTML = sides
        .map((sd) => `<button type="button" data-side="${sd}" aria-pressed="${sd === subject.side}">${azimuthName(sd)}側から撮る<small>カメラは${azimuthName(norm360(sd + 180))}向き</small></button>`)
        .join('');
      const heads = [up, norm360(up + 180)];
      $('.sj-heads').innerHTML =
        heads
          .map((h) => `<button type="button" data-head="${h}" aria-pressed="${h === subject.head}"><b>${updown(h)}</b><small>${azimuthName(h)}へ進む</small></button>`)
          .join('') + `<button type="button" data-head="" aria-pressed="${!hasHead}"><b>指定しない</b><small>側面だけ見る</small></button>`;
      $('.sj-upnote').textContent = subject.up != null ? `上りは${azimuthName(up)}へ進む向き（入れ替え済み）` : `上りは${a.rail.upToward.name}に近づく向き（${azimuthName(up)}へ）とみなしています`;
    }

    // 表示中の時刻の光
    const sel = result[0];
    const shadedNow = shade?.hidden.find((h) => state.datetime >= h.start && state.datetime < h.end) ?? null;
    const light = shadedNow ? null : calc.aspect.lightOn(face.az, sunNow.azimuth, sunNow.altitude, config);
    const nowEl = $('.sj-now');
    nowEl.dataset.kind = light?.key ?? 'none';
    $('.sj-now__sw').className = `sj-now__sw${light ? ` as-${light.key}` : ''}`;
    $('.sj-now__when').textContent = `${formatTime(state.datetime, tz)} の光${isLine ? `（${shotWord(subject, updown)}）` : ''}`;
    if (light) {
      const kind = light.key === 'top' ? a.top : a.kinds.find((k) => k.key === light.key);
      $('.sj-now__kind').textContent = `${hasHead ? '編成：' : ''}${light.label}${light.from ? `（${FROM_WORD[light.from]}）` : ''}`;
      const parts = [`太陽は${hasHead ? '撮る向き' : '正面の向き'}から ${Math.round(light.off)}° ずれた${azimuthName(sunNow.azimuth)}、高さ ${Math.round(sunNow.altitude)}°。`];
      if (hasHead) {
        // 前面・側面それぞれの光
        const lf = calc.aspect.lightOn(faces[1].az, sunNow.azimuth, sunNow.altitude, config);
        const ls = calc.aspect.lightOn(faces[2].az, sunNow.azimuth, sunNow.altitude, config);
        parts.push(`前面は${lf.label}、側面は${ls.label}。`);
        parts.push(
          lf.lit && ls.lit
            ? '前面にも側面にも日が当たります。'
            : lf.lit
              ? '前面（顔）には日が当たり、側面は影になります。'
              : ls.lit
                ? '側面には日が当たり、前面（顔）は影になります。'
                : '前面も側面も影になります。',
        );
      } else {
        parts.push(light.lit ? `撮る面に直射が当たります（強さ ${Math.round(light.share * 100)}%）。` : '撮る面には直射が当たらず、影になります。');
      }
      if (kind?.note) parts.push(`${kind.note}。`);
      $('.sj-now__text').textContent = parts.join('');
    } else {
      const next = sel.runs.find((r) => r.start > state.datetime && !r.shade);
      const nextText = next ? `この日は ${formatTime(next.start, tz)} から${next.label}です。` : 'この日はこの先、直射は当たりません。';
      if (shadedNow) {
        nowEl.dataset.kind = 'shade';
        $('.sj-now__sw').className = 'sj-now__sw as-shade';
        $('.sj-now__kind').textContent = shadedNow.label;
        const by = { ridge: 'まわりの山', building: 'まわりの建物', both: 'まわりの山と建物' }[shadedNow.by];
        $('.sj-now__text').textContent = `太陽は出ていますが（${azimuthName(sunNow.azimuth)}、高さ ${Math.round(sunNow.altitude)}°）、${by}に隠れて地点は影です。${nextText}`;
      } else {
        $('.sj-now__kind').textContent = '日が当たらない時間';
        $('.sj-now__text').textContent = `太陽は地平線の下です（高さ ${Math.round(sunNow.altitude)}°）。${nextText}`;
      }
    }

    // 畳んだときの要点：「編成 8:30 サイド光・順光 6:58〜10:56」（主に使う面）
    const frontRuns = sel.runs.filter((x) => x.key === a.kinds[0].key && x.end - x.start >= 3 * MIN);
    const nowWord = `${formatTime(state.datetime, tz)} ${light ? light.label : shadedNow ? shadedNow.label : '日が当たらない'}`;
    const frontWord = frontRuns.length ? `${a.kinds[0].label} ${frontRuns.map((x) => `${formatTime(x.start, tz)}〜${formatTime(x.end, tz)}`).join('、')}` : `この日は${a.kinds[0].label}なし`;
    ctx.setSummary?.(`${hasHead ? '編成 ' : isLine ? `${azimuthName(subject.side)}側 ` : ''}${nowWord}・${frontWord}`, { tone: light && (light.key === a.kinds[0].key || light.key === a.kinds[1].key) ? 'good' : null });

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
      rows: result.map((r) => ({ label: name(r).row, palette: 'aspect', spans: r.runs.map((x) => ({ start: x.start, end: x.end, level: x.key })) })),
      lightSegments: lightSegs,
      now: state.datetime,
      timeZone: tz,
      title: `${formatDate(state.datetime, tz, { year: false })}の光の向き`,
    });

    // 時間帯の一覧（3分未満の短い区切りは省く）。主に使う面だけ開いておき、ほかは畳む
    const runsHtml = (list) =>
      list.map((r) => {
        const items = r.runs
          .filter((x) => x.end - x.start >= 3 * MIN)
          .map((x) => {
            const on = state.datetime >= x.start && state.datetime < x.end;
            // 「右から・左から」は撮る向きのカメラから見た向きなので、前面・側面（列車のときの補助の面）には書かない
            const sub = x.shade ? x.shadeNote ?? 'まわりの山に隠れる' : [x.from && (!hasHead || r.key === 'train') ? FROM_WORD[x.from] : null, `高さ ${Math.max(0, Math.round(x.altMin))}〜${Math.round(x.altMax)}°`].filter(Boolean).join('・');
            return `<li><button type="button" data-time="${x.start.getTime()}" data-kind="${x.key}"${on ? ' aria-current="true"' : ''}><i class="sw as-${x.key}"></i><span class="sj-run__kind">${escapeHtml(x.label)}</span><span class="sj-run__time">${formatTime(x.start, tz)}〜${formatTime(x.end, tz)}</span><small>${escapeHtml(sub)}</small></button></li>`;
          })
          .join('');
        const nm = name(r);
        const head = isLine ? `<h4 class="sj-runs__head">${escapeHtml(nm.head)}<small>${escapeHtml(nm.sub)}</small></h4>` : '';
        return `<div class="sj-runs__group">${head}<ul>${items || '<li class="sj-runs__none">この日は直射が当たりません</li>'}</ul></div>`;
      })
      .join('');
    const [runs0, runsMore] = el$(this, '[data-runs]');
    runs0.innerHTML = runsHtml(result.slice(0, 1));
    const rest = result.slice(1);
    const more = $('.sj-more');
    more.hidden = rest.length === 0;
    if (rest.length) {
      more.querySelector('summary').textContent = hasHead ? `${rest.map((r) => name(r).row).join('・')}の時間帯も見る` : `反対の${name(rest[0]).row}から撮るときの時間帯も見る`;
      runsMore.innerHTML = runsHtml(rest);
    }

    // 朝・夕のゴールデンアワーの光（選んでいる側）
    const gItems = golden.map((g) => {
      const mid = new Date((g.start.getTime() + g.end.getTime()) / 2);
      const word = zonedParts(mid, tz).hour < 12 ? '朝' : '夕';
      const l = calc.aspect.dominantIn(sel, g.start, g.end);
      let text = l ? `${l.label}${l.from ? `（${FROM_WORD[l.from]}）` : ''}` : '日が地平線の下で、直射はありません';
      // 山・建物の影と重なる分
      const hid = (shade?.hidden ?? []).filter((h) => h.end > g.start && h.start < g.end);
      let shadeNote = '';
      if (hid.length) {
        const hidMs = hid.reduce((sum, h) => sum + (Math.min(h.end, g.end) - Math.max(h.start, g.start)), 0);
        const labels = [...new Set(hid.map((h) => h.label))];
        if (hidMs >= g.end - g.start - MIN) text = `${labels.length === 1 ? labels[0] : `${shade.sources}の影`}で、直射はありません`;
        else shadeNote = hid.map((h) => `${formatTime(h.start > g.start ? h.start : g.start, tz)}〜${formatTime(h.end < g.end ? h.end : g.end, tz)}は${h.label}`).join('、');
      }
      return `<li><button type="button" data-time="${g.start.getTime()}"><i class="sw band-golden"></i><span>${word}のゴールデンアワー <small>${formatTime(g.start, tz)}〜${formatTime(g.end, tz)}</small></span><b>${escapeHtml(text)}${shadeNote ? `<small class="sj-golden__shade">${escapeHtml(shadeNote)}</small>` : ''}</b></button></li>`;
    });
    $('.sj-golden').innerHTML = gItems.join('');

    // 1年の早見表（選んでいる側）
    const year = zonedParts(state.datetime, tz).year;
    const yKey = `${lat.toFixed(2)},${lon.toFixed(2)},${year}`;
    if (this.cache.yearKey !== yKey) {
      this.cache.ys = calc.aspect.yearSamples(lat, lon, year, config);
      this.cache.yearKey = yKey;
    }
    $('.sj-year-title').textContent = `1年の早見表（${year}年・毎月${a.yearDay}日${isLine ? `・${shotWord(subject, updown)}` : ''}）`;
    $('.sj-year').innerHTML = aspectYearSvg({
      year: calc.aspect.aspectYear(this.cache.ys, face.az, config),
      now: state.datetime,
      timeZone: tz,
      title: `${year}年の光の向きの早見表`,
    });

    this.drawMap(state, ctx, subject, updown);
  },

  // 地図：正面の向き（面）、線の向きと立ち位置（線）。進行方向を決めていれば、進む向きの線に「上り・下り」の札
  drawMap(state, ctx, subject, updown) {
    const { lat, lon } = state.location;
    let items;
    if (subject.mode === 'line') {
      const fwd = subject.head ?? subject.az;
      items = [
        { type: 'ray', role: 'subject-line', azimuth: fwd, label: subject.head != null ? `${updown(subject.head)}の進む向き` : '線の向き', tone: 'subject', labelGapPx: 34, labelShiftPx: 12 },
        { type: 'ray', role: 'subject-line', azimuth: norm360(fwd + 180) },
        { type: 'ray', role: 'subject-face', azimuth: subject.side, label: `立ち位置 ${azimuthName(subject.side)}側`, tone: 'subject', labelGapPx: 34, labelShiftPx: 12 },
      ];
    } else {
      items = [{ type: 'ray', role: 'subject-face', azimuth: subject.az, label: `正面 ${azimuthName(subject.az)}`, tone: 'subject', labelGapPx: 34, labelShiftPx: 12 }];
    }
    ctx.overlays.set(this.id, { origin: { lat, lon }, items });
  },
};

// パネルの中の要素をまとめて取る
function el$(panel, sel) {
  return [...panel.$('.sj-result').querySelectorAll(sel)];
}

// 撮る面の呼び名：row（1日の帯の行の名前・短く）、head（時間帯の一覧の見出し）、sub（見出しの補足）
function faceName(f, subject, updown) {
  const cam = `カメラは${azimuthName(norm360(f.az + 180))}向き`;
  switch (f.key) {
    case 'train':
      return { row: '編成', head: '編成（斜め前から）', sub: cam };
    case 'front':
      return { row: '前面', head: '前面（先頭の顔）', sub: `${azimuthName(f.az)}を向いた面` };
    case 'side':
      return subject?.head != null
        ? { row: '側面', head: '側面', sub: `${azimuthName(f.az)}を向いた面` }
        : { row: `${azimuthName(f.az)}側`, head: `${azimuthName(f.az)}側から撮る`, sub: cam };
    case 'opposite':
      return { row: `${azimuthName(f.az)}側`, head: `反対の${azimuthName(f.az)}側から撮る`, sub: cam };
    default:
      return { row: '正面', head: '正面', sub: cam };
  }
}

// 線のときの撮り方の説明：「上り列車を南東側から撮るとき」
function shotWord(subject, updown) {
  return `${subject.head != null ? `${updown(subject.head)}列車を` : ''}${azimuthName(subject.side)}側から撮るとき`;
}

// 「南南西 200°」
function dirWord(az, line = false) {
  if (line) return `${azimuthName(az)}〜${azimuthName(norm360(az + 180))}（${az}°）`;
  return `${azimuthName(az)}（${az}°）`;
}
