// 建物と影パネル：PLATEAU（国土交通省の3D都市モデル）の建物を読み込み、表示中の時刻の建物の影を地図に描きます。
//
//   - 対応地域か（市区町村・データの年度・LOD）と、読み込んだ建物の数
//   - 表示中の時刻：ピンの地点が建物の影か、日が当たっているか
//   - 影の長さの図：高さ 10m の建物の影が、どちらへ何 m 伸びるか（太陽の高さの角度つき）
//   - 1日の日差し：ピンの地点が建物の影になる時間帯（押すとその時刻へ）。山の稜線パネルで計算済みなら山の影も
//   - 地図：建物（「立体で見る」で地図を傾けると立体に）と、表示中の時刻の影（このパネルを開いているときだけ）
//   - ほかのパネルへ（0.16.1〜）：読み込んだ建物を store の buildings に入れる。光の色帯・被写体の向きと光パネルが、
//     建物の影の時間帯を山の影と同じように重ねる（js/calc/shade.js）
//
// 建物のデータは大きいので、このパネルを開いたときだけ取りにいきます（一度読んだ地点は覚えておく）。
// 通信は ctx.api.buildings（js/api/plateau.js・b3dm.js）、計算は ctx.calc.buildings（js/calc/buildings.js）、
// 図は js/ui/shadow-figure.js・hint-strip.js。設定は js/config.js の buildings と mapOverlay.styles（building・building-shadow）。

import { icon } from '../../ui/icons.js';
import { hintStripSvg, timeAtClick } from '../../ui/hint-strip.js';
import { shadowFigureSvg } from '../../ui/shadow-figure.js';
import { azimuthName, escapeHtml } from '../../ui/format.js';
import { createLoader } from '../../core/loader.js';
import { formatDate, formatDuration, formatTime } from '../../core/time.js';

const FIG_HEIGHT_M = 10; // 影の長さの図の建物の高さ

