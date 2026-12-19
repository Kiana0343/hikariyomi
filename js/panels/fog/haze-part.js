// 「霧・霞み」パネルの霞み・空の抜けの部分（0.18.1〜。それまでの「霞み・空の抜け」パネル）：遠くまで澄んで見えるか（目安）。
//
//   - 表示中の時刻：空の抜けの4段階、見通しの距離（エアロゾルからの計算値）、根拠（エアロゾル・PM2.5・黄砂・湿度・視程）
//   - 遠くの山の見え方の図：10・30・60・100km 先の山並みが、霞み具合に合わせて薄れる
//   - 1日の時間帯の帯、この先の日ごとのいちばん澄む時刻（押すとその時刻へ）
//
// 通信は ctx.api.air（大気質＝CAMS）・ctx.api.weather.hourly（湿度・視程）、計算は ctx.calc.haze（js/calc/haze.js）、
// 図は js/ui/haze-figure.js・hint-strip.js。設定は js/config.js の air・haze。

import { icon } from '../../ui/icons.js';
import { hazeFigureSvg } from '../../ui/haze-figure.js';
import { hintStripSvg, timeAtClick } from '../../ui/hint-strip.js';
import { escapeHtml } from '../../ui/format.js';
import { createLoader } from '../../core/loader.js';
import { moreHtml, bullets, shortNotice } from '../../ui/more.js';
import { dayRange, formatDate, formatTime, formatShortDateTime, zonedParts } from '../../core/time.js';

const STEPS = ['poor', 'fair', 'good', 'high'];
const EFFECT_WORD = { 2: '澄む', 1: '澄む', 0: '影響は小さい', '-1': 'やや霞む', '-2': '霞む', null: '参考' };
const DAY = 86400000;
const BEST_FROM_HOUR = 7; // この先の一覧で「いちばん澄む時刻」を探す時間帯（冬でも明るい 7〜16時）
const BEST_TO_HOUR = 16;

