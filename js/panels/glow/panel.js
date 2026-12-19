// 朝焼け・夕焼けパネル：その日の朝焼け・夕焼けの「目安」と、その根拠。
//
//   - 朝焼け・夕焼け：期待度（4段階）、空を横から見た図、根拠（上空の雲・撮影地の低い雲・光の通り道・雨）
//   - この先の朝焼け・夕焼け：天気の値がある日までの一覧。押すとその日の日の出・日の入りへ
//
// 計算は ctx.calc.glow（js/calc/glow.js）、図は js/ui/glow-figure.js、天気は ctx.api.weather。
// 設定は js/config.js の glow（点数の表・段階・光の通り道の距離）と hints（注意書き）。
//
// これは気象モデルの計算値から決まった式で出した目安で、気象庁の予報ではありません（README「気象業務法への配慮」）。

import { icon } from '../../ui/icons.js';
import { glowFigureSvg } from '../../ui/glow-figure.js';
import { azimuthName, escapeHtml } from '../../ui/format.js';
import { createLoader } from '../../core/loader.js';
import { moreHtml, bullets, shortNotice } from '../../ui/more.js';
import { dayRange, formatTime, formatDate, formatShortDateTime, zonedParts } from '../../core/time.js';

const EVENTS = [
  { key: 'rise', title: '朝焼け', icon: 'sunrise', timeLabel: '日の出', dir: '日の出の方角', short: '朝' },
  { key: 'set', title: '夕焼け', icon: 'sunset', timeLabel: '日の入り', dir: '日の入りの方角', short: '夕' },
];
// 段階の並び（低い順）。メーターの目盛りの数になる
const STEPS = ['poor', 'fair', 'good', 'high'];
const EFFECT_WORD = { 2: '焼けやすい', 1: 'やや有利', 0: '影響は小さい', '-1': 'やや不利', '-2': '焼けにくい' };
const DAY = 86400000;