export default {
  id: 'buildings',
  title: '建物と影',
  icon: 'building',
  order: 19.7,
  css: true,
  requiresLocation: true,
  requiresCalc: true,

  mount(el, ctx) {
    const { config } = ctx;
    el.innerHTML = `
      <p class="bd-status" role="status" hidden></p>
      <div class="bd-main" hidden>
        <p class="bd-where"><span class="bd-area"></span><span class="bd-meta"></span></p>
        <p class="bd-now"></p>
        <div class="bd-tools" role="group" aria-label="地図の見え方">
          <button type="button" class="btn bd-view" data-view="top" aria-pressed="true">${icon('topView', 18)}真上から</button>
          <button type="button" class="btn bd-view" data-view="tilt" aria-pressed="false">${icon('tilt', 18)}立体で見る</button>
        </div>
        <p class="note bd-tiltnote" hidden>2本の指で上下になぞると、傾きを変えられます（地図は北が上のまま）。</p>

        <h3 class="sub">影の長さ（表示中の時刻）</h3>
        <figure class="fig bd-fig"></figure>

        <h3 class="sub">1日の日差し（ピンの地点）</h3>
        <figure class="fig">
          <div class="bd-day"></div>
          <figcaption class="fig__legend">
            <span><i class="sw bd-sw-sun"></i>日が当たる</span>
            <span><i class="sw bd-sw-shade"></i>建物の影</span>
            <span class="bd-legend-ridge" hidden><i class="sw bd-sw-ridge"></i>山の影</span>
          </figcaption>
        </figure>
        <ul class="bd-runs"></ul>
        <p class="note bd-site"></p>
      </div>
      <div class="bd-foot">
        <p class="note map-key">このパネルを開いている間、地図に<i class="map-key__box is-building"></i>建物と<i class="map-key__box is-shadow"></i>表示中の時刻の影を描きます（ピンから約${Math.round(config.buildings.radiusM)}m の建物）。時刻バーを動かすと影も動きます。</p>
        <p class="note">${escapeHtml(config.buildings.notice)}</p>
        <p class="note">建物：「<a href="https://www.mlit.go.jp/plateau/" target="_blank" rel="noopener">3D都市モデル（Project PLATEAU）</a>」（国土交通省）を加工して作成（<a href="https://www.mlit.go.jp/plateau/site-policy/" target="_blank" rel="noopener">利用条件</a>）。地点の市区町村：国土地理院の逆ジオコーダー</p>
      </div>`;

    this.$ = (sel) => el.querySelector(sel);
    this.ctx = ctx;
    this.tilt = false;
    this.progress = null;
    this.cache = { data: null, model: null, roofs: null, shadeKey: null, tris: null, lightKey: null, light: null };
    const rerender = () => this.render(ctx.store.get(), ctx);
    this.finder = createLoader({
      fetch: (loc) => ctx.api.buildings.find(loc),
      maxAgeMin: 24 * 60,
      onChange: rerender,
    });
    this.loader = createLoader({
      fetch: ({ loc, dataset }) =>
        ctx.api.buildings.load(loc, dataset, {
          onProgress: (done, total) => {
            this.progress = { done, total };
            this.showProgress();
          },
        }),
      maxAgeMin: 24 * 60,
      onChange: rerender,
    });

    el.querySelector('.bd-tools').addEventListener('click', (e) => {
      const b = e.target.closest('[data-view]');
      if (!b) return;
      this.tilt = b.dataset.view === 'tilt';
      ctx.view?.setPitch(this.tilt ? config.buildings.pitchDeg : 0);
      this.render(ctx.store.get(), ctx);
    });
    el.querySelector('.bd-runs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-time]');
      if (b) ctx.store.set({ datetime: new Date(Number(b.dataset.time)), followNow: false });
    });
    el.querySelector('.bd-day').addEventListener('click', (e) => {
      const svg = e.currentTarget.querySelector('svg');
      const t = svg && timeAtClick(svg, e.clientX, 10);
      if (t) ctx.store.set({ datetime: t, followNow: false });
    });
  },

  onOpenChange(open, ctx) {
    if (!open) {
      ctx.overlays.clear('buildings');
      if (this.tilt) {
        this.tilt = false;
        ctx.view?.setPitch(0);
      }
    }
  },

  update(state, ctx) {
    this.render(state, ctx);
  },

  unmount(ctx) {
    ctx?.overlays.clear('buildings');
  },

  showProgress() {
    const st = this.$('.bd-status');
    if (st.hidden || !this.progress) return;
    const { done, total } = this.progress;
    st.textContent = `建物を読み込んでいます…（${done} / ${total}）`;
  },

  status(text, { error = false, summary = null } = {}, ctx) {
    const st = this.$('.bd-status');
    this.$('.bd-main').hidden = true;
    st.hidden = false;
    st.classList.toggle('is-error', error);
    st.textContent = text;
    ctx.setSummary?.(summary ?? text, error ? { tone: 'warn' } : undefined);
    ctx.overlays.clear('buildings');
  },

  // ほかのパネルが建物の影を使えるように、store に入れる（描き直しの途中で書かないよう、あとで）
  share(ctx, loc, model, covered) {
    const key = ctx.calc.shade.buildingKey(loc);
    if (this.shared && this.shared.key === key && this.shared.model === model && this.shared.covered === covered) return;
    const shared = { key, model, covered };
    this.shared = shared;
    queueMicrotask(() => ctx.store.set({ buildings: shared }));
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

  render(state, ctx) {
    if (!state.location) return;
    const { config, calc } = ctx;
    const tz = config.timeZone;
    const $ = this.$;
    const { lat, lon } = state.location;
    const key = `${lat.toFixed(5)},${lon.toFixed(5)}`;
    const open = ctx.isOpen?.() ?? true;

    // 1. 対応地域か（開いているときだけ問い合わせる）
    const fr = open ? this.finder.ensure(key, { lat, lon }) : this.finder.status(key);
    if (!fr.data) {
      const err = fr.error && !fr.loading;
      if (!open && !err) return this.status('開くと、まわりの建物と影を表示します', {}, ctx);
      return this.status(err ? fr.error.message : 'この地点の建物データを探しています…', { error: Boolean(err), summary: err ? '建物データを調べられませんでした' : null }, ctx);
    }
    const found = fr.data;
    if (!found.covered) {
      const msg =
        found.reason === 'sea'
          ? 'ここは海の上か日本の外のため、建物のデータはありません。'
          : `${found.areaName ?? 'この市区町村'}には、PLATEAU の建物データ（3D都市モデル）がまだありません。対応地域は PLATEAU のサイトで確かめられます。`;
      this.share(ctx, state.location, null, false);
      return this.status(msg, { summary: 'PLATEAU の対応地域の外です' }, ctx);
    }

    // 2. 建物を読み込む
    const ds = found.dataset;
    const lr = open ? this.loader.ensure(`${key}|${ds.url}`, { loc: { lat, lon }, dataset: ds }) : this.loader.status(`${key}|${ds.url}`);
    if (!lr.data) {
      const err = lr.error && !lr.loading;
      if (!open && !err) return this.status('開くと、まわりの建物と影を表示します', {}, ctx);
      this.status(err ? lr.error.message : '建物を読み込んでいます…', { error: Boolean(err), summary: err ? '建物を読み込めませんでした' : '建物を読み込んでいます…' }, ctx);
      if (lr.loading) this.showProgress();
      return;
    }
    if (this.cache.data !== lr.data) {
      const model = calc.buildings.prepareBuildings(lr.data.buildings, { lat, lon }, config);
      this.cache = { ...this.cache, data: lr.data, model, roofs: calc.buildings.roofFeatures(model), shadeKey: null };
    }
    const { model } = this.cache;
    this.share(ctx, state.location, model, true);
    $('.bd-status').hidden = true;
    $('.bd-main').hidden = false;

    // どのデータか
    $('.bd-area').textContent = ds.areaName || ds.name || 'PLATEAU';
    const meta = [ds.year ? `${ds.year}年度のデータ` : null, ds.lod != null ? `LOD${ds.lod}` : null, `建物 ${model.count.toLocaleString('ja-JP')}棟`].filter(Boolean);
    $('.bd-meta').textContent = `（${meta.join('・')}）`;

    // 3. 表示中の時刻の太陽と影
    const sun = calc.sun.sunPosition(lat, lon, state.datetime, config);
    const vec = calc.buildings.shadowVector(sun, config);
    const at = calc.buildings.shadeAt(model, 0, 0, vec);
    const ridgeDay = calc.horizon.shadeFor(state, config);
    const ridgeNow = ridgeDay ? calc.horizon.inSpans(ridgeDay.hidden, state.datetime) : false;
    const time = formatTime(state.datetime, tz);
    const nowEl = $('.bd-now');
    let nowState;
    let nowText;
    if (!vec) {
      nowState = 'night';
      nowText = sun.altitude > 0 ? `<b>${time}</b> 太陽がとても低いため、影の計算はしていません。` : `<b>${time}</b> 日が出ていません。`;
    } else if (at.inside) {
      nowState = 'inside';
      nowText = `<b>${time}</b> ピンが建物の上にあります（高さ 約${Math.round(at.item.top)}m）。道や広場にピンを置くと、そこが影になるかを調べます。`;
    } else if (at.shaded) {
      nowState = 'shade';
      const h = at.item?.props?.height ?? at.item?.top;
      nowText = `<b>${time}</b> ピンの地点は<b>建物の影</b>です（影を落としている建物の高さ 約${Math.round(h)}m）。`;
    } else if (ridgeNow) {
      nowState = 'shade';
      nowText = `<b>${time}</b> 建物の影ではありませんが、山の影です（山の稜線パネルの計算）。`;
    } else {
      nowState = 'sun';
      nowText = `<b>${time}</b> ピンの地点に日が当たっています。`;
    }
    nowEl.innerHTML = nowText;
    nowEl.dataset.state = nowState;

    // 影の長さの図
    const len = vec ? FIG_HEIGHT_M * vec.len : null;
    $('.bd-fig').innerHTML = shadowFigureSvg({
      altitude: vec ? sun.altitude : sun.altitude > 0 ? sun.altitude : null,
      heightM: FIG_HEIGHT_M,
      lengthM: len,
      dirLabel: vec ? azimuthName(sun.azimuth + 180) : '',
    });

    // 地図の見え方のボタン
    for (const b of $('.bd-tools').querySelectorAll('[data-view]')) {
      b.setAttribute('aria-pressed', String((b.dataset.view === 'tilt') === this.tilt));
    }
    $('.bd-tiltnote').hidden = !this.tilt;

    // 4. 1日の日差し（日ごと）
    //   ほかのパネルと同じ計算を使う（js/calc/shade.js が建物・日ごとに覚えておく）
    const dayKey = `${key}|${formatDate(state.datetime, tz)}`;
    const day = calc.shade.buildingDay(model, state.datetime, config);
    const ridgeSpans = ridgeDay?.hidden ?? [];
    $('.bd-legend-ridge').hidden = !ridgeSpans.length;
    $('.bd-day').innerHTML = hintStripSvg({
      from: day.start,
      to: day.end,
      rows: [
        {
          label: '日差し',
          palette: 'bldg',
          spans: [
            ...day.sunUp.map((s) => ({ ...s, level: 'sun' })),
            ...ridgeSpans.map((s) => ({ ...s, level: 'ridge' })),
            ...day.spans.map((s) => ({ ...s, level: 'shade' })),
          ],
        },
      ],
      lightSegments: this.lightFor(state, ctx),
      now: state.datetime,
      timeZone: tz,
      title: `${formatDate(day.start, tz, { year: false })}の日差しと建物の影`,
    });
    const runBtn = (h) => `<button type="button" data-time="${h.start.getTime()}">${formatTime(h.start, tz)}〜${formatTime(h.end, tz)}</button>`;
    const sunMin = day.sunUp.reduce((s, v) => s + (v.end - v.start), 0) / 60000;
    const shadeMin = day.spans.reduce((s, v) => s + (v.end - v.start), 0) / 60000;
    $('.bd-runs').innerHTML = !day.sunUp.length
      ? '<li><em>この日は日が出ません</em></li>'
      : `<li><span>建物の影</span>${day.spans.length ? day.spans.map(runBtn).join('') : '<em>この日は、日が出ている間に建物の影に入りません</em>'}</li>${
          ridgeSpans.length ? `<li><span>山の影</span>${ridgeSpans.map(runBtn).join('')}</li>` : ''
        }<li><span>日が当たる</span><em>${formatDuration(Math.max(0, Math.round(sunMin - shadeMin)))}（建物の影 ${formatDuration(Math.round(shadeMin))}）</em></li>`;

    // データのこと
    const d = this.cache.data;
    const mb = d.bytes / 1048576;
    $('.bd-site').textContent = `読み込んだ建物のファイル ${d.tiles}個（${mb < 0.1 ? '0.1MB 未満' : `約${mb.toFixed(1)}MB`}）。${
      d.truncated ? '量が多いため、ピンから遠い一部は読み込んでいません。' : ''
    }${d.failed ? `読み込めなかったファイルが ${d.failed}個あります。` : ''}影は地点のまわり約${Math.round(config.buildings.shadowReachM)}m の四角の中まで描きます。`;

    // 要点の1行
    const sumShade = day.spans.length ? `建物の影 ${day.spans.map((s) => `${formatTime(s.start, tz)}〜${formatTime(s.end, tz)}`).slice(0, 2).join('・')}${day.spans.length > 2 ? ' ほか' : ''}` : '建物の影なし';
    ctx.setSummary?.(`${nowState === 'shade' ? '今は影・' : ''}${sumShade}`, { tone: nowState === 'shade' ? 'warn' : null });

    // 5. 地図（開いているときだけ）。影は時刻ごとに作り直す
    if (!open) {
      ctx.overlays.clear('buildings');
      return;
    }
    const shadeKey = `${dayKey}|${state.datetime.getTime()}`;
    if (this.cache.shadeKey !== shadeKey) {
      this.cache.tris = calc.buildings.shadowTriangles(model, vec);
      this.cache.shadeKey = shadeKey;
    }
    ctx.overlays.set('buildings', {
      origin: { lat, lon },
      items: [
        { type: 'ground-shade', role: 'building-shadow', reachM: config.buildings.shadowReachM, sizePx: config.buildings.shadowPx, triangles: this.cache.tris },
        { type: 'extrusion', role: 'building', features: this.cache.roofs },
      ],
    });
  },
};
