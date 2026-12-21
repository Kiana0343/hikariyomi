// 天気パネル：気象庁の天気予報（日ごと）と、1時間ごとの天気（Open-Meteo、気象庁モデル優先）。
//
//   - 気象庁の予報（0.20.0〜。./jma-section.js）：地点の予報区の、今日から7日先までの天気・降水確率・気温
//   - 表示中の時刻の天気：天気のアイコンと呼び名、気温、降水、雲量、視程、風（向きの矢印）、湿度、露点
//   - 雲の層：空を横から見た図で、高層・中層・低層の雲の量を描く
//   - 1日の雲と降水：横＝時刻、縦＝層の図。上の細い帯は光の色帯（ゴールデンアワーに雲があるかが分かる）
//   - 1時間ごとの表：横にスクロール。表示中の時刻の列に印。時刻を押すとその時刻へ
//   - 撮影の注意（目安）：レンズの曇り・三脚ブレ（0.18.0〜。それまでの「撮影の注意」パネル。./cautions-section.js）
//   - どの項目がどのモデルの値か、値の格子点、注意書きと気象庁へのリンク、出典（Open-Meteo）と取得時刻
//
// 通信は ctx.api.weather（js/api/weather.js）、値の読み取りは ctx.calc.weather（js/calc/weather.js）、
// 図は js/ui/weather-icons.js・js/ui/cloud-figure.js。設定は js/config.js の weather。
// 天文ライブラリが無くても天気は出せます（光の色帯だけ、読み込みが終わってから描きます）。

import { weatherIconSvg, windArrowSvg } from '../../ui/weather-icons.js';
import { cloudLayersSvg, cloudDaySvg } from '../../ui/cloud-figure.js';
import { PHASE_STYLE } from '../../ui/light-band.js';
import { azimuthName, escapeHtml } from '../../ui/format.js';
import { dayRange, formatTime, formatDate, formatShortDateTime, zonedParts, zonedDate } from '../../core/time.js';
import { createCautionsSection, CAUTIONS_MORE } from './cautions-section.js';
import { createJmaSection } from './jma-section.js';
import { moreHtml, bullets, shortNotice } from '../../ui/more.js';

const MIN = 60000;
const RETRY_AFTER_ERROR_MS = 60000; // 失敗したあと、自動で取り直すまでの間隔

// 画面に出す項目の名前（モデルの説明に使う）
const VAR_LABELS = {
  weather_code: '天気',
  temperature_2m: '気温',
  precipitation_probability: '降水確率',
  precipitation: '降水量',
  cloud_cover: '雲量（全体）',
  cloud_cover_low: '雲量（高・中・低層）',
  visibility: '視程',
  wind_speed_10m: '風速',
  wind_direction_10m: '風向',
  wind_gusts_10m: '突風',
  relative_humidity_2m: '湿度',
  dew_point_2m: '露点',
};

const num = (v, digits = 1) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(digits));
const int = (v) => (v == null || !Number.isFinite(v) ? '—' : String(Math.round(v)));
function km(m) {
  if (m == null) return '—';
  if (m >= 20000) return '20+';
  return m < 10000 ? (m / 1000).toFixed(1) : String(Math.round(m / 1000));
}

// どの格子の値か（Open-Meteo が返した格子の中心と平均の高さ）。標高による補正はしていない
function gridText(grid) {
  if (!grid || !Number.isFinite(grid.lat) || !Number.isFinite(grid.lon)) return '';
  const ns = grid.lat >= 0 ? '北緯' : '南緯';
  const ew = grid.lon >= 0 ? '東経' : '西経';
  const elev = Number.isFinite(grid.elevation) ? `・格子の平均の高さ ${Math.round(grid.elevation)}m` : '';
  return `値の格子点　${ns}${Math.abs(grid.lat).toFixed(2)}° ${ew}${Math.abs(grid.lon).toFixed(2)}°${elev}（標高による補正なし）`;
}

