// 「山と建物の影」パネルの山の部分（0.18.1〜。それまでの「山の稜線と日の出入り」パネル）：地点のまわり 360° の山の稜線（地平線のプロファイル）を標高から計算し、
// 山に隠れる「実際の」日の出・日の入り・月の出・月の入りと、日が出ているのに地点が山の影になる時間帯を出します。
//
//   - 実際の日の出・日の入り・日が当たる時間（暦＝平らな地平線との差）、月の出・月の入り
//   - 表示中の時刻：太陽・月が山の上に見えているか、稜線の高さ
//   - パノラマの図：山の稜線と、太陽・月の1日の通り道（横にスクロール。全周の表示にも切り替えられる）
//   - 1日の日差し：日が当たる・山の影・建物の影の帯と、影の時間帯（押すとその時刻へ）。建物は建物の部分（./buildings-part.js）が
//     読み込んでいれば入れる（0.18.1〜。それまでは山と建物で別々の帯だった）。建物も入れた「日が当たり始める・終わる」時刻も出す
//   - 地図：稜線になっている山の位置（このパネルを開いているときだけ）
//
// 標高タイルを 30〜60 枚読むので、このパネルを開いたときだけ取りにいきます（一度読んだ地点は覚えておく）。
// 通信は ctx.api.elevation.terrain（js/api/elevation.js）、計算は ctx.calc.horizon（js/calc/horizon.js）、
// 図は js/ui/horizon-figure.js・hint-strip.js。設定は js/config.js の horizon。

import { icon } from '../../ui/icons.js';
import { moreHtml, bullets } from '../../ui/more.js';
import { horizonPanoramaSvg, verticalRange } from '../../ui/horizon-figure.js';
import { hintStripSvg, timeAtClick } from '../../ui/hint-strip.js';
import { azimuthName, deg, escapeHtml } from '../../ui/format.js';
import { createLoader } from '../../core/loader.js';
import { formatDate, formatDuration, formatTime } from '../../core/time.js';

// 「暦より 23分遅い」
function diffText(min, later = '遅い', earlier = '早い') {
  if (min == null) return '';
  const m = Math.round(min);
  if (m === 0) return '暦とほぼ同じ';
  return `暦より${formatDuration(Math.abs(m))}${m > 0 ? later : earlier}`;
}

// 「＋23分」「−1時間12分」（要点の1行用）
function signed(min) {
  if (min == null) return '';
  const m = Math.round(min);
  if (m === 0) return '±0';
  return `${m > 0 ? '+' : '−'}${formatDuration(Math.abs(m))}`;
}