export default {
  id: 'haze',
  title: '霞み・空の抜け（目安）',
  icon: 'haze',
  order: 18.7,
  css: true,
  requiresLocation: true,
  usesCalc: true, // 帯の図の光の色帯だけ、天文ライブラリの読み込みを待つ

  mount(el, ctx) {
    const { config } = ctx;
    const lv = Object.fromEntries(config.haze.levels.map((l) => [l.key, l.label]));
    el.innerHTML = `
      <p class="hz-status" role="status" hidden></p>
      <div class="hz-main" hidden>
        <p class="hz-when"></p>
        <div class="hz-head">
          ${icon('haze', 22)}
          <span class="hz-head__title">空の抜け<small class="hz-vis"></small></span>
          <span class="hz-meter" aria-hidden="true">${STEPS.map(() => '<i></i>').join('')}</span>
          <b class="hz-level"></b>
        </div>
        <figure class="fig hz-fig"></figure>
        <ul class="hz-reasons"></ul>

        <h3 class="sub">1日の時間帯</h3>
        <figure class="fig">
          <div class="hz-day" data-jump></div>
          <figcaption class="fig__legend">
            <span><i class="sw gl-fair"></i>${escapeHtml(lv.fair)}</span>
            <span><i class="sw gl-good"></i>${escapeHtml(lv.good)}</span>
            <span><i class="sw gl-high"></i>${escapeHtml(lv.high)}</span>
            <span>色なし：${escapeHtml(lv.poor)}</span>
          </figcaption>
        </figure>

        <h3 class="sub">この先の空の抜け（昼間でいちばん澄む時刻）</h3>
        <div class="hz-outlook-wrap" tabindex="0" aria-label="この先の空の抜けの一覧（横にスクロールできます）"><table class="hz-outlook"></table></div>
      </div>
      <div class="hz-foot">
        ${shortNotice(escapeHtml(config.hints.shortNotice))}
        <p class="note hz-fetched"></p>
        ${moreHtml(
          `<h4>見通しの決め方</h4>${bullets([
            '空が霞むのは、空気中の微粒子（<b>エアロゾル</b>：PM2.5・黄砂・海塩・煙など）が光を散らすため',
            'エアロゾルの量（AOD）から、地上近くの約 1.5km の層に微粒子があるとみなして、見通しの距離を計算',
            '湿度が高いと微粒子が水を吸い、白っぽく霞む',
          ])}<h4>値の粗さ</h4>${bullets([
            '大気質の値は約 45km 四方・3時間ごとの計算値で、5日先まで',
            '町の煙や谷の霞など、狭い範囲の違いは表せない',
          ])}<h4>注意</h4>${bullets([escapeHtml(config.hints.notice)])}`,
          { title: 'くわしく（見通しの決め方・注意）' },
        )}
        <p class="note">
          大気質：Contains modified <a href="https://atmosphere.copernicus.eu/" target="_blank" rel="noopener">Copernicus Atmosphere Monitoring Service</a> Information ${new Date().getFullYear()}（欧州委員会と ECMWF は、この情報の利用について責任を負いません）・
          <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a>
          （<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>）
        </p>
      </div>`;

    this.$ = (sel) => el.querySelector(sel);
    this.cache = { lightKey: null, light: null, outlookKey: null };
    const rerender = () => this.render(ctx.store.get(), ctx);
    this.air = createLoader({ fetch: (loc, o) => ctx.api.air.hourly(loc, o), maxAgeMin: config.air.cacheMin, onChange: rerender });
    this.site = createLoader({ fetch: (loc, o) => ctx.api.weather.hourly(loc, o), maxAgeMin: config.weather.cacheMin, onChange: rerender });

    this.$('.hz-day').addEventListener('click', (e) => {
      const svg = e.currentTarget.querySelector('svg');
      const t = svg && timeAtClick(svg, e.clientX);
      if (t) ctx.store.set({ datetime: t, followNow: false });
    });
    this.$('.hz-outlook').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-time]');
      if (btn) ctx.store.set({ datetime: new Date(Number(btn.dataset.time)), followNow: false });
    });
  },

  update(state, ctx) {
    this.render(state, ctx);
  },

  lightFor(state, ctx) {
    const { calc, config } = ctx;
    if (!calc.isReady()) return null;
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

  // i 番目の時刻（大気質の時刻の並び）の霞み
  hazeAtIndex(airData, siteData, i, ctx) {
    const { calc, config } = ctx;
    const air = Object.fromEntries(Object.entries(airData.values).map(([n, arr]) => [n, arr[i]]));
    let hour = null;
    if (siteData) {
      const k = calc.weather.nearestHourIndex(siteData.times, airData.times[i]);
      if (k >= 0) hour = calc.weather.hourAt(siteData, k);
    }
    return calc.haze.hazeAt({ air, hour }, config);
  },

  render(state, ctx) {
    if (!state.location) return;
    const { config, calc } = ctx;
    const tz = config.timeZone;
    const $ = this.$;
    const { lat, lon } = state.location;
    const d = config.weather.coordDigits;
    const key = `${lat.toFixed(d)},${lon.toFixed(d)}`;
    const air = this.air.ensure(key, state.location);
    const site = this.site.ensure(key, state.location);
    const ad = air.data;

    const status = $('.hz-status');
    const main = $('.hz-main');
    const idx = ad ? calc.weather.nearestHourIndex(ad.times, state.datetime) : -1;
    const res = idx >= 0 ? this.hazeAtIndex(ad, site.data, idx, ctx) : null;
    if (!res) {
      main.hidden = true;
      status.hidden = false;
      status.classList.toggle('is-error', Boolean(!ad && air.error && !air.loading));
      status.textContent = !ad
        ? air.loading || !air.error
          ? '大気質の計算値を取得しています…'
          : `大気質の計算値を取得できませんでした。${air.error.message}`
        : `この日時の大気質の計算値はありません（値があるのは昨日から${config.air.forecastDays - 1}日先ごろまで）。`;
      $('.hz-fetched').textContent = '';
      ctx.setSummary?.(!ad ? (air.loading || !air.error ? '取得しています…' : '取得できませんでした') : 'この日時の計算値はありません');
      return;
    }
    status.hidden = true;
    main.hidden = false;

    // 表示中の時刻
    const t = ad.times[idx];
    const otherDay = formatDate(t, tz) !== formatDate(state.datetime, tz);
    $('.hz-when').textContent = `${otherDay ? `${formatDate(t, tz, { year: false })} ` : ''}${formatTime(t, tz)} の計算値から`;
    const head = $('.hz-head');
    head.dataset.level = res.level.key;
    const step = STEPS.indexOf(res.level.key);
    head.querySelectorAll('.hz-meter i').forEach((i, n) => i.classList.toggle('is-on', n <= step));
    $('.hz-level').textContent = res.level.label;
    $('.hz-vis').textContent = res.visKm == null ? '' : `見通し 約 ${res.visKm >= config.haze.maxVisKm ? `${config.haze.maxVisKm}km 以上` : `${Math.round(res.visKm)}km`}（計算）`;
    // 畳んだときの要点：空の抜けの段階と見通し（黄砂が多いときは注意の色）
    const dusty = res.dust != null && res.dust >= config.haze.dust[0];
    ctx.setSummary?.(
      `空の抜け ${res.level.label}${res.visKm == null ? '' : `・見通し 約${res.visKm >= config.haze.maxVisKm ? `${config.haze.maxVisKm}km+` : `${Math.round(res.visKm)}km`}`}${dusty ? '・黄砂' : ''}`,
      { tone: dusty ? 'warn' : res.level.key === 'high' ? 'good' : null },
    );
    $('.hz-fig').innerHTML = hazeFigureSvg({
      visKm: res.visKm,
      ridgesKm: config.haze.ridgesKm,
      dusty: res.dust != null && res.dust >= config.haze.dust[0],
      title: `遠くの山の見え方：空の抜け ${res.level.label}`,
    });
    $('.hz-reasons').innerHTML = res.factors
      .map(
        (fc) => `<li data-effect="${fc.effect ?? 'info'}"><span class="hz-eff">${EFFECT_WORD[fc.effect]}</span><span class="hz-reason"><b>${escapeHtml(fc.label)}</b><span class="hz-reason__value">${escapeHtml(fc.value)}</span><span class="hz-reason__text">${escapeHtml(fc.text)}</span></span></li>`,
      )
      .join('');

    // 1日の時間帯
    const day = dayRange(state.datetime, tz);
    const cols = calc.weather.indicesBetween(ad.times, day.start, new Date(day.end.getTime() - 1));
    const items = cols.map((i) => ({ time: ad.times[i], level: this.hazeAtIndex(ad, site.data, i, ctx)?.level.key ?? null }));
    $('.hz-day').innerHTML = hintStripSvg({
      from: day.start,
      to: day.end,
      rows: [{ label: '空の抜け', palette: 'chance', items }],
      lightSegments: this.lightFor(state, ctx),
      now: state.datetime,
      timeZone: tz,
      title: `${formatDate(day.start, tz, { year: false })}の空の抜け`,
    });

    this.renderOutlook(state, ctx, ad, site.data);
    $('.hz-fetched').textContent = `大気質は ${formatShortDateTime(ad.fetchedAt, tz)} に取得（値の格子点 ${ad.grid.lat?.toFixed?.(2) ?? '—'}, ${ad.grid.lon?.toFixed?.(2) ?? '—'}）。`;
  },

  // この先の日ごとに、昼間でいちばん澄む時刻
  renderOutlook(state, ctx, ad, siteData) {
    const { config, calc } = ctx;
    const tz = config.timeZone;
    const selected = dayRange(state.datetime, tz).start.getTime();
    const today = dayRange(new Date(), tz).start;
    const key = `${ad.url},${ad.fetchedAt.getTime()},${siteData?.fetchedAt?.getTime() ?? 0},${today.getTime()},${selected}`;
    if (this.cache.outlookKey === key) return;
    this.cache.outlookKey = key;
    const last = ad.times[ad.times.length - 1];
    const cells = [];
    for (let s = today; s < last && cells.length < 10; s = dayRange(new Date(s.getTime() + DAY * 1.5), tz).start) {
      const e = new Date(s.getTime() + DAY - 1);
      let best = null;
      for (const i of calc.weather.indicesBetween(ad.times, s, e)) {
        const h = zonedParts(ad.times[i], tz).hour;
        if (h < BEST_FROM_HOUR || h > BEST_TO_HOUR) continue;
        const r = this.hazeAtIndex(ad, siteData, i, ctx);
        if (r && (!best || r.points < best.r.points || (r.points === best.r.points && (r.visKm ?? 0) > (best.r.visKm ?? 0)))) best = { i, r };
      }
      cells.push({ start: s, best });
    }
    const head = cells
      .map((c) => {
        const p = zonedParts(c.start, tz);
        return `<th scope="col" class="${c.start.getTime() === selected ? 'is-sel' : ''}">${p.month}/${p.day}<small>${'日月火水木金土'[p.weekday]}</small></th>`;
      })
      .join('');
    const body = cells
      .map((c) => {
        const sel = c.start.getTime() === selected ? ' class="is-sel"' : '';
        if (!c.best) return `<td${sel}>—</td>`;
        const tt = ad.times[c.best.i];
        return `<td${sel}><button type="button" data-time="${tt.getTime()}" data-level="${c.best.r.level.key}" aria-label="${formatDate(c.start, tz, { year: false })} ${formatTime(tt, tz)}：${c.best.r.level.label}。その時刻に移る">${c.best.r.level.label}<small>${zonedParts(tt, tz).hour}時</small></button></td>`;
      })
      .join('');
    this.$('.hz-outlook').innerHTML = `<thead><tr>${head}</tr></thead><tbody><tr>${body}</tr></tbody>`;
  },
};