export default {
  id: 'weather',
  title: '天気（気象庁の予報・モデル計算値）',
  icon: 'weather',
  order: 17,
  css: true,
  requiresLocation: true,
  usesCalc: true, // 光の色帯（天文計算）は、読み込みが終わってから描き足す

  mount(el, ctx) {
    el.innerHTML = `
      <section class="jf-slot" aria-label="気象庁の予報"></section>
      <h3 class="sub wx-model-title">モデルの計算値（1時間ごと）</h3>
      <p class="wx-status" role="status" hidden></p>
      <div class="wx-main" hidden>
        <div class="wx-now">
          <div class="wx-now__icon"></div>
          <div class="wx-now__text">
            <p class="wx-now__when"></p>
            <p class="wx-now__label"></p>
          </div>
          <p class="wx-now__temp"><b></b><span>℃</span></p>
        </div>

        <dl class="wx-tiles">
          <div class="wx-tile"><dt>降水</dt><dd class="wx-v-rain"></dd></div>
          <div class="wx-tile"><dt>雲量</dt><dd class="wx-v-cloud"></dd></div>
          <div class="wx-tile"><dt>視程</dt><dd class="wx-v-vis"></dd></div>
          <div class="wx-tile"><dt>風</dt><dd class="wx-v-wind"></dd></div>
          <div class="wx-tile"><dt>湿度</dt><dd class="wx-v-hum"></dd></div>
          <div class="wx-tile"><dt>露点</dt><dd class="wx-v-dew"></dd></div>
        </dl>

        <h3 class="sub">雲の層（表示中の時刻）</h3>
        <figure class="fig wx-layers"></figure>

        <h3 class="sub">1日の雲と降水</h3>
        <figure class="fig">
          <div class="wx-day" data-jump></div>
          <figcaption class="fig__legend">
            <span><i class="sw wx-sw-cloud"></i>濃いほど雲が多い</span>
            <span><i class="sw wx-sw-prob"></i>降水確率</span>
            <span><i class="sw wx-sw-mm"></i>降水量（4mm/時で上まで）</span>
          </figcaption>
        </figure>

        <h3 class="sub">1時間ごと</h3>
        <div class="wx-table-wrap" tabindex="0" aria-label="1時間ごとの天気の表（横にスクロールできます）">
          <table class="wx-table"></table>
        </div>
        <p class="note">時刻を押すと、その時刻に移ります。</p>
      </div>
      <section class="ct-slot" aria-label="撮影の注意"></section>
      <div class="wx-foot">
        ${shortNotice(escapeHtml(ctx.config.weather.shortNotice))}
        <p class="note wx-fetched"><span class="wx-fetched__text"></span> <button type="button" class="wx-reload">取り直す</button></p>
        ${moreHtml(
          `<h4>表の見かた</h4>${bullets([
            '時刻の下の色は、その時刻の光（色帯と同じ色）',
            '降水量は「その時刻までの1時間」の量。風の矢印は風が<b>吹いていく</b>向き。視程の 20+ は 20km 以上',
            '表示中の時刻にいちばん近い、毎正時の計算値',
          ])}<h4>撮影の注意の決め方</h4>${bullets(CAUTIONS_MORE)}<h4>使った値</h4>
          <p class="note wx-models"></p>
          <p class="note wx-grid"></p>
          <h4>注意</h4>${bullets([escapeHtml(ctx.config.weather.notice)])}
          <p class="note wx-official">${ctx.config.weather.officialLinks
            .map((l) => `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener">${escapeHtml(l.label)}</a>`)
            .join('　')}</p>`,
        )}
        <p class="note wx-credit">
          <a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a>
          （<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>）
        </p>
      </div>`;

    this.$ = (sel) => el.querySelector(sel);
    this.data = null; // 取得した天気（js/api/weather.js の形）
    this.dataKey = null; // その天気の地点（丸めた座標）
    this.loadingKey = null;
    this.error = null;
    this.token = 0;
    this.view = { tableKey: null, hourIdx: null, lightKey: null, light: null };

    // 撮影の注意（レンズの曇り・三脚ブレ）。注意が要るときは、畳んだときの要点に足す
    this.wxSummary = null;
    this.cautions = createCautionsSection({ onSummary: () => this.composeSummary(ctx) });
    this.cautions.mount(this.$('.ct-slot'), ctx);
    // 気象庁の予報（日ごと）。モデルの計算値とは別に読み込む（どちらかが失敗しても、もう一方は出す）
    this.jma = createJmaSection();
    this.jma.mount(this.$('.jf-slot'), ctx);

    // 1日の図を押す → その時刻へ
    this.$('.wx-day').addEventListener('click', (e) => {
      const svg = e.currentTarget.querySelector('svg');
      if (!svg) return;
      const r = svg.getBoundingClientRect();
      const vx = ((e.clientX - r.left) / r.width) * Number(svg.dataset.vw);
      const k = (vx - Number(svg.dataset.x0)) / Number(svg.dataset.w);
      if (k < 0 || k > 1) return;
      const from = Number(svg.dataset.from);
      const to = Number(svg.dataset.to);
      // 天気は1時間ごとなので、いちばん近い毎正時に合わせる（24時は 23時に）
      const HOUR = 60 * MIN;
      const t = Math.min(to - HOUR, from + Math.round((k * (to - from)) / HOUR) * HOUR);
      ctx.store.set({ datetime: new Date(t), followNow: false });
    });
    // 表の時刻を押す → その時刻へ
    this.$('.wx-table').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-time]');
      if (btn) ctx.store.set({ datetime: new Date(Number(btn.dataset.time)), followNow: false });
    });
    // 取り直す
    this.$('.wx-reload').addEventListener('click', () => {
      const loc = ctx.store.get().location;
      if (loc) this.load(loc, ctx, { force: true });
    });
  },

  // 地点を丸めた文字（同じ計算値を使う範囲）
  locKey(loc, config) {
    const d = config.weather.coordDigits;
    return `${loc.lat.toFixed(d)},${loc.lon.toFixed(d)}`;
  },

  load(loc, ctx, { force = false } = {}) {
    const key = this.locKey(loc, ctx.config);
    const token = ++this.token;
    this.loadingKey = key;
    this.error = null;
    this.render(ctx.store.get(), ctx);
    ctx.api.weather
      .hourly(loc, { force })
      .then((data) => {
        if (token !== this.token) return;
        this.data = data;
        this.dataKey = key;
        this.loadedAt = Date.now();
        this.view.tableKey = null; // 表を作り直す
      })
      .catch((err) => {
        if (token !== this.token) return;
        console.error('[weather] 天気を取得できませんでした', err);
        this.error = { key, at: Date.now(), message: err?.name === 'ApiError' ? err.message : '天気を取得できませんでした。' };
      })
      .finally(() => {
        if (token !== this.token) return;
        this.loadingKey = null;
        this.render(ctx.store.get(), ctx);
      });
  },

  update(state, ctx) {
    if (state.location) {
      this.cautions.update(state, ctx);
      this.jma.update(state, ctx);
    }
    const key = this.locKey(state.location, ctx.config);
    const maxAge = ctx.config.weather.cacheMin * MIN;
    // オフラインで保存した予報（data.saved。0.17.0〜）は、1分たったら取り直しを試す
    const fresh =
      this.data && this.dataKey === key && (this.data.saved ? Date.now() - this.loadedAt < MIN : Date.now() - this.data.fetchedAt.getTime() < maxAge);
    const recentError = this.error && this.error.key === key && Date.now() - this.error.at < RETRY_AFTER_ERROR_MS;
    if (!fresh && this.loadingKey !== key && !recentError) {
      this.load(state.location, ctx);
      return; // load の中で描く
    }
    this.render(state, ctx);
  },

  render(state, ctx) {
    if (!state.location) return;
    const { config } = ctx;
    const $ = this.$;
    const key = this.locKey(state.location, config);
    const data = this.dataKey === key ? this.data : null; // 別の地点の天気は出さない
    const status = $('.wx-status');
    const main = $('.wx-main');

    // 取得の状態（取得中・失敗）
    const loading = this.loadingKey === key;
    const err = this.error?.key === key ? this.error : null;
    $('.wx-reload').disabled = loading;
    $('.wx-fetched__text').textContent = loading
      ? '天気を取得しています…'
      : data
        ? data.saved
          ? `通信できないため、${formatShortDateTime(data.fetchedAt, config.timeZone)} に取得した予報を表示しています。`
          : `${formatShortDateTime(data.fetchedAt, config.timeZone)} に取得（${config.weather.cacheMin}分ごとに取り直します）。`
        : '';
    $('.wx-fetched').hidden = !data && !loading && !err;

    if (!data) {
      main.hidden = true;
      status.hidden = false;
      status.classList.toggle('is-error', Boolean(err && !loading));
      status.textContent = loading ? '天気を取得しています…' : err ? err.message : '';
      this.setWx(ctx, loading ? '取得しています…' : err ? '取得できませんでした' : null);
      $('.wx-models').textContent = '';
      $('.wx-grid').textContent = '';
      return;
    }

    const w = ctx.calc.weather;
    const tz = config.timeZone;
    const idx = w.nearestHourIndex(data.times, state.datetime);
    const covered = w.coverage(data);
    if (idx < 0 || data.values.temperature_2m[idx] == null) {
      main.hidden = true;
      status.hidden = false;
      status.classList.remove('is-error');
      status.textContent = covered
        ? `この日時の計算値はありません。値があるのは ${formatShortDateTime(covered.from, tz)} から ${formatShortDateTime(covered.to, tz)} までです。`
        : 'この地点の計算値がありません。';
      this.setWx(ctx, 'この日時の計算値はありません');
      this.renderModels(data, ctx);
      return;
    }
    status.hidden = !err;
    if (err) {
      status.classList.add('is-error');
      status.textContent = `取り直しに失敗しました（前に取得した値を表示中）：${err.message}`;
    }
    main.hidden = false;

    const day = dayRange(state.datetime, tz);
    const light = this.lightFor(state, ctx);
    this.renderNow(data, idx, ctx);
    this.renderSummary(data, idx, ctx);
    this.renderDay(data, day, state.datetime, light, ctx);
    this.renderTable(data, day, idx, light, ctx);
    this.renderModels(data, ctx);
  },

  // 光の色帯（天文ライブラリが読み込めていれば）。同じ地点・日付のうちは使い回す
  lightFor(state, ctx) {
    const { calc, config } = ctx;
    if (!calc.isReady()) return null;
    const { lat, lon } = state.location;
    const k = `${lat},${lon},${formatDate(state.datetime, config.timeZone)}`;
    if (this.view.lightKey !== k) {
      try {
        this.view.light = calc.light.lightPhases(lat, lon, state.datetime, config).segments;
      } catch (err) {
        console.error('[weather] 光の色帯を計算できませんでした', err);
        this.view.light = null;
      }
      this.view.lightKey = k;
      this.view.tableKey = null; // 表の時刻の下の色も描き直す
    }
    return this.view.light;
  },

  // 畳んだときの要点：天気・気温・降水確率・風
  renderSummary(data, i, ctx) {
    const w = ctx.calc.weather;
    const h = w.hourAt(data, i);
    const kind = w.weatherKind(h.weather_code);
    this.setWx(ctx, `${kind.label} ${num(h.temperature_2m)}℃・降水 ${int(h.precipitation_probability)}%・風 ${num(h.wind_speed_10m)}m/s`, {
      figure: weatherIconSvg(kind.key, { size: 20, night: h.is_day === 0 }),
    });
  },

  setWx(ctx, text, opts) {
    this.wxSummary = text == null ? null : { text, opts };
    this.composeSummary(ctx);
  },

  // 天気の要点に、撮影の注意（注意が要るときだけ）を足す
  composeSummary(ctx) {
    const wx = this.wxSummary;
    const ct = this.cautions?.summary;
    if (!wx && !ct) return ctx.setSummary?.(null);
    const text = [wx?.text, ct?.text].filter(Boolean).join('・');
    ctx.setSummary?.(text, { ...(wx?.opts || {}), ...(ct ? { tone: 'warn' } : {}) });
  },

  // ===== 表示中の時刻の天気 =====
  renderNow(data, i, ctx) {
    const { config, calc } = ctx;
    const w = calc.weather;
    const cfg = config.weather;
    const $ = this.$;
    const h = w.hourAt(data, i);
    const kind = w.weatherKind(h.weather_code);
    const night = h.is_day === 0;

    $('.wx-now__icon').innerHTML = weatherIconSvg(kind.key, { size: 56, night, title: kind.label });
    // 日付は時刻バーに出ているので、日付が変わるとき（23:40 → 翌0時の値など）だけ書く
    const tz = config.timeZone;
    const otherDay = formatDate(h.time, tz) !== formatDate(ctx.store.get().datetime, tz);
    $('.wx-now__when').textContent = `${otherDay ? `${formatDate(h.time, tz, { year: false })} ` : ''}${formatTime(h.time, tz)} の計算値`;
    $('.wx-now__label').textContent = kind.label;
    $('.wx-now__temp b').textContent = num(h.temperature_2m);

    // 降水：確率と量
    $('.wx-v-rain').innerHTML = `<b>${int(h.precipitation_probability)}</b><small>%</small><span>${num(h.precipitation)} mm/時</span>`;
    // 雲量：全体と、層別の小さな棒
    const bars = ['cloud_cover_high', 'cloud_cover_mid', 'cloud_cover_low']
      .map((k) => `<i style="--p:${Math.round(h[k] ?? 0)}%" title="${VAR_LABELS.cloud_cover_low} ${int(h[k])}%"></i>`)
      .join('');
    $('.wx-v-cloud').innerHTML = `<b>${int(h.cloud_cover)}</b><small>%</small><span class="wx-minibars" aria-hidden="true">${bars}</span><span>${w.cloudAmountWord(h.cloud_cover)}</span>`;
    // 視程
    const vis = w.visibilityClass(h.visibility, cfg.visibility);
    $('.wx-v-vis').innerHTML = `<b>${km(h.visibility)}</b><small>km</small><span>${vis?.label ?? ''}</span>`;
    $('.wx-v-vis').dataset.level = vis?.key ?? '';
    // 風：矢印は風が吹いていく向き。呼び名は吹いてくる向き（「北の風」）
    const dirName = h.wind_direction_10m == null ? '' : `${azimuthName(h.wind_direction_10m)}の風`;
    const wc = w.windClass(h.wind_speed_10m, cfg.wind);
    $('.wx-v-wind').innerHTML =
      `${windArrowSvg(h.wind_direction_10m, { size: 22, title: dirName })}<b>${num(h.wind_speed_10m)}</b><small>m/s</small>` +
      `<span>${dirName}${wc ? `・${wc.label}` : ''}</span><span>突風 ${num(h.wind_gusts_10m)} m/s</span>`;
    $('.wx-v-wind').dataset.level = wc?.key ?? '';
    // 湿度・露点
    $('.wx-v-hum').innerHTML = `<b>${int(h.relative_humidity_2m)}</b><small>%</small>`;
    const spread = w.dewSpread(h.temperature_2m, h.dew_point_2m);
    const warn = spread != null && spread <= cfg.dewSpreadWarnC;
    $('.wx-v-dew').innerHTML = `<b>${num(h.dew_point_2m)}</b><small>℃</small><span>気温との差 ${num(spread)}℃${warn ? '・結露や霧に注意' : ''}</span>`;
    $('.wx-v-dew').dataset.level = warn ? 'warn' : '';

    // 雲の層の図
    $('.wx-layers').innerHTML = cloudLayersSvg({
      high: h.cloud_cover_high,
      mid: h.cloud_cover_mid,
      low: h.cloud_cover_low,
      layers: cfg.cloudLayers,
      title: `雲の層：高層 ${int(h.cloud_cover_high)}%、中層 ${int(h.cloud_cover_mid)}%、低層 ${int(h.cloud_cover_low)}%`,
    });
  },

  // ===== 1日の雲と降水 =====
  renderDay(data, day, now, light, ctx) {
    this.$('.wx-day').innerHTML = cloudDaySvg({
      from: day.start,
      to: day.end,
      times: data.times,
      values: data.values,
      now,
      timeZone: ctx.config.timeZone,
      lightSegments: light,
      title: `1日の雲と降水（${formatDate(day.start, ctx.config.timeZone, { year: false })}）`,
    });
  },

  // ===== 1時間ごとの表 =====
  renderTable(data, day, idx, light, ctx) {
    const { config, calc } = ctx;
    const w = calc.weather;
    const tz = config.timeZone;
    const table = this.$('.wx-table');
    const wrap = this.$('.wx-table-wrap');
    const tableKey = `${this.dataKey},${data.fetchedAt.getTime()},${day.start.getTime()}`;

    if (this.view.tableKey !== tableKey) {
      this.view.tableKey = tableKey;
      this.view.hourIdx = null;
      // その日の 0時〜23時
      const cols = w.indicesBetween(data.times, day.start, new Date(day.end.getTime() - 1));
      const v = data.values;
      const cell = (fn) => cols.map((i) => `<td data-i="${i}">${fn(i)}</td>`).join('');
      const shade = (key) =>
        cols
          .map((i) => {
            const p = v[key][i];
            const a = p == null ? 0 : (Math.min(100, p) / 100) * 0.55;
            return `<td data-i="${i}" class="wx-shade" style="--a:${a.toFixed(2)}">${int(p)}</td>`;
          })
          .join('');
      const head = cols
        .map((i) => {
          const t = data.times[i];
          const ph = light ? light[calc.light.phaseIndexAt(light, t)] : null;
          const band = ph ? `<i class="wx-th-band ${PHASE_STYLE[ph.key].cls}" title="${ph.label}"></i>` : '';
          return `<th scope="col" data-i="${i}"><button type="button" data-time="${t.getTime()}" aria-label="${formatTime(t, tz)} に移る">${zonedParts(t, tz).hour}<small>時</small></button>${band}</th>`;
        })
        .join('');
      const row = (label, unit, body, cls = '') =>
        `<tr class="${cls}"><th scope="row">${label}${unit ? `<small>${unit}</small>` : ''}</th>${body}</tr>`;
      table.innerHTML =
        `<thead><tr><th scope="col" class="wx-corner"></th>${head}</tr></thead><tbody>` +
        row(
          '天気',
          '',
          cell((i) => {
            const k = w.weatherKind(v.weather_code[i]);
            return weatherIconSvg(k.key, { size: 24, night: v.is_day[i] === 0, title: k.label });
          }),
          'wx-row-icon',
        ) +
        row('気温', '℃', cell((i) => num(v.temperature_2m[i])), 'wx-row-strong') +
        row('降水確率', '%', cell((i) => int(v.precipitation_probability[i]))) +
        row('降水量', 'mm', cell((i) => (v.precipitation[i] == null ? '—' : v.precipitation[i] === 0 ? '0' : num(v.precipitation[i])))) +
        row('雲 高層', '%', shade('cloud_cover_high'), 'wx-row-cloud') +
        row('雲 中層', '%', shade('cloud_cover_mid'), 'wx-row-cloud') +
        row('雲 低層', '%', shade('cloud_cover_low'), 'wx-row-cloud') +
        row('視程', 'km', cell((i) => km(v.visibility[i]))) +
        row(
          '風',
          'm/s',
          cell((i) => `${windArrowSvg(v.wind_direction_10m[i], { size: 14 })}${num(v.wind_speed_10m[i])}`),
          'wx-row-wind',
        ) +
        row('突風', 'm/s', cell((i) => num(v.wind_gusts_10m[i]))) +
        row('湿度', '%', cell((i) => int(v.relative_humidity_2m[i]))) +
        row('露点', '℃', cell((i) => num(v.dew_point_2m[i]))) +
        '</tbody>';
    }

    // 表示中の時刻の列に印を付け、見える位置までスクロール
    if (this.view.hourIdx !== idx) {
      this.view.hourIdx = idx;
      for (const c of table.querySelectorAll('.is-now')) c.classList.remove('is-now');
      const cells = table.querySelectorAll(`[data-i="${idx}"]`);
      for (const c of cells) c.classList.add('is-now');
      const th = table.querySelector(`thead [data-i="${idx}"]`);
      if (th) {
        const label = table.querySelector('tbody th')?.offsetWidth ?? 0;
        const target = th.offsetLeft - label - (wrap.clientWidth - label) / 2 + th.offsetWidth / 2;
        wrap.scrollLeft = Math.max(0, target);
      }
    }
  },

  // ===== どの項目がどのモデルの値か =====
  renderModels(data, ctx) {
    const groups = new Map(); // 使ったモデルの組 → 項目名の一覧
    for (const [name, label] of Object.entries(VAR_LABELS)) {
      const used = data.used[name] ?? [];
      if (!used.length) continue;
      const k = used.join('+');
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(label);
    }
    const modelLabels = ctx.config.weather.modelLabels;
    const parts = [...groups.entries()].map(([k, names]) => {
      const models = k.split('+').map((m) => modelLabels?.[m] ?? m);
      const head = models.length > 1 ? `${models[0]}（足りない時刻は${models.slice(1).join('・')}で補完）` : models[0];
      return `<b>${escapeHtml(head)}</b>：${names.map(escapeHtml).join('・')}`;
    });
    this.$('.wx-models').innerHTML = parts.length ? `使ったモデル　${parts.join('　／　')}` : '';
    this.$('.wx-grid').textContent = gridText(data.grid);
  },
};
