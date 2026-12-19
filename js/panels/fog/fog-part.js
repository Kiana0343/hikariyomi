// 「霧・霞み」パネルの霧・雲海の部分（0.18.1〜。それまでの「霧・雲海」パネル。まとめ方は ./panel.js）：撮影地が霧の中に入る見込みと、撮影地から雲海を見下ろせる見込み（どちらも目安）。
//
//   - 表示中の時刻：霧・雲海それぞれの4段階と根拠
//   - 空気の縦の断面図：山と撮影地の高さ、霧・雲の層（上面・底）、高さごとの気温（逆転層は金色）と湿度
//   - 1日の時間帯：霧・雲海の見込みを帯で。見込みの高い時間帯を「4時〜8時 高い」のように。押すとその時刻へ
//
// 通信は ctx.api.weather.profile（上空の気温・湿度）・ctx.api.weather.hourly（地上）・ctx.api.elevation（標高）、
// 計算は ctx.calc.fog（js/calc/fog.js）、図は js/ui/profile-figure.js・hint-strip.js。設定は js/config.js の fog・elevation。
// これは気象モデルの計算値から決まった式で出した目安で、気象庁の予報ではありません（README「気象業務法への配慮」）。

import { icon } from '../../ui/icons.js';
import { profileFigureSvg } from '../../ui/profile-figure.js';
import { hintStripSvg, timeAtClick } from '../../ui/hint-strip.js';
import { escapeHtml } from '../../ui/format.js';
import { createLoader } from '../../core/loader.js';
import { moreHtml, bullets, shortNotice } from '../../ui/more.js';
import { dayRange, formatDate, formatTime, formatShortDateTime, zonedParts } from '../../core/time.js';

const KINDS = [
  { key: 'sea', title: '雲海', sub: '撮影地から見下ろせるか', icon: 'seaOfClouds' },
  { key: 'fog', title: '霧', sub: '撮影地が霧の中に入るか', icon: 'mist' },
];
const STEPS = ['poor', 'fair', 'good', 'high'];
const EFFECT_WORD = { 2: '出やすい', 1: 'やや出やすい', 0: '影響は小さい', '-1': 'やや出にくい', '-2': '出にくい' };
const POSITION_TEXT = {
  above: '撮影地は霧・雲の層より上',
  inside: '撮影地は霧・雲の層の中',
  below: '撮影地は雲の層より下',
  none: '低いところに霧・雲の層はない',
  unknown: '',
};

// 見込みが「やや高い」以上の続く時間帯 → [{ from, to, level }]
function goodRuns(items) {
  const out = [];
  for (const it of items) {
    const ok = it.level === 'good' || it.level === 'high';
    const last = out[out.length - 1];
    if (!ok) continue;
    const end = new Date(it.time.getTime() + 3600000);
    if (last && last.to.getTime() === it.time.getTime()) {
      last.to = end;
      if (it.level === 'high') last.level = 'high';
    } else out.push({ from: it.time, to: end, level: it.level });
  }
  return out;
}

