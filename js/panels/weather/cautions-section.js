// 「天気」パネルの撮影の注意の部分（0.18.0〜。それまでの「撮影の注意」パネル）：レンズの曇りと三脚ブレの「目安」。
// 天気パネルと同じ天気の計算値（露点・風）から出すので、天気パネルの中に置いています。
//
//   - 表示中の時刻：それぞれの段階（心配は小さい・注意・要注意）と、根拠の値
//   - 1日の時間帯：1時間ごとの段階を帯で並べた図（上に光の色帯）。押すとその時刻へ
//   - 対策：その日に「注意」以上の時間がある項目だけ、対策を出す
//
// 計算は ctx.calc.cautions（js/calc/cautions.js）、帯の図は js/ui/hint-strip.js、天気は ctx.api.weather（天気パネルと同じ返事を使い回す）。
// しきい値は js/config.js の cautions。新しい注意（霧など）を足すときは KINDS に1つ足します。
// 決め方の説明は、天気パネルの「くわしく」に入れています（0.18.3〜。CAUTIONS_MORE）。
// 畳んだときの要点は、注意が要るときだけ天気パネルの要点に足します（onSummary で天気パネルに知らせる）。

import { icon } from '../../ui/icons.js';
import { hintStripSvg, timeAtClick } from '../../ui/hint-strip.js';
import { escapeHtml } from '../../ui/format.js';
import { createLoader } from '../../core/loader.js';
import { dayRange, formatDate, formatTime, zonedParts } from '../../core/time.js';

// 注意の種類。fn は js/calc/cautions.js の関数名
const KINDS = [
  {
    key: 'lens',
    title: 'レンズの曇り',
    icon: 'lens',
    fn: 'lensFogAt',
    tips: [
      'レンズヒーター（USB で温めるバンド）を巻いておく。いちばん確実です',
      'レンズフードを付ける（夜露が直接つきにくくなる）',
      '暖かい車内や室内から出したら、外の空気にしばらく慣らしてから撮る。曇ったら拭かずに自然に乾くのを待つ',
    ],
  },
  {
    key: 'shake',
    title: '三脚ブレ',
    icon: 'wind',
    fn: 'shakeAt',
    tips: [
      'センターポールは伸ばさず、脚もなるべく短くして低く構える',
      'ストーンバッグや重りを下げる。風上に向けて脚を1本出す',
      'ストラップを外すか巻き付ける（風を受けて揺れる）。リモートシャッターやセルフタイマーを使う',
      '風の弱まる瞬間を待つか、シャッター速度を上げる',
    ],
  },
];

// 天気パネルの「くわしく」に入れる、撮影の注意の決め方
export const CAUTIONS_MORE = [
  '<b>レンズの曇り</b>：気温と露点（空気中の水分が水滴になる温度）の差で見る。差が小さいほど曇りやすい',
  '晴れて風の弱い夜は、レンズが空気より 1〜3℃ 冷えるので、その分も足して判定',
  '<b>三脚ブレ</b>：地上 10m の風速と突風で見る。三脚の高さでは弱めのことが多いが、尾根・海辺・橋の上では強いことがある',
];

