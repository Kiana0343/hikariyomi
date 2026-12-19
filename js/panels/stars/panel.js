// 星空・天の川パネル：その夜の星の見え方（目安）と、天の川の中心が見える時間帯。
//
//   - 夜の空の図：空の暗さ（光の色帯）、天の川の中心と月の高さ、雲の量
//   - 暗い時間（天文薄明の終わり〜始まり）、月明かり、天の川の中心が見える時間帯（見えない時期は次に見え始める日）
//   - 星空の段階と根拠（表示中の時刻が夜ならその時刻、昼ならその夜でいちばん良い時刻）
//   - 1時間ごとの帯、この先の夜の一覧（押すとその時刻へ）
//   - 地図に天の川の中心の通り道と向き
//
// 天文は ctx.calc.stars（js/calc/stars.js）、雲は ctx.api.weather.hourly、図は js/ui/night-figure.js・hint-strip.js。
// 設定は js/config.js の stars。

import { icon } from '../../ui/icons.js';
import { nightFigureSvg } from '../../ui/night-figure.js';
import { hintStripSvg, timeAtClick } from '../../ui/hint-strip.js';
import { escapeHtml, azimuthName } from '../../ui/format.js';
import { createLoader } from '../../core/loader.js';
import { moreHtml, bullets, shortNotice } from '../../ui/more.js';
import { formatDate, formatTime, formatDuration, formatShortDateTime, zonedParts } from '../../core/time.js';

const STEPS = ['poor', 'fair', 'good', 'high'];
const EFFECT_WORD = { 2: '見やすい', 1: '見やすい', 0: '影響は小さい', '-1': 'やや不利', '-2': '見えにくい', null: '参考' };
const DAY = 86400000;
const HOUR = 3600000;