export default {
  id: 'fog',
  title: '霧・雲海（目安）',
  icon: 'seaOfClouds',
  order: 18.5,
  css: true,
  requiresLocation: true,
  usesCalc: true, // 帯の図の光の色帯だけ、天文ライブラリの読み込みを待つ

  mount(el, ctx) {
    const { config } = ctx;
    el.innerHTML = `
      <p class="fg-status" role="status" hidden></p>
      <div class="fg-main" hidden>
        <p class="fg-when"></p>
        <div class="fg-items">
          ${KINDS.map(
            (k) => `
          <section class="fg-item" data-kind="${k.key}" aria-label="${k.title}">
            <div class="fg-item__head">
              ${icon(k.icon, 22)}
              <span class="fg-item__title">${k.title}<small>${k.sub}</small></span>
              <span class="fg-meter" aria-hidden="true">${STEPS.map(() => '<i></i>').join('')}</span>
              <b class="fg-item__level"></b>
            </div>
            <ul class="fg-reasons"></ul>
          </section>`,
          ).join('')}
        </div>

        <h3 class="sub">空気の縦の断面（表示中の時刻）</h3>
        <figure class="fig fg-fig"></figure>

        <h3 class="sub">1日の時間帯</h3>
        <figure class="fig">
          <div class="fg-day" data-jump></div>
          <figcaption class="fig__legend">
            <span><i class="sw gl-fair"></i>低め</span>
            <span><i class="sw gl-good"></i>やや高い</span>
            <span><i class="sw gl-high"></i>高い</span>
          </figcaption>
        </figure>
        <ul class="fg-runs"></ul>
      </div>
      <div class="fg-foot">
        ${moreHtml(
          `<h4>この地点の値</h4><p class="note fg-elev"></p><h4>見込みの決め方</h4>${bullets([
            '<b>雲海</b>：低いところにたまった霧や雲（湿度ほぼ100%の層）を、上から見下ろす景色',
            '上に暖かく乾いた空気（<b>逆転層</b>）がふたをすると、層が平らに広がる',
            '上空の気温と湿度から層の底と上面を推定し、撮影地の標高と比べる',
            '晴れて風の弱い夜は地面が冷え、明け方に盆地や川沿いで<b>霧</b>ができやすい',
          ])}<h4>値の粗さ</h4>${bullets([
            '上空の値は約 11km 四方の平均、高さの間隔は 200〜300m。上面の高さは「おおよそ」',
            '谷ごとの小さな霧は表せない。4日より先は、さらに粗いモデル（GSM）の値',
          ])}`,
          { title: 'くわしく（この地点の値・見込みの決め方）' },
        )}
        <p class="note">
          <a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a>
          （<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>）・
          標高：<a href="https://maps.gsi.go.jp/development/ichiran.html#dem" target="_blank" rel="noopener">国土地理院 標高タイル</a>
        </p>
      </div>`;

    this.$ = (sel) => el.querySelector(sel);
    this.cache = { dayKey: null, day: null, lightKey: null, light: null };
    const rerender = () => this.render(ctx.store.get(), ctx);
    const maxAgeMin = config.weather.cacheMin;
    this.site = createLoader({ fetch: (loc, o) => ctx.api.weather.hourly(loc, o), maxAgeMin, onChange: rerender });
    this.prof = createLoader({ fetch: (loc, o) => ctx.api.weather.profile(loc, o), maxAgeMin, onChange: rerender });
    this.elev = createLoader({ fetch: (loc) => ctx.api.elevation.at(loc), maxAgeMin: 24 * 60, onChange: rerender });

    this.$('.fg-day').addEventListener('click', (e) => {
      const svg = e.currentTarget.querySelector('svg');
      const t = svg && timeAtClick(svg, e.clientX);
      if (t) ctx.store.set({ datetime: t, followNow: false });
    });
    this.$('.fg-runs').addEventListener('click', (e) => {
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

  render(state, ctx) {
    if (!state.location) return;
    const { config, calc } = ctx;
    const tz = config.timeZone;
    const $ = this.$;
    const { lat, lon } = state.location;
    const d = config.weather.coordDigits;
    const key = `${lat.toFixed(d)},${lon.toFixed(d)}`;
    const site = this.site.ensure(key, state.location);
    const prof = this.prof.ensure(key, state.location);
    const elev = this.elev.ensure(`${lat.toFixed(5)},${lon.toFixed(5)}`, state.location);

    const status = $('.fg-status');
    const main = $('.fg-main');
    const pd = prof.data;
    const idx = pd ? calc.weather.nearestHourIndex(pd.times, state.datetime) : -1;
    const firstLevel = pd ? `geopotential_height_${config.fog.pressureLevels[0]}hPa` : null;
    if (!pd || idx < 0 || pd.values[firstLevel]?.[idx] == null) {
      main.hidden = true;
      status.hidden = false;
      const err = prof.error ?? null;
      status.classList.toggle('is-error', Boolean(!pd && err && !prof.loading));
      status.textContent = !pd
        ? prof.loading || !err
          ? '上空の気温・湿度を取得しています…'
          : err.message
        : 'この日時の計算値はありません（値があるのは昨日から10日ほど先まで）。';
      ctx.setSummary?.(!pd ? (prof.loading || !err ? '取得しています…' : '取得できませんでした') : 'この日時の計算値はありません');
      return;
    }
    status.hidden = true;
    main.hidden = false;

    // 撮影地の標高と、天気の格子の平均の高さ
    const siteZ = elev.data?.elevation ?? null;
    const groundZ = site.data?.grid?.elevation ?? pd.grid?.elevation ?? null;

    // 1日ぶんを計算（同じ入力なら使い回す）
    const day = dayRange(state.datetime, tz);
    const dayKey = [key, pd.fetchedAt?.getTime(), site.data?.fetchedAt?.getTime() ?? 0, siteZ, day.start.getTime()].join('|');
    if (this.cache.dayKey !== dayKey) {
      const indices = calc.weather.indicesBetween(pd.times, day.start, new Date(day.end.getTime() - 1));
      this.cache.day = calc.fog.fogDay({ profileData: pd, weatherData: site.data, indices, siteZ, groundZ }, config);
      this.cache.dayKey = dayKey;
    }
    const items = this.cache.day;
    let cur = items.find((it) => it.i === idx);
    if (!cur) {
      // 表示中の時刻が日付の境目（23:40 → 翌0時）のとき
      cur = calc.fog.fogDay({ profileData: pd, weatherData: site.data, indices: [idx], siteZ, groundZ }, config)[0];
    }

    // 表示中の時刻
    const otherDay = formatDate(cur.time, tz) !== formatDate(state.datetime, tz);
    $('.fg-when').textContent = `${otherDay ? `${formatDate(cur.time, tz, { year: false })} ` : ''}${formatTime(cur.time, tz)} の計算値から${
      cur.sea?.position && POSITION_TEXT[cur.sea.position] ? `：${POSITION_TEXT[cur.sea.position]}` : ''
    }`;
    // 畳んだときの要点：雲海と霧の段階（雲海が見込めるときは琥珀色）
    ctx.setSummary?.(KINDS.map((k) => `${k.title} ${cur[k.key]?.level.label ?? '—'}`).join('・'), {
      tone: ['high', 'good'].includes(cur.sea?.level.key) ? 'good' : null,
    });
    for (const k of KINDS) {
      const sec = this.$(`.fg-item[data-kind="${k.key}"]`);
      const res = cur[k.key];
      sec.dataset.level = res?.level.key ?? '';
      const step = res ? STEPS.indexOf(res.level.key) : -1;
      sec.querySelectorAll('.fg-meter i').forEach((i, n) => i.classList.toggle('is-on', n <= step));
      sec.querySelector('.fg-item__level').textContent = res?.level.label ?? '—';
      sec.querySelector('.fg-reasons').innerHTML = (res?.factors ?? [])
        .map(
          (fc) => `<li data-effect="${fc.effect}"><span class="fg-eff">${EFFECT_WORD[fc.effect]}</span><span class="fg-reason"><b>${escapeHtml(fc.label)}</b><span class="fg-reason__value">${escapeHtml(fc.value)}</span><span class="fg-reason__text">${escapeHtml(fc.text)}</span></span></li>`,
        )
        .join('');
    }

    // 断面図
    $('.fg-fig').innerHTML = profileFigureSvg({
      profile: cur.profile,
      layer: cur.layer,
      siteZ,
      groundZ,
      position: cur.sea?.position,
      satRH: config.fog.satRH,
      title: `空気の縦の断面（${formatTime(cur.time, tz)}）`,
    });
    const elevText = elev.loading
      ? '撮影地の標高を読み込んでいます…'
      : elev.error
        ? `撮影地の標高を読み込めませんでした（${elev.error.message}）`
        : siteZ == null
          ? '撮影地の標高が分かりません（国土地理院の標高タイルに値が無い場所です）'
          : `撮影地の標高 ${Math.round(siteZ)}m（国土地理院 標高タイル ${elev.data.source.label}）`;
    $('.fg-elev').textContent = `${elevText}。天気の格子の平均の高さ ${groundZ == null ? '—' : `${Math.round(groundZ)}m`}。上空の値は気象庁モデル、${formatShortDateTime(pd.fetchedAt, tz)} に取得。`;

    // 1日の時間帯
    const rows = KINDS.map((k) => ({ label: k.title, palette: 'chance', items: items.map((it) => ({ time: it.time, level: it[k.key]?.level.key ?? null })) }));
    $('.fg-day').innerHTML = hintStripSvg({
      from: day.start,
      to: day.end,
      rows,
      lightSegments: this.lightFor(state, ctx),
      now: state.datetime,
      timeZone: tz,
      title: `${formatDate(day.start, tz, { year: false })}の霧・雲海`,
    });
    const hourText = (t, end = false) => (end && t.getTime() === day.end.getTime() ? '24時' : `${zonedParts(t, tz).hour}時`);
    $('.fg-runs').innerHTML = rows
      .map((r) => {
        const runs = goodRuns(r.items);
        const body = runs.length
          ? runs
              .map((x) => `<button type="button" data-time="${x.from.getTime()}" data-level="${x.level}">${hourText(x.from)}〜${hourText(x.to, true)} ${x.level === 'high' ? '高い' : 'やや高い'}</button>`)
              .join('')
          : '<em>この日は見込みの高い時間帯なし</em>';
        return `<li><span>${r.label}</span>${body}</li>`;
      })
      .join('');
  },
};