export function createCautionsSection({ onSummary = () => {} } = {}) {
  return {
    // 要点：注意が要るときだけ { text, warn: true }。なければ null
    summary: null,
    setSummary(text, warn = false) {
      const next = warn ? { text, warn } : null;
      if (JSON.stringify(next) === JSON.stringify(this.summary)) return;
      this.summary = next;
      onSummary(next);
    },

    // el は置き場所（天気パネルの .ct-slot）
    mount(el, ctx) {
      const { config } = ctx;
      el.innerHTML = `
        <h3 class="ct-title">${icon('tripod', 18)}撮影の注意（目安）</h3>
        <p class="ct-status" role="status" hidden></p>
        <div class="ct-main" hidden>
          <p class="ct-when"></p>
          <ul class="ct-now">
            ${KINDS.map(
              (k) => `
            <li class="ct-item" data-kind="${k.key}">
              <span class="ct-item__icon">${icon(k.icon, 22)}</span>
              <div class="ct-item__body">
                <p class="ct-item__head"><span>${k.title}</span><b class="ct-badge"></b></p>
                <p class="ct-item__value"></p>
                <p class="ct-item__text"></p>
              </div>
            </li>`,
            ).join('')}
          </ul>

          <h3 class="sub">1日の注意の時間帯</h3>
          <figure class="fig">
            <div class="ct-day" data-jump></div>
            <figcaption class="fig__legend">
              <span><i class="sw lv-low"></i>${escapeHtml(config.cautions.levels.low)}</span>
              <span><i class="sw lv-mid"></i>${escapeHtml(config.cautions.levels.mid)}</span>
              <span><i class="sw lv-high"></i>${escapeHtml(config.cautions.levels.high)}</span>
            </figcaption>
          </figure>
          <ul class="ct-runs"></ul>

          <div class="ct-tips"></div>
        </div>
`;

      this.$ = (sel) => el.querySelector(sel);
      this.view = { lightKey: null, light: null };
      this.site = createLoader({
        fetch: (loc, opts) => ctx.api.weather.hourly(loc, opts),
        maxAgeMin: config.weather.cacheMin,
        onChange: () => this.render(ctx.store.get(), ctx),
      });

      this.$('.ct-day').addEventListener('click', (e) => {
        const svg = e.currentTarget.querySelector('svg');
        const t = svg && timeAtClick(svg, e.clientX);
        if (t) ctx.store.set({ datetime: t, followNow: false });
      });
      this.$('.ct-runs').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-time]');
        if (btn) ctx.store.set({ datetime: new Date(Number(btn.dataset.time)), followNow: false });
      });
    },

    update(state, ctx) {
      this.render(state, ctx);
    },

    // 光の色帯（天文ライブラリが読み込めていれば）
    lightFor(state, ctx) {
      const { calc, config } = ctx;
      if (!calc.isReady()) return null;
      const { lat, lon } = state.location;
      const k = `${lat},${lon},${formatDate(state.datetime, config.timeZone)}`;
      if (this.view.lightKey !== k) {
        try {
          this.view.light = calc.light.lightPhases(lat, lon, state.datetime, config).segments;
        } catch (err) {
          console.error('[cautions] 光の色帯を計算できませんでした', err);
          this.view.light = null;
        }
        this.view.lightKey = k;
      }
      return this.view.light;
    },

    render(state, ctx) {
      if (!state.location) return;
      const { config, calc } = ctx;
      const tz = config.timeZone;
      const $ = this.$;
      const d = config.weather.coordDigits;
      const key = `${state.location.lat.toFixed(d)},${state.location.lon.toFixed(d)}`;
      const site = this.site.ensure(key, state.location);
      const status = $('.ct-status');
      const main = $('.ct-main');

      const data = site.data;
      const idx = data ? calc.weather.nearestHourIndex(data.times, state.datetime) : -1;
      if (!data || idx < 0 || data.values.temperature_2m[idx] == null) {
        main.hidden = true;
        status.hidden = false;
        status.classList.toggle('is-error', Boolean(!data && site.error && !site.loading));
        status.textContent = !data
          ? site.loading || !site.error
            ? '天気の計算値を取得しています…'
            : site.error.message
          : 'この日時の計算値はありません（値があるのは昨日から10日ほど先まで）。';
        this.setSummary(null);
        return;
      }
      status.hidden = true;
      main.hidden = false;

      // 表示中の時刻
      const h = calc.weather.hourAt(data, idx);
      const otherDay = formatDate(h.time, tz) !== formatDate(state.datetime, tz);
      $('.ct-when').textContent = `${otherDay ? `${formatDate(h.time, tz, { year: false })} ` : ''}${formatTime(h.time, tz)} の計算値から`;
      const worries = []; // 畳んだときの要点：注意が要るものだけ
      for (const k of KINDS) {
        const li = this.$(`.ct-item[data-kind="${k.key}"]`);
        const res = calc.cautions[k.fn](h, config);
        if (res && res.level !== 'low') worries.push(`${k.title} ${res.label}`);
        li.dataset.level = res?.level ?? '';
        li.querySelector('.ct-badge').textContent = res?.label ?? '—';
        li.querySelector('.ct-item__value').textContent = res?.value ?? '値がありません';
        li.querySelector('.ct-item__text').textContent = res?.text ?? '';
      }

      this.setSummary(worries.length ? worries.join('・') : null, worries.length > 0);

      // 1日の時間帯
      const day = dayRange(state.datetime, tz);
      const cols = calc.weather.indicesBetween(data.times, day.start, new Date(day.end.getTime() - 1));
      const rows = KINDS.map((k) => ({ ...k, items: calc.cautions.hourlyLevels(data, cols, calc.cautions[k.fn], config) }));
      $('.ct-day').innerHTML = hintStripSvg({
        from: day.start,
        to: day.end,
        rows: rows.map((r) => ({ label: r.title, items: r.items })),
        lightSegments: this.lightFor(state, ctx),
        now: state.datetime,
        timeZone: tz,
        title: `${formatDate(day.start, tz, { year: false })}の撮影の注意`,
      });

      // 「注意」以上の時間帯を文で（押すとその時刻へ）。続いている間はまとめ、その中でいちばん高い段階を書く
      const hourText = (t, end = false) => {
        const hr = zonedParts(t, tz).hour;
        return end && hr === 0 && t.getTime() === day.end.getTime() ? '24時' : `${hr}時`;
      };
      const runs = [];
      for (const r of rows) {
        const parts = calc.cautions
          .warnRuns(r.items)
          .map(
            (x) =>
              `<button type="button" data-time="${x.from.getTime()}" data-level="${x.level}">${hourText(x.from)}〜${hourText(x.to, true)} ${escapeHtml(config.cautions.levels[x.level])}</button>`,
          );
        runs.push(`<li><span>${r.title}</span>${parts.length ? parts.join('') : `<em>この日は${escapeHtml(config.cautions.levels.low)}</em>`}</li>`);
      }
      $('.ct-runs').innerHTML = runs.join('');

      // 対策：その日に「注意」以上がある項目だけ
      const need = rows.filter((r) => r.items.some((it) => it.level === 'mid' || it.level === 'high'));
      $('.ct-tips').innerHTML = need
        .map((r) => `<h3 class="sub">${r.title}の対策</h3><ul class="ct-tiplist">${r.tips.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>`)
        .join('');
    },
  };
}