export default {
  id: 'stars',
  title: '星空・天の川（目安）',
  icon: 'stars',
  order: 18.8,
  css: true,
  requiresLocation: true,
  requiresCalc: true,

  mount(el, ctx) {
    const { config } = ctx;
    const lv = Object.fromEntries(config.stars.levels.map((l) => [l.key, l.label]));
    el.innerHTML = `
      <p class="st-status" role="status" hidden></p>
      <div class="st-main">
        <p class="st-when"></p>
        <div class="st-head">
          ${icon('stars', 22)}
          <span class="st-head__title">星空<small class="st-at"></small></span>
          <span class="st-meter" aria-hidden="true">${STEPS.map(() => '<i></i>').join('')}</span>
          <b class="st-level"></b>
        </div>
        <figure class="fig st-figwrap">
          <div class="st-fig" data-jump></div>
          <figcaption class="fig__legend">
            <span><i class="sw st-sw-gc"></i>天の川の中心</span>
            <span><i class="sw st-sw-moon"></i>月の高さ</span>
            <span><i class="sw st-sw-win"></i>天の川が見える時間</span>
            <span><i class="sw st-sw-cloud"></i>雲（濃いほど多い）</span>
          </figcaption>
        </figure>
        <dl class="st-facts">
          <div><dt>暗い時間</dt><dd class="st-dark"></dd></div>
          <div><dt>月</dt><dd class="st-moon"></dd></div>
          <div><dt>天の川の中心</dt><dd class="st-gc"></dd></div>
        </dl>
        <ul class="st-reasons"></ul>

        <h3 class="sub">1時間ごと</h3>
        <figure class="fig">
          <div class="st-hours" data-jump></div>
          <figcaption class="fig__legend">
            <span><i class="sw gl-fair"></i>${escapeHtml(lv.fair)}</span>
            <span><i class="sw gl-good"></i>${escapeHtml(lv.good)}</span>
            <span><i class="sw gl-high"></i>${escapeHtml(lv.high)}</span>
            <span>色なし：${escapeHtml(lv.poor)}・明るい時間</span>
          </figcaption>
        </figure>

        <h3 class="sub">この先の夜（いちばん良い時刻）</h3>
        <div class="st-outlook-wrap" tabindex="0" aria-label="この先の夜の一覧（横にスクロールできます）"><table class="st-outlook"></table></div>
        <p class="note st-outlook-note"></p>
      </div>
      <div class="st-foot">
        ${shortNotice(escapeHtml(config.hints.shortNotice))}
        <p class="note st-fetched"></p>
        ${moreHtml(
          `<h4>段階の決め方</h4>${bullets([
            '星がよく見えるのは、太陽が地平線の下 18° より深い<b>暗い時間</b>（天文薄明の終わり〜始まり）',
            '<b>月</b>が出ていると空が明るくなり、淡い星や天の川が見えにくい',
            '<b>天の川の中心</b>（いて座の方向）は、日本では春〜秋の夜、南の低い空に見える',
          ])}<h4>値について</h4>${bullets([
            '太陽・月・天の川の中心の位置は天文計算。雲は気象モデルの全雲量で、数日先まで',
            '<b>街明かりは入っていない</b>',
          ])}<h4>注意</h4>${bullets([escapeHtml(config.hints.notice)])}`,
          { title: 'くわしく（段階の決め方・注意）' },
        )}
        <p class="note">雲：<a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a>（<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>）</p>
      </div>`;

    this.$ = (sel) => el.querySelector(sel);
    this.cache = { planKey: null, plan: null, nextKey: null, next: null, outlookKey: null };
    const rerender = () => this.render(ctx.store.get(), ctx);
    this.wx = createLoader({ fetch: (loc, o) => ctx.api.weather.hourly(loc, o), maxAgeMin: config.weather.cacheMin, onChange: rerender });

    const jump = (e) => {
      const svg = e.currentTarget.querySelector('svg');
      const t = svg && timeAtClick(svg, e.clientX);
      if (t) ctx.store.set({ datetime: t, followNow: false });
    };
    this.$('.st-fig').addEventListener('click', jump);
    this.$('.st-hours').addEventListener('click', jump);
    this.$('.st-outlook').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-time]');
      if (btn) ctx.store.set({ datetime: new Date(Number(btn.dataset.time)), followNow: false });
    });
  },

  update(state, ctx) {
    this.render(state, ctx);
  },

  planFor(lat, lon, date, ctx, wx) {
    const { calc, config } = ctx;
    const night = calc.stars.nightRange(date, config);
    const k = `${lat},${lon},${night.start.getTime()},${wx?.fetchedAt?.getTime() ?? 0}`;
    if (this.cache.planKey !== k) {
      const plan = calc.stars.nightPlan(lat, lon, date, config, wx);
      for (const s of plan.samples) s.phase = calc.sun.lightPhaseAt(s.sunAlt, config).key;
      this.cache.plan = plan;
      this.cache.planKey = k;
    }
    return this.cache.plan;
  },

  render(state, ctx) {
    if (!state.location) return;
    const { config, calc } = ctx;
    const tz = config.timeZone;
    const $ = this.$;
    const status = $('.st-status');
    if (!calc.isReady()) {
      status.hidden = false;
      status.textContent = '天文計算の準備をしています…';
      $('.st-main').hidden = true;
      return;
    }
    const { lat, lon } = state.location;
    const d = config.weather.coordDigits;
    const wxSt = this.wx.ensure(`${lat.toFixed(d)},${lon.toFixed(d)}`, state.location);
    const wx = wxSt.data;
    const plan = this.planFor(lat, lon, state.datetime, ctx, wx);
    $('.st-main').hidden = false;
    status.hidden = !(wxSt.loading && !wx) && !(wxSt.error && !wx);
    status.classList.toggle('is-error', Boolean(wxSt.error && !wx));
    status.textContent = wx ? '' : wxSt.error ? `雲の計算値を取得できませんでした（${wxSt.error.message}）。月と暗さだけで見ています。` : '雲の計算値を取得しています…';

    // その夜
    const n0 = plan.night.start;
    $('.st-when').textContent = `${formatDate(n0, tz, { year: false })}の夜${plan.sunset && plan.sunrise ? `（日の入り ${formatTime(plan.sunset, tz)} → 日の出 ${formatTime(plan.sunrise, tz)}）` : ''}`;

    // 評価する時刻：表示中の時刻が夜（太陽が -12° より下）ならそこ、そうでなければその夜でいちばん良い時刻
    let at = null;
    if (state.datetime >= plan.from && state.datetime <= plan.to) {
      const s = calc.sun.sunPosition(lat, lon, state.datetime, config);
      const m = calc.moon.moonState(lat, lon, state.datetime, config);
      const k = wx ? calc.weather.nearestHourIndex(wx.times, state.datetime) : -1;
      const sky = calc.stars.skyAt({ sunAlt: s.altitudeGeometric, moonAlt: m.altitude, moonFraction: plan.moonFraction, cloud: k >= 0 ? wx.values.cloud_cover?.[k] : null }, config);
      if (sky) at = { time: state.datetime, sky, chosen: true };
    }
    if (!at) {
      for (const h of plan.hours) if (h.sky && (!at || h.sky.points > at.sky.points)) at = { time: h.time, sky: h.sky, chosen: false };
    }
    const head = $('.st-head');
    if (at) {
      head.dataset.level = at.sky.level.key;
      const step = STEPS.indexOf(at.sky.level.key);
      head.querySelectorAll('.st-meter i').forEach((i, n) => i.classList.toggle('is-on', n <= step));
      $('.st-level').textContent = at.sky.level.label;
      $('.st-at').textContent = `${at.chosen ? `${formatTime(at.time, tz)} の目安` : `この夜いちばん良いのは ${formatTime(at.time, tz)} ごろ`}${at.sky.cloudKnown ? '' : '（雲は入っていません）'}`;
      $('.st-reasons').innerHTML = at.sky.factors
        .map(
          (fc) => `<li data-effect="${fc.effect ?? 'info'}"><span class="st-eff">${EFFECT_WORD[fc.effect]}</span><span class="st-reason"><b>${escapeHtml(fc.label)}</b><span class="st-reason__value">${escapeHtml(fc.value)}</span><span class="st-reason__text">${escapeHtml(fc.text)}</span></span></li>`,
        )
        .join('');
    } else {
      head.dataset.level = 'poor';
      head.querySelectorAll('.st-meter i').forEach((i) => i.classList.remove('is-on'));
      $('.st-level').textContent = '—';
      $('.st-at').textContent = 'この夜は空が十分に暗くなりません';
      $('.st-reasons').innerHTML = '';
    }
    // 畳んだときの要点：星空の段階と時刻、天の川の中心が見える時間帯
    const gc = plan.gcWindows?.[0];
    ctx.setSummary?.(
      at
        ? `${at.sky.level.label}（${formatTime(at.time, tz)}${at.chosen ? '' : 'ごろ'}）${gc ? `・天の川 ${formatTime(gc.start, tz)}〜${formatTime(gc.end, tz)}` : ''}`
        : '空が十分に暗くなりません',
      { tone: at && (at.sky.level.key === 'high' || at.sky.level.key === 'good') ? 'good' : null },
    );

    // 夜の空の図
    const clouds = wx ? calc.weather.indicesBetween(wx.times, plan.from, plan.to).map((i) => ({ time: wx.times[i], cover: wx.values.cloud_cover?.[i] ?? null })) : null;
    $('.st-fig').innerHTML = nightFigureSvg({
      samples: plan.samples,
      clouds,
      gcWindows: plan.gcWindows,
      gcMinAlt: config.stars.gcMinAlt,
      moonFraction: plan.moonFraction,
      now: state.datetime,
      timeZone: tz,
      title: `${formatDate(n0, tz, { year: false })}の夜の空：天の川の中心と月の高さ`,
    });

    // 暗い時間・月・天の川
    $('.st-dark').textContent = plan.dusk && plan.dawn ? `${formatTime(plan.dusk, tz)}〜${formatTime(plan.dawn, tz)}（${formatDuration(plan.darkMin)}）` : '天文薄明が一晩中続き、真っ暗になりません';
    const moonParts = [`輝面比 ${Math.round(plan.moonFraction * 100)}%`];
    const ups = plan.moonUp.filter((u) => u.end > plan.from && u.start < plan.to);
    if (!ups.length) moonParts.push('夜の間は出ていない');
    else
      for (const u of ups) {
        const fromStart = u.start <= plan.samples[0].time;
        const toEnd = u.end >= plan.samples[plan.samples.length - 1].time;
        const a = fromStart ? '日の入り前から出ていて' : `${formatTime(u.start, tz)} に出て`;
        const b = toEnd ? '朝まで出ている' : `${formatTime(u.end, tz)} に沈む`;
        moonParts.push(fromStart && toEnd ? '一晩中出ている' : `${a} ${b}`);
      }
    moonParts.push(`月明かりの無い暗い時間 ${formatDuration(plan.moonlessDarkMin)}`);
    $('.st-moon').textContent = moonParts.join('・');
    $('.st-gc').textContent = this.gcText(plan, lat, lon, ctx);

    // 1時間ごと
    const lightSegs = [];
    for (const dd of [plan.from, plan.to]) {
      try {
        lightSegs.push(...calc.light.lightPhases(lat, lon, dd, config).segments);
      } catch {
        /* 光の帯は無くてもよい */
      }
    }
    // 天の川：その1時間（前後30分）のうち 15分以上見えていれば塗る
    const overlap = (t, g) => Math.min(g.end, t + HOUR / 2) - Math.max(g.start, t - HOUR / 2);
    const gcItems = plan.hours.map((h) => ({ time: h.time, level: plan.gcWindows.some((g) => overlap(h.time.getTime(), g) >= HOUR / 4) ? 'high' : null }));
    $('.st-hours').innerHTML = hintStripSvg({
      from: plan.from,
      to: plan.to,
      rows: [
        { label: '星空', palette: 'chance', items: plan.hours.map((h) => ({ time: h.time, level: h.sky?.level.key ?? null })) },
        { label: '天の川', palette: 'chance', items: gcItems },
      ],
      lightSegments: lightSegs,
      now: state.datetime,
      timeZone: tz,
      title: `${formatDate(n0, tz, { year: false })}の夜の星空`,
    });

    this.renderOutlook(state, ctx, wx);
    $('.st-fetched').textContent = wx ? `雲は ${formatShortDateTime(wx.fetchedAt, tz)} に取得。` : '';
    this.drawMap(state, ctx, plan);
  },

  gcText(plan, lat, lon, ctx) {
    const { config, calc } = ctx;
    const tz = config.timeZone;
    if (plan.gcWindows.length) {
      return plan.gcWindows
        .map((g) => `${formatTime(g.start, tz)}〜${formatTime(g.end, tz)}（${formatTime(g.peakTime, tz)} ごろ ${azimuthName(g.peakAz)}の空、高さ ${Math.round(g.peakAlt)}°）`)
        .join('、');
    }
    const maxAlt = 90 - Math.abs(lat - config.stars.galacticCenter.dec);
    if (maxAlt < config.stars.gcMinAlt) return `この場所では高さ ${config.stars.gcMinAlt}° まで昇りません`;
    const k = `${lat.toFixed(1)},${lon.toFixed(1)},${plan.night.start.getTime()}`;
    if (this.cache.nextKey !== k) {
      this.cache.next = calc.stars.nextGcNight(lat, lon, plan.night.start, config);
      this.cache.nextKey = k;
    }
    const nx = this.cache.next;
    if (!nx) return 'この夜は暗い時間に高く昇りません';
    const h = zonedParts(nx.start, tz).hour;
    const when = h < 12 ? '明け方' : '宵';
    return `この夜は暗い時間に高く昇りません。次に見え始めるのは ${formatDate(nx.night.start, tz, { year: true })}の夜ごろ（${when}の ${formatTime(nx.start, tz)} ごろから）`;
  },

  renderOutlook(state, ctx, wx) {
    const { config, calc } = ctx;
    const tz = config.timeZone;
    const { lat, lon } = state.location;
    const first = calc.stars.nightRange(new Date(), config).start;
    const selected = calc.stars.nightRange(state.datetime, config).start.getTime();
    const key = `${lat},${lon},${first.getTime()},${selected},${wx?.fetchedAt?.getTime() ?? 0}`;
    if (this.cache.outlookKey === key) return;
    this.cache.outlookKey = key;
    const cells = [];
    for (let i = 0; i < config.stars.outlookNights; i++) {
      const at = new Date(first.getTime() + i * DAY + 13 * HOUR); // その夜の 1時ごろ
      cells.push(calc.stars.nightSummary(lat, lon, at, config, wx));
    }
    const head = cells
      .map((c) => {
        const p = zonedParts(c.night.start, tz);
        const sel = c.night.start.getTime() === selected ? ' class="is-sel"' : '';
        return `<th scope="col"${sel}>${p.month}/${p.day}<small>${'日月火水木金土'[p.weekday]}</small></th>`;
      })
      .join('');
    const body = cells
      .map((c) => {
        const cls = [c.night.start.getTime() === selected ? 'is-sel' : '', c.cloudKnown ? '' : 'is-nocloud'].filter(Boolean).join(' ');
        if (!c.best) return `<td class="${cls}">—</td>`;
        const gc = c.gcMin > 0 ? `<small class="st-gcmark">天の川 ${formatDuration(c.gcMin)}</small>` : '';
        return `<td class="${cls}"><button type="button" data-time="${c.best.time.getTime()}" data-level="${c.best.sky.level.key}" aria-label="${formatDate(c.night.start, tz, { year: false })}の夜 ${formatTime(c.best.time, tz)}：${c.best.sky.level.label}${c.cloudKnown ? '' : '（雲は入っていない）'}。その時刻に移る">${c.best.sky.level.label}<small>${zonedParts(c.best.time, tz).hour}時・月${Math.round(c.moonFraction * 100)}%</small>${gc}</button></td>`;
      })
      .join('');
    this.$('.st-outlook').innerHTML = `<thead><tr>${head}</tr></thead><tbody><tr>${body}</tr></tbody>`;
    this.$('.st-outlook-note').textContent = cells.some((c) => !c.cloudKnown) ? '点線の日は雲の計算値がまだ無いので、月と暗さだけで見ています。' : '';
  },

  // 地図：天の川の中心の通り道（見える時間帯）と向き
  drawMap(state, ctx, plan) {
    const { config } = ctx;
    const tz = config.timeZone;
    if (!plan.gcWindows.length) {
      ctx.overlays.clear('stars');
      return;
    }
    const inWin = (t) => plan.gcWindows.some((g) => t >= g.start && t <= g.end);
    const path = plan.samples.filter((s) => inWin(s.time)).map((s) => ({ azimuth: s.gcAz, altitude: s.gcAlt }));
    const hours = plan.samples
      .filter((s) => inWin(s.time) && s.time.getTime() % HOUR === 0)
      .map((s) => ({ azimuth: s.gcAz, altitude: s.gcAlt, label: String(zonedParts(s.time, tz).hour) }));
    // 向き：表示中の時刻が見える時間帯ならその時刻、そうでなければいちばん高くなる時刻
    let ray = null;
    if (inWin(state.datetime)) {
      let best = plan.samples[0];
      for (const s of plan.samples) if (Math.abs(s.time - state.datetime) < Math.abs(best.time - state.datetime)) best = s;
      ray = { azimuth: best.gcAz, altitude: best.gcAlt, time: state.datetime };
    } else {
      const g = plan.gcWindows.reduce((a, b) => (b.peakAlt > a.peakAlt ? b : a));
      ray = { azimuth: g.peakAz, altitude: g.peakAlt, time: g.peakTime };
    }
    ctx.overlays.set('stars', {
      origin: state.location,
      items: [
        { type: 'sky-path', role: 'mw-path', points: path, key: 'path' },
        { type: 'sky-dots', role: 'mw-hour', points: hours, tone: 'mw', key: 'hours' },
        { type: 'ray', role: 'mw-ray', azimuth: ray.azimuth, label: `天の川の中心 ${formatTime(ray.time, tz)}`, tone: 'mw', labelGapPx: config.mapOverlay.label.gapPx, labelShiftPx: 0, key: 'ray' },
      ],
    });
  },

  unmount(ctx) {
    ctx?.overlays.clear('stars');
  },
};
