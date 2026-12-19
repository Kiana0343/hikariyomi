// 太陽と光パネル（0.18.0〜。それまでの「太陽」と「光の色帯」の2つのパネルを1つにしたもの）：
//
//   - いまの光：表示中の時刻の光の区分（ゴールデンアワーなど）、終わりまでの時間、次の区分、山・建物の影
//   - 日の出・南中・日の入り、昼の長さ
//   - 1日の光の色帯（山・建物の影の斜線）と、朝・夕の拡大の帯 … js/panels/sun/light-section.js
//   - いまの太陽の方位角・高度とコンパス、1日の高度のグラフ
//   - 区分と時刻の一覧（薄明・ブルーアワー・ゴールデンアワー。押すとその時刻へ）… light-section.js
//   - 地図に太陽の向きと1日の軌道
//
// 計算は ctx.calc.sun（js/calc/sun.js）・ctx.calc.light（js/calc/light-phases.js）・ctx.calc.shade（山・建物の影）、
// 図は js/ui/ の部品、地図は ctx.overlays を使います。

import { icon } from '../../ui/icons.js';
import { compassSvg } from '../../ui/compass.js';
import { altitudeChartSvg, chartMax } from '../../ui/altitude-chart.js';
import { bodyOverlayItems, sunIconSvg } from '../../ui/sky-overlay.js';
import { azimuthName, deg } from '../../ui/format.js';
import { formatTime, formatDate, formatDuration } from '../../core/time.js';
import { createLightSection } from './light-section.js';
import { moreHtml, bullets } from '../../ui/more.js';

// グラフの背景の帯（太陽の高さで区切る）
function bands(ph) {
  return [
    { from: -90, to: ph.astronomical, className: 'band-night' },
    { from: ph.astronomical, to: ph.nautical, className: 'band-astro' },
    { from: ph.nautical, to: ph.blueLower, className: 'band-nautical' },
    { from: ph.blueLower, to: ph.blueUpper, className: 'band-blue' },
    { from: ph.blueUpper, to: ph.goldenUpper, className: 'band-golden' },
    { from: ph.goldenUpper, to: 90, className: 'band-day' },
  ];
}

