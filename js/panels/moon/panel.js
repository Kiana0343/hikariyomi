// 月パネル：月の形のイラスト、月齢・輝面比・満ち欠けの名前、月の出・南中・月の入り、
// 1日の高度のグラフ、いまの方位角・高度とコンパス、次の新月・満月など。地図には月の向きと1日の軌道を描きます。
// 計算は ctx.calc.moon（js/calc/moon.js）、図は js/ui/ の部品、地図は ctx.overlays を使います。

import { moreHtml, bullets } from '../../ui/more.js';
import { icon } from '../../ui/icons.js';
import { compassSvg } from '../../ui/compass.js';
import { altitudeChartSvg, chartMax } from '../../ui/altitude-chart.js';
import { moonSvg } from '../../ui/moon-figure.js';
import { bodyOverlayItems } from '../../ui/sky-overlay.js';
import { azimuthName, deg } from '../../ui/format.js';
import { formatTime, formatDate, formatShortDateTime } from '../../core/time.js';

export default {
  id: 'moon',
  title: '月',
  icon: 'moon',
  order: 30,
  css: true,
  requiresLocation: true,
  requiresCalc: true,

  mount(el) {
    el.innerHTML = `
      <div class="moon__head">
        <div class="moon__figure"></div>
        <div class="moon__summary">
          <p class="moon__name"></p>
          <dl>
            <div><dt>月齢</dt><dd><b class="moon__age"></b></dd></div>
            <div><dt>輝面比</dt><dd><b class="moon__frac"></b></dd></div>
          </dl>
          <p class="moon__caption"></p>
        </div>
      </div>

      <div class="keys">
        <div class="key"><span class="key__label">${icon('moonrise', 18)}月の出</span><span class="key__time moon__rise"></span><span class="key__sub moon__rise-az"></span></div>
        <div class="key"><span class="key__label">${icon('moon', 18)}南中</span><span class="key__time moon__transit"></span><span class="key__sub moon__transit-alt"></span></div>
        <div class="key"><span class="key__label">${icon('moonset', 18)}月の入り</span><span class="key__time moon__set"></span><span class="key__sub moon__set-az"></span></div>
      </div>

      <figure class="fig">
        <div class="moon__chart"></div>
        <figcaption class="fig__legend"><span>1日の月の高さ（地平線より上が見える時間）</span></figcaption>
      </figure>

      <div class="now">
        <div class="now__fig moon__compass"></div>
        <div class="now__vals">
          <p class="now__when moon__when"></p>
          <p class="now__phase moon__visible"></p>
          <dl>
            <div><dt>方位角</dt><dd><b class="moon__az"></b><span class="moon__az-name"></span></dd></div>
            <div><dt>高度</dt><dd><b class="moon__alt"></b></dd></div>
          </dl>
        </div>
      </div>

      <h3 class="sub">これからの満ち欠け</h3>
      <ul class="moon__next"></ul>
      ${moreHtml(
        `${bullets([
          '月齢・輝面比は<b>表示中の時刻</b>の値（国立天文台の暦の月齢は正午の値）',
          '月の出入りは、月の中心が標高0mの平らな地平線に重なる時刻。山に隠れる分は「山と建物の影」パネルで',
        ])}<h4>地図の線</h4>${bullets([
          '<i class="map-key__line is-moon-now"></i><b>太い青</b>：表示中の月の向き',
          '<i class="map-key__line is-moon-thin"></i><b>細い線</b>：月の出・月の入りの向き',
          '<b>弧</b>：1日の通り道（地点に近いほど高い）',
        ])}`,
        { title: 'くわしく（月齢・時刻の決め方・地図の線）' },
      )}`;

    this.$ = (sel) => el.querySelector(sel);
    this.cache = { key: null };
  },

  update(state, ctx) {
    const { config, calc } = ctx;
    const tz = config.timeZone;
    const { lat, lon } = state.location;
    const now = state.datetime;
    const $ = this.$;
    const set = (sel, text) => {
      $(sel).textContent = text;
    };

    const key = `${lat},${lon},${formatDate(now, tz)}`;
    if (this.cache.key !== key) {
      this.cache = {
        key,
        day: calc.moon.moonDay(lat, lon, now, config),
        curve: calc.moon.moonAltitudeCurve(lat, lon, now, config, config.altitudeChart.stepMin),
      };
    }
    const { day, curve } = this.cache;
    const m = calc.moon.moonState(lat, lon, now, config);

    // 形と月齢
    $('.moon__figure').innerHTML = moonSvg({
      fraction: m.fraction,
      brightLimbAngle: m.brightLimbFromZenith,
      size: 96,
      title: `${m.phase.name}（輝面比 ${Math.round(m.fraction * 100)}%）`,
    });
    set('.moon__name', m.phase.note ? `${m.phase.name}（${m.phase.note}）` : m.phase.name);
    set('.moon__age', m.age == null ? '—' : m.age.toFixed(1));
    set('.moon__frac', `${Math.round(m.fraction * 100)}%`);
    set('.moon__caption', m.altitude > 0 ? 'いま空で見える傾きで描いています' : '月が昇ったときの傾きの目安で描いています');

    // 出・南中・入り（その日にないこともある）
    set('.moon__rise', day.rise ? formatTime(day.rise.time, tz) : 'なし');
    set('.moon__rise-az', day.rise ? `${deg(day.rise.azimuth, 0)} ${azimuthName(day.rise.azimuth)}` : 'この日は昇らない');
    set('.moon__transit', day.transit ? formatTime(day.transit.time, tz) : 'なし');
    set('.moon__transit-alt', day.transit ? `高度 ${deg(day.transit.altitude)}` : 'この日は南中しない');
    set('.moon__set', day.set ? formatTime(day.set.time, tz) : 'なし');
    set('.moon__set-az', day.set ? `${deg(day.set.azimuth, 0)} ${azimuthName(day.set.azimuth)}` : 'この日は沈まない');

    $('.moon__chart').innerHTML = altitudeChartSvg({
      points: curve,
      start: day.start,
      end: day.end,
      now,
      bands: [
        { from: -90, to: 0, className: 'band-below' },
        { from: 0, to: 90, className: 'band-sky' },
      ],
      min: config.altitudeChart.min,
      max: chartMax(curve),
      lineClass: 'fig-moon-line',
      markers: [{ time: day.rise?.time }, { time: day.set?.time }],
      title: '1日の月の高さ',
    });

    // いまの位置
    set('.moon__when', `${formatDate(now, tz, { year: false })} ${formatTime(now, tz)} の位置`);
    set('.moon__visible', m.altitude > 0 ? '地平線の上' : '地平線の下');
    $('.moon__visible').dataset.phase = m.altitude > 0 ? 'up' : 'down';
    set('.moon__az', deg(m.azimuth));
    set('.moon__az-name', azimuthName(m.azimuth));
    set('.moon__alt', deg(m.altitude));
    // 畳んだときの要点：月の形・月齢と、出・入り
    ctx.setSummary?.(
      `${m.phase.name}${m.age == null ? '' : ` 月齢${m.age.toFixed(1)}`}・出 ${day.rise ? formatTime(day.rise.time, tz) : 'なし'}・入り ${day.set ? formatTime(day.set.time, tz) : 'なし'}`,
      { figure: moonSvg({ fraction: m.fraction, brightLimbAngle: m.brightLimbFromZenith, size: 16, title: '' }) },
    );
    $('.moon__compass').innerHTML = compassSvg({
      arc: day.rise && day.set && day.set.time > day.rise.time ? { from: day.rise.azimuth, to: day.set.azimuth, className: 'fig-moon-line' } : null,
      lines: [
        { azimuth: day.rise?.azimuth, className: 'fig-moon-line', dashed: true, label: '出' },
        { azimuth: day.set?.azimuth, className: 'fig-moon-line', dashed: true, label: '入' },
      ],
      pointer: { azimuth: m.azimuth, className: 'fig-moon-line', below: m.altitude < 0 },
      title: `月の方位：${azimuthName(m.azimuth)}`,
    });

    // 地図：月の向き・月の出入りの向き・1日の通り道。印は今の満ち欠けの形
    ctx.overlays.set('moon', {
      origin: { lat, lon },
      items: bodyOverlayItems({
        tone: 'moon',
        curve,
        labelGapPx: config.mapOverlay.label.gapPx,
        labelShiftPx: config.mapOverlay.label.shiftPx.moon,
        hourLabelEvery: config.mapOverlay.hourLabelEvery,
        start: day.start,
        rise: day.rise && { azimuth: day.rise.azimuth, label: `月の出 ${formatTime(day.rise.time, tz)}` },
        set: day.set && { azimuth: day.set.azimuth, label: `月の入り ${formatTime(day.set.time, tz)}` },
        now: m,
        iconHtml: moonSvg({ fraction: m.fraction, brightLimbAngle: m.brightLimbFromZenith, size: 26, title: '' }),
      }),
    });

    // これからの満ち欠け（いちばん近いものを過ぎたら計算し直す）
    if (!this.next?.length || now >= this.next[0].time || now < this.nextFrom) {
      this.nextFrom = now;
      this.next = calc.moon.nextQuarters(now, 4);
      $('.moon__next').innerHTML = this.next
        .map((q) => {
          // 小さな月の絵：新月は暗い円、満月は明るい円、上弦は右半分、下弦は左半分が光る
          const frac = { new: 0, first: 0.5, full: 1, last: 0.5 }[q.key];
          const fig = moonSvg({ fraction: frac, brightLimbAngle: q.key === 'last' ? 90 : 270, size: 22, title: q.name });
          return `<li>${fig}<span>${q.name}</span><b>${formatShortDateTime(q.time, tz)}</b></li>`;
        })
        .join('');
    }
  },

  unmount(ctx) {
    ctx?.overlays.clear('moon');
  },
};