export default {
  id: 'horizon',
  title: '山の稜線と日の出入り',
  icon: 'ridge',
  order: 19.5,
  css: true,
  requiresLocation: true,
  requiresCalc: true,

  mount(el, ctx) {
    const { config } = ctx;
    el.innerHTML = `
      <p class="rg-status" role="status" hidden></p>
      <div class="rg-main" hidden>
        <div class="keys rg-keys">
          <button type="button" class="key rg-key" data-ev="sun-rise"><span class="key__label">${icon('sunrise', 18)}日の出</span><span class="key__time"></span><span class="key__sub"></span></button>
          <button type="button" class="key rg-key" data-ev="sun-set"><span class="key__label">${icon('sunset', 18)}日の入り</span><span class="key__time"></span><span class="key__sub"></span></button>
          <div class="key rg-key" data-ev="sun-len"><span class="key__label">${icon('sun', 18)}日が当たる</span><span class="key__time"></span><span class="key__sub"></span></div>
        </div>
        <div class="keys rg-keys rg-keys--moon">
          <button type="button" class="key rg-key" data-ev="moon-rise"><span class="key__label">${icon('moonrise', 18)}月の出</span><span class="key__time"></span><span class="key__sub"></span></button>
          <button type="button" class="key rg-key" data-ev="moon-set"><span class="key__label">${icon('moonset', 18)}月の入り</span><span class="key__time"></span><span class="key__sub"></span></button>
          <div class="key rg-key" data-ev="moon-len"><span class="key__label">${icon('moon', 18)}月が見える</span><span class="key__time"></span><span class="key__sub"></span></div>
        </div>
        <p class="note rg-keynote">山の稜線から出る・隠れる時刻（押すとその時刻へ）。小さな字は暦との差。</p>
        <p class="rg-bldg" hidden></p>

        <p class="rg-now"></p>

        <h3 class="sub">山の稜線と太陽・月の通り道</h3>
        <div class="rg-tools">
          <div class="rg-zoom" role="group" aria-label="図の大きさ">
            <button type="button" data-zoom="zoom" aria-pressed="true">拡大</button>
            <button type="button" data-zoom="fit" aria-pressed="false">全周</button>
          </div>
          <div class="rg-jumps" role="group" aria-label="図の見る向き">
            <button type="button" data-jump="sun-rise">日の出</button>
            <button type="button" data-jump="sun-set">日の入り</button>
            <button type="button" data-jump="moon-rise">月の出</button>
            <button type="button" data-jump="moon-set">月の入り</button>
          </div>
        </div>
        <figure class="fig rg-fig">
          <div class="rg-pano" data-zoom="zoom"></div>
          <figcaption class="fig__legend">
            <span><i class="sw rg-sw-land"></i>山（地形）</span>
            <span><i class="rg-line rg-line--sun"></i>太陽</span>
            <span><i class="rg-line rg-line--moon"></i>月</span>
            <span><i class="rg-line rg-line--hidden"></i>山に隠れている</span>
            <span class="rg-scale"></span>
          </figcaption>
        </figure>

        <h3 class="sub">1日の日差し（山と建物の影）</h3>
        <figure class="fig">
          <div class="rg-day" data-jump></div>
          <figcaption class="fig__legend">
            <span><i class="sw bd-sw-sun"></i>日が当たる</span>
            <span><i class="sw bd-sw-ridge"></i>山の影（日は出ている）</span>
            <span class="rg-legend-bldg" hidden><i class="sw bd-sw-shade"></i>建物の影</span>
            <span><i class="sw rg-sw-moon"></i>月が見える</span>
            <span><i class="sw rg-sw-moonhid"></i>月が山に隠れる</span>
          </figcaption>
        </figure>
        <ul class="rg-runs"></ul>
      </div>
      <div class="rg-foot">
        <p class="note map-key"><i class="map-key__line is-ridge"></i>地図の茶色の短い線＝地平線を作っている山（稜線）の位置（このパネルを開いている間だけ）</p>
        ${moreHtml(
          `<h4>この地点の値</h4><p class="note rg-site"></p><h4>稜線の線</h4>${bullets([
            `地点から 0.5° ごとの向きに ${Math.round(config.horizon.bands[config.horizon.bands.length - 1].toM / 1000)}km 先まで地形を調べ、<b>いちばん高く見える</b>地形をつないだ線`,
            '向きが少し変わるだけで、見える山が手前の尾根から奥の山へ跳ぶところでは線を切るので、短い線が並んで見える',
          ])}<h4>時刻の決め方</h4>${bullets([
            '遠くの地形ほど地球の丸みで低く見える分と、光の曲がりで少し持ち上がって見える分を入れている',
            '日の出・日の入りは太陽の<b>上の縁</b>、月の出・月の入りは月の<b>中心</b>が稜線に重なる時刻（国立天文台の暦と同じ決め方）',
            '小さな字は、標高0mの平らな地平線で計算した暦の時刻との差',
          ])}<h4>ほかのパネルへ</h4>${bullets([
            'ここで計算した山の影は、太陽と光（色帯の斜線）・被写体（「山の影」の時間帯）・朝焼け・夕焼け（稜線から日が出る時刻）にも出る',
          ])}<h4>注意</h4>${bullets([escapeHtml(config.horizon.notice)])}`,
          { title: 'くわしく（地点の値・稜線の線・時刻の決め方）' },
        )}
        <p class="note">標高：<a href="https://maps.gsi.go.jp/development/ichiran.html#dem" target="_blank" rel="noopener">国土地理院 標高タイル</a>（基盤地図情報 数値標高モデル）</p>
      </div>`;

    this.$ = (sel) => el.querySelector(sel);
    this.el = el;
    this.ctx = ctx;
    this.zoom = 'zoom';
    this.progress = null;
    this.cache = { profKey: null, profile: null, peaks: null, ridge: null, dayKey: null, sun: null, moon: null, lightKey: null, light: null };
    this.scrollKey = null;
    const rerender = () => this.render(ctx.store.get(), ctx);
    this.terrain = createLoader({
      fetch: (loc) =>
        ctx.api.elevation.terrain(loc, {
          onProgress: (done, total) => {
            this.progress = { done, total };
            this.showProgress();
          },
        }),
      maxAgeMin: 24 * 60,
      onChange: rerender,
    });

    // 時刻へ飛ぶ（出・入りの四角、山の影の時間帯、日差しの帯）
    const jumpTo = (time, az) => {
      if (!time) return;
      if (az != null) this.pendingAz = az;
      ctx.store.set({ datetime: new Date(time), followNow: false });
    };
    el.querySelector('.rg-main').addEventListener('click', (e) => {
      const key = e.target.closest('button.rg-key');
      if (key) {
        const ev = this.eventOf(key.dataset.ev);
        if (ev) jumpTo(ev.time, ev.azimuth);
        return;
      }
      const run = e.target.closest('.rg-runs [data-time], .rg-bldg [data-time]');
      if (run) jumpTo(Number(run.dataset.time), run.dataset.az ? Number(run.dataset.az) : null);
      const z = e.target.closest('[data-zoom]');
      if (z && z.tagName === 'BUTTON') {
        this.zoom = z.dataset.zoom;
        this.scrollKey = null;
        this.render(ctx.store.get(), ctx);
      }
      const j = e.target.closest('[data-jump]');
      if (j && j.tagName === 'BUTTON') {
        const ev = this.eventOf(j.dataset.jump);
        if (ev) this.scrollTo(ev.azimuth, true);
      }
    });
    this.$('.rg-day').addEventListener('click', (e) => {
      const svg = e.currentTarget.querySelector('svg');
      const t = svg && timeAtClick(svg, e.clientX, 10);
      if (t) ctx.store.set({ datetime: t, followNow: false });
    });
  },

  // 'sun-rise' などから、実際の出・入り
  eventOf(name) {
    const [body, kind] = name.split('-');
    const day = this.cache[body];
    return day?.[kind] ?? null;
  },

  onOpenChange(open, ctx) {
    if (!open) ctx.overlays.clear('horizon');
  },

  update(state, ctx) {
    this.render(state, ctx);
  },

  unmount(ctx) {
    ctx?.overlays.clear('horizon');
  },

  showProgress() {
    const st = this.$('.rg-status');
    if (st.hidden || !this.progress) return;
    const { done, total } = this.progress;
    st.textContent = `まわりの標高を読み込んでいます…（${done} / ${total}）`;
  },

  lightFor(state, ctx) {
    const { calc, config } = ctx;
    const { lat, lon } = state.location;
    const k = `${lat},${lon},${formatDate(state.datetime, config.timeZone)}`;
    if (this.cache.lightKey !== k) {
      try {
        this.cache.light = calc.light.lightPhases(lat, lon, state.datetime, config).segments;
      } catch {
        this.cache.light = null;
      }
      this.cache.lightKey = k;
    }
    return this.cache.light;
  },

  // 図の横のスクロールを、方位 az が真ん中に来るように
  scrollTo(az, smooth = false) {
    const pano = this.$('.rg-pano');
    const svg = pano.querySelector('svg');
    if (!svg || this.zoom !== 'zoom') return;
    const x = Number(svg.dataset.pad) + az * Number(svg.dataset.ppd);
    pano.scrollTo({ left: Math.max(0, x - pano.clientWidth / 2), behavior: smooth ? 'smooth' : 'auto' });
  },

  render(state, ctx) {
    if (!state.location) return;
    const { config, calc } = ctx;
    const tz = config.timeZone;
    const $ = this.$;
    const { lat, lon } = state.location;
    const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
    const open = ctx.isOpen?.() ?? true;
    const status = $('.rg-status');
    const main = $('.rg-main');

    // 開いていて、まだ無ければ取りにいく（畳んでいるときは、読み込み済みの分だけ使う）
    const tr = open ? this.terrain.ensure(key, { lat, lon }) : this.terrain.status(key);
    if (!tr.data) {
      main.hidden = true;
      status.hidden = false;
      const err = tr.error && !tr.loading;
      status.classList.toggle('is-error', Boolean(err));
      status.textContent = err ? tr.error.message : 'まわりの標高を読み込んでいます…';
      if (tr.loading) this.showProgress();
      ctx.setSummary?.(open ? (err ? '標高を読み込めませんでした' : '標高を読み込んでいます…') : '開くと、まわりの山から実際の日の出入りを計算します');
      ctx.overlays.clear('horizon');
      return;
    }
    status.hidden = true;
    main.hidden = false;

    // 稜線（地点ごとに1回）
    if (this.cache.profKey !== key || this.cache.terrain !== tr.data) {
      const profile = calc.horizon.horizonProfile(tr.data, config);
      this.cache = {
        ...this.cache,
        profKey: key,
        terrain: tr.data,
        profile,
        peaks: calc.horizon.peaks(profile, config.horizon.peakLabels),
        ridge: calc.horizon.ridgePoints(profile),
        dayKey: null,
      };
      this.scrollKey = null;
      // ほかのパネル（光の色帯・被写体の向き・朝焼け）も山の影を使えるように、store に入れる（描き直しの途中で書かないよう、あとで）
      const shared = { key, profile };
      queueMicrotask(() => ctx.store.set({ horizon: shared }));
    }
    const { profile } = this.cache;

    // 太陽・月（日ごと）
    const dayKey = `${key}|${formatDate(state.datetime, tz)}`;
    if (this.cache.dayKey !== dayKey) {
      this.cache.sun = calc.horizon.bodyDay(profile, 'sun', state.datetime, config);
      this.cache.moon = calc.horizon.bodyDay(profile, 'moon', state.datetime, config);
      this.cache.dayKey = dayKey;
    }
    const { sun, moon } = this.cache;

    // 出・入りの四角
    const setKey = (ev, time, sub, disabled = false) => {
      const k = $(`.rg-key[data-ev="${ev}"]`);
      k.querySelector('.key__time').textContent = time;
      k.querySelector('.key__sub').textContent = sub;
      if (k.tagName === 'BUTTON') k.disabled = disabled;
    };
    const evKey = (day, kind, later, earlier) => {
      const ev = day[kind];
      const flat = day[kind === 'rise' ? 'flatRise' : 'flatSet'];
      if (!ev) {
        if (!day.visible.length && flat) return ['なし', '一日中、山に隠れる', true];
        return ['なし', flat ? `暦では ${formatTime(flat.time, tz)}` : 'この日はなし', true];
      }
      return [formatTime(ev.time, tz), flat ? diffText(day[kind === 'rise' ? 'riseDiffMin' : 'setDiffMin'], later, earlier) : '暦ではこの日はなし', false];
    };
    setKey('sun-rise', ...evKey(sun, 'rise', '遅い', '早い'));
    setKey('sun-set', ...evKey(sun, 'set', '遅い', '早い'));
    setKey('moon-rise', ...evKey(moon, 'rise', '遅い', '早い'));
    setKey('moon-set', ...evKey(moon, 'set', '遅い', '早い'));
    const lenDiff = sun.visibleMin - sun.flatMin;
    setKey('sun-len', formatDuration(sun.visibleMin), Math.abs(lenDiff) >= 1.5 ? `平地より${formatDuration(Math.abs(Math.round(lenDiff)))}${lenDiff > 0 ? '長い' : '短い'}` : '平地とほぼ同じ');
    setKey('moon-len', formatDuration(moon.visibleMin), 'この日のうち');

    // 表示中の時刻
    const sNow = calc.horizon.stateAt(profile, 'sun', state.datetime, config);
    const mNow = calc.horizon.stateAt(profile, 'moon', state.datetime, config);
    const nowText = (b, name) => {
      const ridgeTxt = `${azimuthName(b.azimuth)}の稜線 ${deg(b.ridge)}`;
      if (b.visible) return `${name}は山の上に見えています（高さ ${deg(b.altitude)}、${ridgeTxt}）`;
      if (b.aboveFlat) return `${name}は山に隠れています（高さ ${deg(b.altitude)}、${ridgeTxt}）`;
      return `${name}は地平線の下です`;
    };
    const next = sun.visible.find((v) => v.start > state.datetime && !v.startEdge);
    let tail = '';
    if (!sNow.visible && sNow.aboveFlat && next) tail = `。あと${formatDuration((next.start - state.datetime) / 60000)}で稜線から出ます`;
    $('.rg-now').innerHTML = `<b>${formatTime(state.datetime, tz)}</b> ${escapeHtml(nowText(sNow, '太陽'))}${escapeHtml(tail)}。${escapeHtml(nowText(mNow, '月'))}。`;
    $('.rg-now').dataset.state = sNow.visible ? 'sun' : sNow.aboveFlat ? 'shade' : 'night';

    // 要点の1行
    const sumPart = (label, ev, diff) => (ev ? `${label} ${formatTime(ev.time, tz)}${diff != null && Math.round(diff) ? `（${signed(diff)}）` : ''}` : `${label} なし`);
    ctx.setSummary?.(`${sumPart('日の出', sun.rise, sun.riseDiffMin)}・${sumPart('日の入り', sun.set, sun.setDiffMin)}`, {
      tone: sNow.aboveFlat && !sNow.visible ? 'warn' : null,
    });

    // パノラマの図
    const fig = config.horizon.figure;
    const { topDeg, bottomDeg } = verticalRange(profile, fig);
    const ppd = this.zoom === 'zoom' ? fig.zoomPxPerDeg : fig.fitPxPerDeg;
    const pano = $('.rg-pano');
    pano.dataset.zoom = this.zoom;
    pano.innerHTML = horizonPanoramaSvg({
      profile,
      sun,
      moon,
      sunNow: sNow,
      moonNow: mNow,
      peaks: this.cache.peaks,
      pxPerDeg: ppd,
      height: fig.height,
      topDeg,
      bottomDeg,
      timeZone: tz,
      hourEvery: this.zoom === 'zoom' ? 1 : 3,
      title: `山の稜線と太陽・月の通り道（${formatDate(state.datetime, tz, { year: false })}）`,
    });
    this.el.querySelectorAll('.rg-zoom button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.zoom === this.zoom)));
    this.el.querySelector('.rg-jumps').hidden = this.zoom !== 'zoom';
    this.el.querySelectorAll('.rg-jumps button').forEach((b) => (b.disabled = !this.eventOf(b.dataset.jump)));
    // 縦をどれだけ伸ばしているか
    const plotH = fig.height - 34;
    const stretch = plotH / (topDeg - bottomDeg) / ppd;
    $('.rg-scale').textContent = stretch >= 1.5 ? `縦は横の約${Math.round(stretch)}倍に伸ばしています` : '';
    // 横の位置：地点か日付が変わったら、太陽のいる側（夜は日の出か日の入りの側）を真ん中に
    if (this.pendingAz != null) {
      const az = this.pendingAz;
      this.pendingAz = null;
      requestAnimationFrame(() => this.scrollTo(az, true));
    } else if (this.scrollKey !== `${dayKey}|${this.zoom}`) {
      const target = sNow.aboveFlat ? sNow.azimuth : sun.rise && state.datetime < sun.rise.time ? sun.rise.azimuth : sun.set ? sun.set.azimuth : 180;
      requestAnimationFrame(() => this.scrollTo(target));
    }
    this.scrollKey = `${dayKey}|${this.zoom}`;

    // 1日の日差し：山の影に、建物の部分が読み込んだ建物の影も重ねる（0.18.1〜）
    const spans = (day, on, off) => [...day.visible.map((v) => ({ start: v.start, end: v.end, level: on })), ...day.hidden.map((h) => ({ start: h.start, end: h.end, level: off }))];
    const bday = calc.shade.buildingShadeFor(state, config);
    const bSpans = bday?.spans ?? [];
    $('.rg-legend-bldg').hidden = !bday;
    $('.rg-day').innerHTML = hintStripSvg({
      from: sun.start,
      to: sun.end,
      rows: [
        {
          label: '太陽',
          palette: 'bldg',
          // 日が当たる → 建物の影 → 山の影 の順に重ねる（山に隠れているときは、建物があっても山の影）
          spans: [...sun.visible.map((v) => ({ start: v.start, end: v.end, level: 'sun' })), ...bSpans.map((b) => ({ ...b, level: 'shade' })), ...sun.hidden.map((h) => ({ start: h.start, end: h.end, level: 'ridge' }))],
        },
        { label: '月', palette: 'terrain', spans: spans(moon, 'moon', 'moonhid') },
      ],
      lightSegments: this.lightFor(state, ctx),
      now: state.datetime,
      timeZone: tz,
      title: `${formatDate(sun.start, tz, { year: false })}の日差しと${bday ? '山と建物' : '山'}の影`,
    });
    const runBtn = (h) => `<button type="button" data-time="${h.start.getTime()}">${formatTime(h.start, tz)}〜${formatTime(h.end, tz)}</button>`;
    const lit = bday ? calc.shade.subtract(sun.visible, bSpans) : sun.visible;
    const litMin = lit.reduce((m, v) => m + (v.end - v.start), 0) / 60000;
    $('.rg-runs').innerHTML = `<li><span>山の影</span>${sun.hidden.length ? sun.hidden.map(runBtn).join('') : '<em>この日は、日が出ている間に山の影に入りません</em>'}</li>${
      bday ? `<li><span>建物の影</span>${bSpans.length ? bSpans.map(runBtn).join('') : '<em>この日は、日が出ている間に建物の影に入りません</em>'}</li>` : ''
    }${bday ? `<li><span>日が当たる</span><em>${formatDuration(Math.max(0, Math.round(litMin)))}（山と建物の影を除く）</em></li>` : ''}${
      moon.hidden.length ? `<li><span>月が隠れる</span>${moon.hidden.map(runBtn).join('')}</li>` : ''
    }`;

    // 建物も入れた、実際に日が当たり始める・当たらなくなる時刻（建物の部分が読み込んでいるとき）
    const bEl = $('.rg-bldg');
    const real = lit.filter((v) => v.end - v.start >= 60000);
    bEl.hidden = !bday;
    if (bday) {
      const first = real.find((v) => !v.startEdge);
      const last = [...real].reverse().find((v) => !v.endEdge);
      const btn = (t, label) => `<button type="button" data-time="${t.getTime()}"><b>${label} ${formatTime(t, tz)}</b></button>`;
      bEl.innerHTML = !real.length
        ? '建物も入れると、この日は地点に日が当たりません。'
        : `建物も入れると：${first ? btn(first.start, '日が当たり始める') : '日の出から日が当たる'}・${last ? btn(last.end, '日が当たらなくなる') : '日の入りまで日が当たる'}（日が当たる時間 ${formatDuration(Math.round(litMin))}）`;
    }

    // 地点の標高など
    const t = tr.data;
    const siteText = t.siteSource ? `国土地理院 ${t.siteSource.label}` : t.siteZ > 0 ? '10mメッシュから補った値' : '標高データなし。海面の高さとして計算';
    $('.rg-site').textContent = `地点の標高 ${Math.round(t.siteZ)}m（${siteText}）に目の高さ ${config.horizon.eyeHeightM}m を足して計算。${profile.maxAngle > 0.2 ? `いちばん高く見える稜線は ${azimuthName(profile.angles.indexOf(profile.maxAngle) * profile.step)}の ${deg(profile.maxAngle)}。` : 'まわりに地平線より高く見える山はありません。'}読み込んだ標高タイル ${t.tileCount}枚。`;

    // 地図：稜線（開いているときだけ）
    if (open) {
      ctx.overlays.set('horizon', {
        origin: { lat, lon },
        items: this.cache.ridge.segments.map((seg, i) => ({ type: 'line', role: 'horizon-ridge', coords: seg.map((p) => [p.lon, p.lat]), key: `ridge${i}` })),
      });
    } else ctx.overlays.clear('horizon');
  },
};
