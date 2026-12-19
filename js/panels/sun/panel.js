// 太陽パネル：日の出・南中・日の入り、薄明・ブルーアワー・ゴールデンアワー、
// 1日の高度のグラフ、いまの方位角・高度とコンパス。地図には太陽の向きと1日の軌道を描きます。
// 計算は ctx.calc.sun（js/calc/sun.js）、図は js/ui/ の部品、地図は ctx.overlays を使います。

import { icon } from '../../ui/icons.js';
import { compassSvg } from '../../ui/compass.js';
import { altitudeChartSvg, chartMax } from '../../ui/altitude-chart.js';
import { bodyOverlayItems, sunIconSvg } from '../../ui/sky-overlay.js';
import { azimuthName, deg } from '../../ui/format.js';
import { formatTime, formatDate, formatDuration } from '../../core/time.js';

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

const range = (a, b, tz) => (a || b ? `${formatTime(a, tz)}–${formatTime(b, tz)}` : '—');

export default {
  id: 'sun',
  title: '太陽',
  icon: 'sun',
  order: 20,
  css: true,
  requiresLocation: true,
  requiresCalc: true,

  mount(el) {
    el.innerHTML = `
      <div class="keys">
        <div class="key"><span class="key__label">${icon('sunrise', 18)}日の出</span><span class="key__time sun__rise"></span><span class="key__sub sun__rise-az"></span></div>
        <div class="key"><span class="key__label">${icon('sun', 18)}南中</span><span class="key__time sun__transit"></span><span class="key__sub sun__transit-alt"></span></div>
        <div class="key"><span class="key__label">${icon('sunset', 18)}日の入り</span><span class="key__time sun__set"></span><span class="key__sub sun__set-az"></span></div>
      </div>
      <p class="sun__daylen"></p>

      <figure class="fig">
        <div class="sun__chart"></div>
        <figcaption class="fig__legend">
          <span><i class="sw band-golden"></i>ゴールデンアワー</span>
          <span><i class="sw band-blue"></i>ブルーアワー</span>
          <span><i class="sw band-nautical"></i>薄明</span>
          <span><i class="sw band-night"></i>夜</span>
        </figcaption>
      </figure>

      <div class="now">
        <div class="now__fig sun__compass"></div>
        <div class="now__vals">
          <p class="now__when sun__when"></p>
          <p class="now__phase sun__phase"></p>
          <dl>
            <div><dt>方位角</dt><dd><b class="sun__az"></b><span class="sun__az-name"></span></dd></div>
            <div><dt>高度</dt><dd><b class="sun__alt"></b></dd></div>
          </dl>
        </div>
      </div>

      <table class="phases">
        <caption>光の時間帯</caption>
        <thead><tr><th scope="col"></th><th scope="col">朝</th><th scope="col">夕</th></tr></thead>
        <tbody>
          <tr><th scope="row"><i class="sw band-astro"></i>天文薄明</th><td class="sun__astro-dawn"></td><td class="sun__astro-dusk"></td></tr>
          <tr><th scope="row"><i class="sw band-nautical"></i>航海薄明</th><td class="sun__naut-dawn"></td><td class="sun__naut-dusk"></td></tr>
          <tr><th scope="row"><i class="sw band-civil"></i>市民薄明</th><td class="sun__civil-dawn"></td><td class="sun__civil-dusk"></td></tr>
          <tr><th scope="row"><i class="sw band-blue"></i>ブルーアワー</th><td class="sun__blue-am"></td><td class="sun__blue-pm"></td></tr>
          <tr><th scope="row"><i class="sw band-golden"></i>ゴールデンアワー</th><td class="sun__golden-am"></td><td class="sun__golden-pm"></td></tr>
        </tbody>
      </table>
      <p class="note">薄明の時刻は、朝はその薄明が始まる時刻、夕は終わる時刻です。薄明は「天文→航海→市民」の順に明るくなり、市民薄明は日の出（夕は日の入り）までです。</p>
      <p class="note">時刻は標高0mの平らな地平線で計算した暦の時刻です。山に隠れる分を入れた実際の時刻は「山の稜線と日の出入り」パネルにあります（建物は含みません）。</p>
      <p class="note map-key"><i class="map-key__line is-sun-now"></i>地図の金色の太い線は、表示中の時刻の太陽の向き（地平線の下では点線）。<i class="map-key__line is-sun-thin"></i>細い線は日の出・日の入りの向き、弧は1日の通り道です。弧は空を真上から見た図で、地点に近いほど太陽が高く、円のふちが地平線です。</p>`;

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
    set('.sun__when', `${formatDate(now, tz, { year: false })} ${formatTime(now, tz)} の位置`);
    set('.sun__phase', calc.sun.lightPhaseAt(pos.altitudeGeometric, config).label);
    $('.sun__phase').dataset.phase = calc.sun.lightPhaseAt(pos.altitudeGeometric, config).key;
    set('.sun__az', deg(pos.azimuth));
    set('.sun__az-name', azimuthName(pos.azimuth));
    set('.sun__alt', deg(pos.altitude));
    // 畳んだときの要点：日の出・日の入りと、いまの高さ
    ctx.setSummary?.(
      day.polar === 'day'
        ? '一日中沈まない'
        : day.polar === 'night'
          ? '一日中昇らない'
          : `出 ${day.rise ? formatTime(day.rise.time, tz) : 'なし'}・入り ${day.set ? formatTime(day.set.time, tz) : 'なし'}・高度 ${deg(pos.altitude, 0)}`,
    );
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

    // 薄明・ブルー・ゴールデン
    const tw = day.twilight;
    set('.sun__astro-dawn', formatTime(tw.astronomical.dawn, tz));
    set('.sun__naut-dawn', formatTime(tw.nautical.dawn, tz));
    set('.sun__civil-dawn', formatTime(tw.civil.dawn, tz));
    set('.sun__civil-dusk', formatTime(tw.civil.dusk, tz));
    set('.sun__blue-am', range(day.blue.morning.start, day.blue.morning.end, tz));
    set('.sun__golden-am', range(day.golden.morning.start, day.golden.morning.end, tz));
    set('.sun__golden-pm', range(day.golden.evening.start, day.golden.evening.end, tz));
    set('.sun__blue-pm', range(day.blue.evening.start, day.blue.evening.end, tz));
    set('.sun__naut-dusk', formatTime(tw.nautical.dusk, tz));
    set('.sun__astro-dusk', formatTime(tw.astronomical.dusk, tz));
  },

  unmount(ctx) {
    ctx?.overlays.clear('sun');
  },
};
