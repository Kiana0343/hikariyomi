// 海辺（潮位・波）パネル：海辺の地点で、潮の満ち引きと波を見る。
//
//   - 表示中の時刻：潮位（平均海面から）と上げ潮・下げ潮、次の満潮・干潮、潮名（旧暦の日付から）
//   - 波：高さと呼び方（WMO の海面状態の区分）、周期・来る向き（小さなコンパスの図）、風浪とうねりの内訳、海面水温
//   - 1日の図：潮位の曲線（満潮・干潮の時刻）、波の高さの棒と向きの矢印、光の色帯（押すとその時刻へ）
//   - けあらし・水鏡の目安（0.19.0〜。./scene-section.js）：けあらしの出やすさ、水鏡の時間帯、1日の帯
//   - この先の日ごとの潮名・満潮・干潮・波のいちばん高い値・水鏡の時間帯（押すとその時刻へ）
//   - 地点から海の格子点が遠い（config.marine.maxGridKm より遠い）ときは「海から離れた地点」とだけ出す
//
// 通信は ctx.api.marine（Open-Meteo Marine）、計算は ctx.calc.marine（js/calc/marine.js）、図は js/ui/marine-figure.js。
// 設定は js/config.js の marine。

import { icon } from '../../ui/icons.js';
import { marineDaySvg, waveDirSvg } from '../../ui/marine-figure.js';
import { timeAtClick } from '../../ui/hint-strip.js';
import { escapeHtml, azimuthName } from '../../ui/format.js';
import { createLoader } from '../../core/loader.js';
import { moreHtml, bullets, shortNotice } from '../../ui/more.js';
import { createSceneSection, sceneMore, GRADE } from './scene-section.js';
import { dayRange, formatDate, formatTime, formatShortDateTime, zonedParts } from '../../core/time.js';

const DAY = 86400000;
const TREND = { rising: '上げ潮', falling: '下げ潮', slack: '潮止まり' };
const TREND_MARK = { rising: '↑', falling: '↓', slack: '→' };
const DAYTIME = [6, 18]; // この先の一覧の「波のいちばん高い値」を探す時間帯