export default {
  id: 'glow',
  title: '朝焼け・夕焼け（目安）',
  icon: 'glow',
  order: 18,
  css: true,
  requiresLocation: true,
  requiresCalc: true, // 日の出・日の入りの時刻と方角を使う

  mount(el, ctx) {
    const { config } = ctx;
    el.innerHTML = `
      <p class="gl-status" role="status" hidden></p>
      <div class="gl-main" hidden>
        <div class="gl-events">
          ${EVENTS.map(
            (e) => `
          <section class="gl-event" data-event="${e.key}" aria-label="${e.title}">
            <button type="button" class="gl-event__head" data-jump="${e.key}">
              ${icon(e.icon, 20)}<span class="gl-event__title">${e.title}</span><span class="gl-event__time"></span>
            </button>
            <p class="note gl-event__ridge" hidden></p>
            <p class="gl-event__none" hidden></p>
            <div class="gl-event__body">
              <div class="gl-level">
                <span class="gl-meter" aria-hidden="true">${STEPS.map(() => '<i></i>').join('')}</span>
                <span class="gl-level__text"><small>期待度</small><b></b></span>
                <span class="gl-level__score"></span>
              </div>
              <figure class="fig gl-fig"></figure>
              <ul class="gl-reasons"></ul>
            </div>
          </section>`,
          ).join('')}
        </div>

        <h3 class="sub">この先の朝焼け・夕焼け</h3>
        <div class="gl-outlook-wrap" tabindex="0" aria-label="この先の朝焼け・夕焼けの一覧（横にスクロールできます）">
          <table class="gl-outlook"></table>
        </div>
        <p class="note gl-outlook-note"></p>
      </div>
      <div class="gl-foot">
        ${shortNotice(escapeHtml(config.hints.shortNotice))}
        ${moreHtml(
          `<h4>期待度の決め方</h4>${bullets([
            '日の出・日の入りにいちばん近い、毎正時の雲の量から計算',
            '焼けるのは主に<b>中層・高層の雲</b>。地平線の下の太陽が下から照らす',
            '上空の雲がほどよくあり、撮影地の<b>低い雲が少なく</b>、太陽の方角の地平線近く（<b>光の通り道</b>）が晴れているほど高い',
            '見ごろは、朝焼けは日の出の前、夕焼けは日の入りの後の <b>10〜30 分</b>ごろ',
            '日ごとの一覧の光の通り道は、どの日も表示中の日の方角で見ている（方角は1日に1°ほどしか変わらない）',
          ])}<p class="note gl-path"></p><h4>注意</h4>${bullets([escapeHtml(config.hints.notice)])}`,
          { title: 'くわしく（期待度の決め方・注意）' },
        )}
        <p class="note">
          <a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a>
          （<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>）・
          空気の濁り：Contains modified <a href="https://atmosphere.copernicus.eu/" target="_blank" rel="noopener">Copernicus Atmosphere Monitoring Service</a> Information ${new Date().getFullYear()}
        </p>
      </div>`;

    this.$ = (sel) => el.querySelector(sel);
    this.$$ = (sel) => el.querySelectorAll(sel);
    this.cache = { sunKey: null, sun: null, outlookKey: null };
    const rerender = () => this.render(ctx.store.get(), ctx);
    // 撮影地の天気（天気パネルと同じ問い合わせなので、通信は1回で済む）
    this.site = createLoader({
      fetch: (loc, opts) => ctx.api.weather.hourly(loc, opts),
      maxAgeMin: config.weather.cacheMin,
      onChange: rerender,
    });
    // 大気質（空気の濁り。取れなくても朝焼け・夕焼けは出す）
    this.air = createLoader({
      fetch: (loc, opts) => ctx.api.air.hourly(loc, opts),
      maxAgeMin: config.air.cacheMin,
      onChange: rerender,
    });
    // 光の通り道の雲
    this.path = createLoader({
      fetch: (points, opts) => ctx.api.weather.pathClouds(points, opts),
      maxAgeMin: config.weather.cacheMin,
      onChange: rerender,
    });

    // 見出し・一覧を押す → その日の出・日の入りの時刻へ
    el.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-time]');
      if (btn) ctx.store.set({ datetime: new Date(Number(btn.dataset.time)), followNow: false });
    });
  },

  update(state, ctx) {
    this.render(state, ctx);
  },

  // 表示中の日の太陽（日の出・日の入りの時刻と方角）。同じ地点・日付のうちは使い回す
  sunFor(lat, lon, date, ctx) {
    const k = `${lat},${lon},${formatDate(date, ctx.config.timeZone)}`;
    if (this.cache.sunKey !== k) {
      this.cache.sunKey = k;
      this.cache.sun = ctx.calc.sun.sunDay(lat, lon, date, ctx.config);
    }
    return this.cache.sun;
  },

  render(state, ctx) {
    if (!state.location) return;
    const { config, calc } = ctx;
    const tz = config.timeZone;
    const $ = this.$;
    const { lat, lon } = state.location;
    const d = config.weather.coordDigits;
    const siteKey = `${lat.toFixed(d)},${lon.toFixed(d)}`;
    const site = this.site.ensure(siteKey, state.location);

    const sun = this.sunFor(lat, lon, state.datetime, ctx);
    const points = calc.glow.pathPoints(lat, lon, { rise: sun.rise?.azimuth, set: sun.set?.azimuth }, config);
    const pathKey = points.length ? points.map((p) => `${p.lat},${p.lon}`).join(';') : null;
    const path = this.path.ensure(pathKey, points);
    const pathPoints = path.data?.points ?? null;
    const airData = this.air.ensure(siteKey, state.location).data;

    // 取得の状態
    const status = $('.gl-status');
    const main = $('.gl-main');
    if (!site.data) {
      main.hidden = true;
      status.hidden = false;
      status.classList.toggle('is-error', Boolean(site.error && !site.loading));
      status.textContent = site.loading || !site.error ? '雲の計算値を取得しています…' : site.error.message;
      ctx.setSummary?.(site.loading || !site.error ? '取得しています…' : '取得できませんでした');
      $('.gl-path').textContent = '';
      return;
    }
    status.hidden = true;
    main.hidden = false;

    // 山の影（山の稜線パネルで計算済みのときだけ）：稜線から日が出る・稜線に隠れる時刻
    const shade = calc.horizon.shadeFor(state, config);

    // 朝焼け・夕焼け
    const summary = []; // 畳んだときの要点
    let good = false;
    for (const ev of EVENTS) {
      const sec = this.$(`.gl-event[data-event="${ev.key}"]`);
      const at = sun[ev.key];
      const head = sec.querySelector('.gl-event__head');
      const ridge = sec.querySelector('.gl-event__ridge');
      const diff = shade?.[`${ev.key}DiffMin`];
      const actual = shade?.[ev.key];
      if (actual && diff != null && Math.abs(Math.round(diff)) >= 1) {
        const m = Math.abs(Math.round(diff));
        ridge.hidden = false;
        ridge.textContent =
          ev.key === 'rise'
            ? `まわりの山に隠れるため、稜線から日が出るのは ${formatTime(actual.time, tz)}（暦より${m}分${diff > 0 ? '遅い' : '早い'}）。手前の景色に日が当たるのはそれからですが、空の雲は暦の日の出の前から下から照らされます。`
            : `まわりの山に隠れるため、地点が影に入るのは ${formatTime(actual.time, tz)}（暦より${m}分${diff > 0 ? '遅い' : '早い'}）。空の雲は、暦の日の入りの後もしばらく照らされます。`;
      } else ridge.hidden = true;
      const none = sec.querySelector('.gl-event__none');
      const body = sec.querySelector('.gl-event__body');
      if (at) head.dataset.time = String(at.time.getTime());
      else delete head.dataset.time;
      const res = at ? calc.glow.glowForEvent(site.data, pathPoints, ev.key, at.time, config, airData) : null;
      sec.querySelector('.gl-event__time').textContent = at
        ? `${ev.timeLabel} ${formatTime(at.time, tz)}${res ? `（${zonedParts(res.hourTime, tz).hour}時の計算値）` : ''}`
        : `${ev.timeLabel}なし`;
      if (!res) {
        none.hidden = false;
        body.hidden = true;
        none.textContent = at ? 'この日の雲の計算値はありません（値があるのは昨日から10日ほど先まで）。' : '';
        sec.dataset.level = '';
        summary.push(`${ev.title} —`);
        continue;
      }
      none.hidden = true;
      body.hidden = false;
      sec.dataset.level = res.level.key;
      summary.push(`${ev.title} ${res.level.label}`);
      if (res.level.key === 'high' || res.level.key === 'good') good = true;
      const step = STEPS.indexOf(res.level.key);
      sec.querySelectorAll('.gl-meter i').forEach((i, n) => i.classList.toggle('is-on', n <= step));
      sec.querySelector('.gl-level__text b').textContent = res.level.label;
      sec.querySelector('.gl-level__score').textContent = `目安 ${Math.round(res.score)} / 100`;
      const dirLabel = `${azimuthName(at.azimuth)}（${ev.dir}）`;
      sec.querySelector('.gl-fig').innerHTML = glowFigureSvg({
        result: res,
        event: ev.key,
        directionLabel: dirLabel,
        midWeight: config.glow.pathMidWeight,
        title: `${ev.title}の図：期待度 ${res.level.label}`,
      });
      sec.querySelector('.gl-reasons').innerHTML = res.factors
        .map(
          (fc) => `<li data-effect="${fc.effect}">
            <span class="gl-eff">${EFFECT_WORD[fc.effect]}</span>
            <span class="gl-reason"><b>${escapeHtml(fc.label)}</b><span class="gl-reason__value">${escapeHtml(fc.value)}</span><span class="gl-reason__text">${escapeHtml(fc.text)}</span></span>
          </li>`,
        )
        .join('');
    }

    ctx.setSummary?.(summary.join('・'), { tone: good ? 'good' : null });

    this.renderOutlook(state, ctx, site.data, pathPoints, pathKey, airData);

    // 光の通り道の説明
    const pathEl = $('.gl-path');
    if (path.loading) pathEl.textContent = '光の通り道（太陽の方角の雲）を取得しています…';
    else if (path.error) pathEl.textContent = `光の通り道の雲を取得できませんでした（${path.error.message}）。光の通り道を入れずに計算しています。`;
    else if (pathPoints) {
      const byEv = EVENTS.map((ev) => {
        const ps = pathPoints.filter((p) => p.event === ev.key);
        if (!ps.length) return '';
        return `${ev.timeLabel}の方角 ${Math.round(ps[0].azimuth)}°（${ps.map((p) => `${p.km}km 先 ${p.lat.toFixed(2)}, ${p.lon.toFixed(2)}`).join('／')}）`;
      }).filter(Boolean);
      pathEl.textContent = `光の通り道として雲を見た地点：${byEv.join('、')}。気象庁モデルの計算値、${formatShortDateTime(path.data.fetchedAt, tz)} に取得。`;
    } else pathEl.textContent = '';
  },

  // ===== この先の朝焼け・夕焼け =====
  renderOutlook(state, ctx, siteData, pathPoints, pathKey, airData) {
    const { config, calc } = ctx;
    const tz = config.timeZone;
    const { lat, lon } = state.location;
    const selected = dayRange(state.datetime, tz).start.getTime();
    const today = dayRange(new Date(), tz).start;
    const cov = calc.weather.coverage(siteData);
    const key = `${lat},${lon},${siteData.fetchedAt?.getTime()},${pathKey},${Boolean(pathPoints)},${airData?.fetchedAt?.getTime() ?? 0},${today.getTime()},${selected}`;
    if (this.cache.outlookKey === key) return;
    this.cache.outlookKey = key;

    const table = this.$('.gl-outlook');
    if (!cov) {
      table.innerHTML = '';
      return;
    }
    const days = [];
    for (let t = today; t < cov.to && days.length < 16; t = dayRange(new Date(t.getTime() + DAY * 1.5), tz).start) {
      const sun = calc.sun.sunDay(lat, lon, new Date(t.getTime() + DAY / 2), config);
      const cells = {};
      for (const ev of EVENTS) {
        const at = sun[ev.key];
        cells[ev.key] = at ? { time: at.time, res: calc.glow.glowForEvent(siteData, pathPoints, ev.key, at.time, config, airData) } : null;
      }
      days.push({ start: t, cells });
    }
    const head = days
      .map((dd) => {
        const p = zonedParts(dd.start, tz);
        const wd = '日月火水木金土'[p.weekday];
        return `<th scope="col" class="${dd.start.getTime() === selected ? 'is-sel' : ''}${p.weekday === 0 ? ' is-sun' : p.weekday === 6 ? ' is-sat' : ''}">${p.month}/${p.day}<small>${wd}</small></th>`;
      })
      .join('');
    const row = (ev) =>
      `<tr><th scope="row">${icon(ev.icon, 16)}<span>${ev.short}</span></th>${days
        .map((dd) => {
          const c = dd.cells[ev.key];
          const sel = dd.start.getTime() === selected ? ' is-sel' : '';
          if (!c?.res) return `<td class="gl-cell${sel}"><span class="gl-cell__none">—</span></td>`;
          return `<td class="gl-cell${sel}"><button type="button" data-time="${c.time.getTime()}" data-level="${c.res.level.key}" aria-label="${formatDate(dd.start, tz, { year: false })}の${ev.title}：${c.res.level.label}。${formatTime(c.time, tz)}に移る">${c.res.level.label}</button></td>`;
        })
        .join('')}</tr>`;
    table.innerHTML = `<thead><tr><th class="gl-corner"></th>${head}</tr></thead><tbody>${EVENTS.map(row).join('')}</tbody>`;

    // 表示中の日が見えるようにスクロール
    const wrap = this.$('.gl-outlook-wrap');
    const th = table.querySelector('thead th.is-sel');
    if (th) wrap.scrollLeft = Math.max(0, th.offsetLeft - wrap.clientWidth / 2 + th.offsetWidth / 2);

    this.$('.gl-outlook-note').textContent = pathPoints
      ? '押すと、その日の日の出・日の入りに移ります。'
      : '押すと、その日の日の出・日の入りに移ります。光の通り道の雲は入っていません。';
  },
};