export default {
  id: 'sun',
  title: '太陽と光',
  icon: 'sun',
  order: 15,
  css: true,
  requiresLocation: true,
  requiresCalc: true,

  mount(el, ctx) {
    el.innerHTML = `
      <div class="lt-slot-now"></div>
      <div class="keys">
        <div class="key"><span class="key__label">${icon('sunrise', 18)}日の出</span><span class="key__time sun__rise"></span><span class="key__sub sun__rise-az"></span></div>
        <div class="key"><span class="key__label">${icon('sun', 18)}南中</span><span class="key__time sun__transit"></span><span class="key__sub sun__transit-alt"></span></div>
        <div class="key"><span class="key__label">${icon('sunset', 18)}日の入り</span><span class="key__time sun__set"></span><span class="key__sub sun__set-az"></span></div>
      </div>
      <p class="sun__daylen"></p>

      <div class="lt-slot-band"></div>

      <div class="now">
        <div class="now__fig sun__compass"></div>
        <div class="now__vals">
          <p class="now__when sun__when"></p>
          <dl>
            <div><dt>方位角</dt><dd><b class="sun__az"></b><span class="sun__az-name"></span></dd></div>
            <div><dt>高度</dt><dd><b class="sun__alt"></b></dd></div>
          </dl>
        </div>
      </div>

      <figure class="fig">
        <div class="sun__chart"></div>
        <figcaption class="fig__legend">
          <span><i class="sw band-golden"></i>ゴールデンアワー</span>
          <span><i class="sw band-blue"></i>ブルーアワー</span>
          <span><i class="sw band-nautical"></i>薄明</span>
          <span><i class="sw band-night"></i>夜</span>
        </figcaption>
      </figure>

      <div class="lt-slot-list"></div>
      ${moreHtml(
        `<h4>時刻</h4>${bullets([
          '日の出・日の入りは、標高0mの平らな地平線での<b>暦の時刻</b>',
          '山や建物に隠れる分は、色帯の下のボタンか「山と建物の影」パネルで',
        ])}<h4>光の区分（太陽の中心の高さ）</h4>${bullets([
          '<b>ゴールデンアワー</b> −4°〜+6°',
          '<b>ブルーアワー</b> −6°〜−4°',
          '<b>航海薄明</b> −12°〜−6°・<b>天文薄明</b> −18°〜−12°',
        ])}<h4>地図の線</h4>${bullets([
          '<i class="map-key__line is-sun-now"></i><b>太い金色</b>：表示中の太陽の向き（地平線の下は点線）',
          '<i class="map-key__line is-sun-thin"></i><b>細い線</b>：日の出・日の入りの向き',
          '<b>弧</b>：1日の通り道。地点に近いほど高く、円のふちが地平線',
        ])}`,
        { title: 'くわしく（時刻の決め方・地図の線）' },
      )}`;

    this.light = createLightSection();
    this.light.mount(el, ctx);
    this.$ = (sel) => el.querySelector(sel);
    this.cache = { key: null, day: null, curve: null };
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

    // 1日分の計算は、地点か日付が変わったときだけやり直す
    const key = `${lat},${lon},${formatDate(now, tz)}`;
    if (this.cache.key !== key) {
      this.cache = {
        key,
        day: calc.sun.sunDay(lat, lon, now, config),
        curve: calc.sun.sunAltitudeCurve(lat, lon, now, config, config.altitudeChart.stepMin),
      };
    }
    const { day, curve } = this.cache;

    // 日の出・南中・日の入り
    set('.sun__rise', day.rise ? formatTime(day.rise.time, tz) : 'なし');
    set('.sun__rise-az', day.rise ? `${deg(day.rise.azimuth, 0)} ${azimuthName(day.rise.azimuth)}` : '');
    set('.sun__transit', day.transit ? formatTime(day.transit.time, tz) : 'なし');
    set('.sun__transit-alt', day.transit ? `高度 ${deg(day.transit.altitude)}` : '');
    set('.sun__set', day.set ? formatTime(day.set.time, tz) : 'なし');
    set('.sun__set-az', day.set ? `${deg(day.set.azimuth, 0)} ${azimuthName(day.set.azimuth)}` : '');
    set(
      '.sun__daylen',
      day.polar === 'day' ? '一日中、太陽が沈みません' : day.polar === 'night' ? '一日中、太陽が昇りません' : `昼の長さ ${formatDuration(day.dayLengthMin)}`,
    );

    // 高度のグラフ
    $('.sun__chart').innerHTML = altitudeChartSvg({
      points: curve,
      start: day.start,
      end: day.end,
      now,
      bands: bands(config.sunPhases),
      min: config.altitudeChart.min,
      max: chartMax(curve),
      lineClass: 'fig-sun',
      markers: [{ time: day.rise?.time }, { time: day.set?.time }],
      title: '1日の太陽の高さ',
    });

    // いまの位置
    const pos = calc.sun.sunPosition(lat, lon, now, config);
    set('.sun__when', `${formatDate(now, tz, { year: false })} ${formatTime(now, tz)} の太陽の位置`);
    set('.sun__az', deg(pos.azimuth));
    set('.sun__az-name', azimuthName(pos.azimuth));
    set('.sun__alt', deg(pos.altitude));
    // 光の色帯・区分の一覧（いまの光の要点もここで決まる）
    this.light.update(state, ctx);
    // 畳んだときの要点：いまの光と、日の出・日の入り
    const riseSet =
      day.polar === 'day'
        ? '一日中沈まない'
        : day.polar === 'night'
          ? '一日中昇らない'
          : `出 ${day.rise ? formatTime(day.rise.time, tz) : 'なし'}・入り ${day.set ? formatTime(day.set.time, tz) : 'なし'}`;
    const ls = this.light.summary;
    ctx.setSummary?.(ls ? `${ls.text}・${riseSet}` : riseSet, ls?.opts);
    $('.sun__compass').innerHTML = compassSvg({
      arc: day.rise && day.set ? { from: day.rise.azimuth, to: day.set.azimuth, className: 'fig-sun' } : null,
      lines: [
        { azimuth: day.rise?.azimuth, className: 'fig-sun', dashed: true, label: '出' },
        { azimuth: day.set?.azimuth, className: 'fig-sun', dashed: true, label: '入' },
      ],
      pointer: { azimuth: pos.azimuth, className: 'fig-sun', below: pos.altitude < 0 },
      title: `太陽の方位：${azimuthName(pos.azimuth)}`,
    });

    // 地図：太陽の向き・日の出入りの向き・1日の通り道
    ctx.overlays.set('sun', {
      origin: { lat, lon },
      items: bodyOverlayItems({
        tone: 'sun',
        curve,
        labelGapPx: config.mapOverlay.label.gapPx,
        labelShiftPx: config.mapOverlay.label.shiftPx.sun,
        hourLabelEvery: config.mapOverlay.hourLabelEvery,
        start: day.start,
        rise: day.rise && { azimuth: day.rise.azimuth, label: `日の出 ${formatTime(day.rise.time, tz)}` },
        set: day.set && { azimuth: day.set.azimuth, label: `日の入り ${formatTime(day.set.time, tz)}` },
        now: pos,
        iconHtml: sunIconSvg(),
      }),
    });
  },

  unmount(ctx) {
    ctx?.overlays.clear('sun');
  },
};