const m2 = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}m`;
const m1 = (v) => `${v.toFixed(1)}m`;
const cm = (v) => `${Math.round(Math.abs(v) * 100)}cm`;

export default {
  id: 'marine',
  title: '海辺（潮・波・けあらし・水鏡）',
  icon: 'wave',
  order: 18.95,
  css: true,
  requiresLocation: true,
  usesCalc: true, // 潮名と光の色帯だけ、天文ライブラリの読み込みを待つ

  mount(el, ctx) {
    const { config } = ctx;
    el.innerHTML = `
      <p class="mr-status" role="status" hidden></p>
      <div class="mr-main" hidden>
        <p class="mr-when"></p>
        <div class="mr-tide">
          <div class="mr-tide__head">
            ${icon('wave', 22)}
            <span class="mr-tide__title">潮位<small>平均海面から</small></span>
            <b class="mr-tide__value"></b>
            <span class="mr-trend"></span>
          </div>
          <p class="mr-tide__sub"><span class="mr-tidename"></span><span class="mr-next"></span></p>
        </div>
        <div class="mr-wave">
          <div class="mr-wave__dial"></div>
          <div class="mr-wave__text">
            <p class="mr-wave__main"></p>
            <p class="mr-wave__detail"></p>
            <p class="mr-wave__parts"></p>
          </div>
        </div>

        <h3 class="sub">1日の潮位と波</h3>
        <figure class="fig">
          <div class="mr-day" data-jump></div>
          <figcaption class="fig__legend">
            <span><i class="mr-sw-mark is-high"></i>満潮</span>
            <span><i class="mr-sw-mark is-low"></i>干潮</span>
            <span><i class="mr-sw-msl"></i>平均海面（0m）</span>
            <span><i class="sw mr-sw-wave"></i>波の高さ（濃いほど高い）</span>
            <span><i class="sw mr-sw-wave3"></i>${config.marine.waveLevels.filter((l) => l.tone < 3).at(-1).max}m より高い波</span>
            <span>矢印：波が進む向き（上が北）</span>
          </figcaption>
        </figure>
        <ul class="mr-extremes"></ul>

        <div class="ms-slot"></div>

        <h3 class="sub">この先の潮と波</h3>
        <div class="mr-outlook-wrap" tabindex="0" aria-label="この先の潮と波の一覧（横にスクロールできます）"><table class="mr-outlook"></table></div>
      </div>
      <div class="mr-foot">
        <div class="mr-explain" hidden>
        ${shortNotice(escapeHtml(config.marine.shortNotice))}
        ${moreHtml(
          `<h4>潮位</h4>${bullets([
            '海面の高さの計算値で、<b>平均海面</b>からの高さ。気圧などのゆっくりした変化も入っている',
            '潮位表の数字（大潮の平均的な干潮面が 0）とは基準が違う。高さより<b>満潮・干潮の時刻</b>と<b>潮位の差</b>を目安に',
            '満潮・干潮の時刻は、1時間ごとの計算値から求めたおおよその時刻',
            '潮名は旧暦の日付による呼び方（大潮：旧暦1〜3・14〜17・30日、長潮：10・25日、若潮：11・26日、ほかに中潮・小潮）',
          ])}<h4>波</h4>${bullets([
            '波の高さは<b>有義波高</b>（高いほうから3分の1の平均）。ときどき2倍近い波が来る',
            '呼び方は WMO（世界気象機関）の海面状態の区分',
            '<b>うねり</b>は遠くの台風や低気圧から来る波。風が弱くても磯や堤防に大きな波が打ち寄せることがある',
          ])}<h4>けあらしの決め方</h4>${bullets(sceneMore(config).kearashi)}<h4>水鏡の決め方</h4>${bullets(sceneMore(config).mirror)}<h4>注意</h4>${bullets([escapeHtml(config.marine.notice)])}
          <p class="note">${config.marine.officialLinks.map((l) => `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener">${escapeHtml(l.label)}</a>`).join('　')}</p>`,
          { title: 'くわしく（潮位・波・けあらし・水鏡の見かた）' },
        )}
        </div>
        <p class="note mr-fetched"></p>
        <p class="note">
          潮位・波・海面水温：Generated using E.U. <a href="https://marine.copernicus.eu/" target="_blank" rel="noopener">Copernicus Marine Service</a> Information
          （<a href="https://doi.org/10.48670/moi-00016" target="_blank" rel="noopener">doi.org/10.48670/moi-00016</a>・<a href="https://doi.org/10.48670/moi-00017" target="_blank" rel="noopener">moi-00017</a>）ほか・
          <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a>
          （<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>）
        </p>
      </div>`;

    this.$ = (sel) => el.querySelector(sel);
    this.cache = { lightKey: null, light: null, extKey: null, ext: [], outlookKey: null };
    const rerender = () => this.render(ctx.store.get(), ctx);
    this.sea = createLoader({ fetch: (loc, o) => ctx.api.marine.hourly(loc, o), maxAgeMin: config.marine.cacheMin, onChange: rerender });
    this.scene = createSceneSection();
    this.scene.mount(this.$('.ms-slot'), ctx);
    this.scene.onData = rerender;

    const jump = (t) => ctx.store.set({ datetime: t, followNow: false });
    this.$('.mr-day').addEventListener('click', (e) => {
      const svg = e.currentTarget.querySelector('svg');
      const t = svg && timeAtClick(svg, e.clientX, 10);
      if (t) jump(t);
    });
    for (const sel of ['.mr-extremes', '.mr-outlook']) {
      this.$(sel).addEventListener('click', (e) => {
        const btn = e.target.closest('[data-time]');
        if (btn) jump(new Date(Number(btn.dataset.time)));
      });
    }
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

  // 満潮・干潮（取得したデータごとに1回だけ計算）
  extremesOf(data, ctx) {
    const k = `${data.url},${data.fetchedAt.getTime()}`;
    if (this.cache.extKey !== k) {
      this.cache.ext = ctx.calc.marine.tideExtremes(data.times, data.values.sea_level_height_msl, ctx.config);
      this.cache.extKey = k;
    }
    return this.cache.ext;
  },

  tideNameOf(date, ctx) {
    if (!ctx.calc.isReady()) return null;
    try {
      return ctx.calc.marine.tideName(date, ctx.config);
    } catch {
      return null;
    }
  },

  // summary … 畳んだときの見出しの下に出す短い文（js/core/panel-registry.js の setSummary）
  showStatus(ctx, text, summary, isError = false) {
    ctx.setSummary?.(summary);
    const status = this.$('.mr-status');
    this.$('.mr-main').hidden = true;
    this.$('.mr-explain').hidden = true; // 値を出していないときは、説明を畳んでパネルを短くする
    status.hidden = false;
    status.classList.toggle('is-error', isError);
    status.textContent = text;
  },

  render(state, ctx) {
    if (!state.location) return;
    const { config, calc } = ctx;
    const tz = config.timeZone;
    const $ = this.$;
    const { lat, lon } = state.location;
    const d = config.weather.coordDigits;
    const key = `${lat.toFixed(d)},${lon.toFixed(d)}`;
    const st = this.sea.ensure(key, state.location);
    const data = st.data;

    if (!data) {
      $('.mr-fetched').textContent = '';
      if (st.loading || !st.error) this.showStatus(ctx, '海の計算値を取得しています…', '取得しています…');
      else this.showStatus(ctx, `海の計算値を取得できませんでした。${st.error.message}`, '取得できませんでした', true);
      return;
    }
    const v = data.values;
    const has = (name) => v[name]?.some((x) => x != null);
    const distKm = calc.marine.gridDistanceKm(state.location, data.grid);
    $('.mr-fetched').textContent = `海の計算値は ${formatShortDateTime(data.fetchedAt, tz)} に取得（値の格子点 ${data.grid ? `${data.grid.lat.toFixed(2)}, ${data.grid.lon.toFixed(2)}` : '—'}${distKm != null ? `、地点から約 ${distKm < 1 ? '1km 未満' : `${Math.round(distKm)}km`}` : ''}${data.searched ? '。いちばん近い海の格子に潮位が無かったため、まわりの格子点を探して使っています' : ''}）。`;
    if ((!has('sea_level_height_msl') && !has('wave_height')) || (distKm != null && distKm > config.marine.maxGridKm)) {
      const far = distKm != null && distKm > config.marine.maxGridKm;
      this.showStatus(
        ctx,
        far
          ? `海から離れた地点です（いちばん近い海の格子点まで約 ${Math.round(distKm)}km）。海辺の地点を選ぶと、潮位と波を表示します。`
          : 'この地点の近くには、海の計算値がありません。海辺の地点を選ぶと、潮位と波を表示します。',
        far ? '海から離れた地点' : '海の計算値はありません',
      );
      return;
    }
    const idx = calc.weather.nearestHourIndex(data.times, state.datetime);
    if (idx < 0) {
      this.showStatus(ctx, `この日時の海の計算値はありません（値があるのは昨日から${config.marine.forecastDays - 1}日先ごろまで）。`, 'この日時の計算値はありません');
      return;
    }
    $('.mr-status').hidden = true;
    $('.mr-main').hidden = false;
    $('.mr-explain').hidden = false;

    const ext = this.extremesOf(data, ctx);
    const levels = v.sea_level_height_msl;
    const now = state.datetime;

    // ---- 潮位（表示中の時刻。潮位は時刻へ直線でつないだ値）
    const t = data.times[idx];
    const otherDay = formatDate(t, tz) !== formatDate(now, tz);
    $('.mr-when').textContent = `${otherDay ? `${formatDate(t, tz, { year: false })} ` : ''}${formatTime(now, tz)} の計算値から`;
    const level = calc.marine.valueAt(data.times, levels, now, { smooth: true });
    const trend = calc.marine.tideTrend(data.times, levels, now);
    const tideBox = $('.mr-tide');
    tideBox.hidden = false;
    if (level == null) {
      $('.mr-tide__value').textContent = '—';
      $('.mr-trend').textContent = '';
      $('.mr-trend').dataset.kind = '';
    } else {
      $('.mr-tide__value').textContent = m2(level);
      $('.mr-trend').dataset.kind = trend?.kind ?? '';
      $('.mr-trend').textContent = trend ? `${TREND_MARK[trend.kind]} ${TREND[trend.kind]}${trend.kind === 'slack' ? '' : `（1時間に ${cm(trend.rateM)}）`}` : '';
    }
    const tn = this.tideNameOf(now, ctx);
    $('.mr-tidename').innerHTML = tn?.name ? `<b class="mr-badge" data-name="${tn.name}">${tn.name}</b><small>旧暦${tn.lunarDay}日</small>` : '';
    const next = calc.marine.nextExtreme(ext, now);
    $('.mr-next').textContent = next
      ? `次の${next.kind === 'high' ? '満潮' : '干潮'} ${sameDayText(next.time, now, tz)}${formatTime(next.time, tz)}（${m2(next.height)}）`
      : has('sea_level_height_msl') ? '' : '潮位の計算値はありません';

    // ---- 波
    const H = (name) => calc.marine.valueAt(data.times, v[name], now) ?? v[name]?.[idx] ?? null;
    const wh = v.wave_height[idx];
    const wd = v.wave_direction[idx];
    const wp = v.wave_period[idx];
    const sh = v.swell_wave_height[idx];
    const sd = v.swell_wave_direction[idx];
    const sp = v.swell_wave_period[idx];
    const ww = v.wind_wave_height[idx];
    const sst = H('sea_surface_temperature');
    const wl = calc.marine.waveLevel(wh, config);
    $('.mr-wave__dial').innerHTML = wd != null ? waveDirSvg({ fromDeg: wd, swellFromDeg: sh != null && sh >= 0.1 ? sd : null, title: `波の来る向き：${azimuthName(wd)}から` }) : '';
    $('.mr-wave').dataset.tone = wl ? String(wl.tone) : '';
    $('.mr-wave__main').innerHTML = wh == null
      ? '波の計算値はありません'
      : `<span>波の高さ</span> <b>${m1(wh)}</b> <span class="mr-wave__level">${escapeHtml(wl.label)}</span>`;
    $('.mr-wave__detail').textContent = wh == null ? '' : [wp != null ? `周期 ${Math.round(wp)}秒` : null, wd != null ? `${azimuthName(wd)}から` : null, sst != null ? `海面水温 ${sst.toFixed(1)}℃` : null].filter(Boolean).join('・');
    const parts = [];
    if (ww != null) parts.push(`風浪 ${m1(ww)}`);
    if (sh != null) parts.push(`うねり ${m1(sh)}${sh >= 0.1 && sd != null ? `（${azimuthName(sd)}から${sp != null ? `・${Math.round(sp)}秒` : ''}）` : ''}`);
    $('.mr-wave__parts').textContent = parts.join('　');

    // ---- けあらし・水鏡（./scene-section.js）。要点に足す文が返る
    const sceneSummary = this.scene.render(state, ctx, { data, ext, light: this.lightFor(state, ctx) });

    // 畳んだときの要点：上げ潮・下げ潮と次の満潮・干潮、潮名、波の高さ（波がやや高い以上は注意の色）、けあらし・水鏡（見込みがあるときだけ）
    ctx.setSummary?.(
      [
        trend && level != null ? TREND[trend.kind] : null,
        next ? `次の${next.kind === 'high' ? '満潮' : '干潮'} ${sameDayText(next.time, now, tz)}${formatTime(next.time, tz)}` : null,
        tn?.name ?? null,
        wh != null ? `波 ${m1(wh)}` : null,
        ...sceneSummary,
      ].filter(Boolean).join('・') || null,
      { tone: wl?.tone === 3 ? 'warn' : null },
    );

    // ---- 1日の図
    const day = dayRange(now, tz);
    const dayIdx = calc.weather.indicesBetween(data.times, day.start, new Date(day.end.getTime() - 1));
    const dayMax = Math.max(0, ...dayIdx.map((i) => v.wave_height[i] ?? 0));
    const waveMaxM = Math.max(config.marine.waveChartMinM, Math.ceil(dayMax * 2) / 2);
    $('.mr-day').innerHTML = marineDaySvg({
      from: day.start,
      to: day.end,
      times: data.times,
      levels,
      extremes: ext,
      waves: v.wave_height,
      waveDirs: v.wave_direction,
      waveTone: (h) => calc.marine.waveLevel(h, config)?.tone ?? 0,
      waveMaxM,
      lightSegments: this.lightFor(state, ctx),
      now,
      timeZone: tz,
      title: `${formatDate(day.start, tz, { year: false })}の潮位と波`,
    });
    const inDay = ext.filter((e) => e.time >= day.start && e.time < day.end);
    $('.mr-extremes').innerHTML = inDay
      .map(
        (e) => `<li><button type="button" data-time="${e.time.getTime()}" data-kind="${e.kind}" aria-label="${e.kind === 'high' ? '満潮' : '干潮'} ${formatTime(e.time, tz)}。その時刻に移る">${icon(e.kind === 'high' ? 'tideHigh' : 'tideLow', 16)}<span>${e.kind === 'high' ? '満潮' : '干潮'}</span><b>${formatTime(e.time, tz)}</b><small>${m2(e.height)}</small></button></li>`,
      )
      .join('');
    if (inDay.length >= 2) {
      const hs = inDay.map((e) => e.height);
      $('.mr-extremes').insertAdjacentHTML('beforeend', `<li class="mr-range">この日の潮位の差 約 ${cm(Math.max(...hs) - Math.min(...hs))}</li>`);
    }

    this.renderOutlook(state, ctx, data, ext);
  },

  // この先の日ごとの潮名・満潮・干潮・波のいちばん高い値
  renderOutlook(state, ctx, data, ext) {
    const { config, calc } = ctx;
    const tz = config.timeZone;
    const selected = dayRange(state.datetime, tz).start.getTime();
    const today = dayRange(new Date(), tz).start;
    const chances = this.scene.chancesFor(state, ctx, data, ext);
    const key = `${data.url},${data.fetchedAt.getTime()},${today.getTime()},${selected},${calc.isReady()},${chances.length},${this.scene.cache.cKey}`;
    if (this.cache.outlookKey === key) return;
    this.cache.outlookKey = key;
    const last = data.times[data.times.length - 1];
    const cells = [];
    for (let s = today; s < last && cells.length < config.marine.outlookDays; s = dayRange(new Date(s.getTime() + DAY * 1.5), tz).start) {
      const e = new Date(s.getTime() + DAY);
      let wave = null;
      for (const i of calc.weather.indicesBetween(data.times, s, new Date(e.getTime() - 1))) {
        const h = zonedParts(data.times[i], tz).hour;
        const wh = data.values.wave_height[i];
        if (h < DAYTIME[0] || h > DAYTIME[1] || wh == null) continue;
        if (!wave || wh > wave.h) wave = { h: wh, i };
      }
      cells.push({
        start: s,
        name: this.tideNameOf(new Date(s.getTime() + DAY / 2), ctx),
        highs: ext.filter((x) => x.kind === 'high' && x.time >= s && x.time < e),
        lows: ext.filter((x) => x.kind === 'low' && x.time >= s && x.time < e),
        wave,
        mirror: chances.filter((x) => x.sunTime >= s && x.sunTime < e),
      });
    }
    const sel = (c) => (c.start.getTime() === selected ? ' class="is-sel"' : '');
    const times = (list) =>
      list.length
        ? list.map((x) => `<button type="button" data-time="${x.time.getTime()}" data-kind="${x.kind}">${formatTime(x.time, tz)}</button>`).join('')
        : '—';
    const head = cells
      .map((c) => {
        const p = zonedParts(c.start, tz);
        return `<th scope="col"${sel(c)}>${p.month}/${p.day}<small>${'日月火水木金土'[p.weekday]}</small></th>`;
      })
      .join('');
    const row = (label, fn) => `<tr><th scope="row">${label}</th>${cells.map((c) => `<td${sel(c)}>${fn(c)}</td>`).join('')}</tr>`;
    this.$('.mr-outlook').innerHTML = `<thead><tr><th></th>${head}</tr></thead><tbody>
      ${row('潮', (c) => (c.name?.name ? `<span class="mr-badge" data-name="${c.name.name}">${c.name.name}</span>` : '—'))}
      ${row('満潮', (c) => times(c.highs))}
      ${row('干潮', (c) => times(c.lows))}
      ${row('水鏡<small>朝・夕</small>', (c) => (c.mirror.length ? c.mirror.map((x) => `<button type="button" data-time="${x.sunTime.getTime()}" data-grade="${x.grade}">${GRADE[x.grade].mark}${x.kind === 'morning' ? '朝' : '夕'}</button>`).join('') : '—'))}
      ${row('波<small>6〜18時の最大</small>', (c) => (c.wave ? `<span class="mr-owave" data-tone="${calc.marine.waveLevel(c.wave.h, config).tone}">${m1(c.wave.h)}</span>` : '—'))}
    </tbody>`;
  },
};

// 表示中の日と違う日なら「12/20 」を前に付ける
function sameDayText(time, now, tz) {
  if (formatDate(time, tz) === formatDate(now, tz)) return '';
  const p = zonedParts(time, tz);
  return `${p.month}/${p.day} `;
}
