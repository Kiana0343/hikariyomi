// 「天気」パネルのいちばん上の部分（0.20.0〜）：気象庁の天気予報（地点の予報区の日ごとの天気・降水確率・気温）。
//
//   - 今日から7日先までを横に並べる（今日・明日・明後日は府県天気予報、その先は週間天気予報）
//   - 押すとその日に移る（時刻はそのまま）。表示中の日に印
//   - 週間予報の信頼度（A・B・C）を小さく添える
//   - 発表した気象台・発表時刻・気象庁のページへのリンク・出典
//
// 下のモデルの計算値（Open-Meteo）とは別物で、こちらは気象庁が発表した「予報」をそのまま出す（気象業務法の許可は要らない）。
// 通信は ctx.api.jma（js/api/jma.js）、天気コードの名前とアイコンは ctx.calc.weather.jmaWeather。設定は js/config.js の jma。

import { weatherIconSvg } from '../../ui/weather-icons.js';
import { escapeHtml } from '../../ui/format.js';
import { createLoader } from '../../core/loader.js';
import { formatShortDateTime } from '../../core/time.js';

const DAY = 86400000;
const WEEK = '日月火水木金土';
const jstDate = (d) => new Date(d.getTime() + 9 * 3600000).toISOString().slice(0, 10);

export function createJmaSection() {
  return {
    mount(el, ctx) {
      el.innerHTML = `
        <h3 class="sub jf-title">気象庁の予報<small class="jf-area"></small></h3>
        <p class="jf-status" role="status" hidden></p>
        <div class="jf-wrap" tabindex="0" aria-label="気象庁の予報（横にスクロールできます）" hidden><ol class="jf-days"></ol></div>
        <p class="note jf-meta"></p>`;
      this.el = el;
      this.$ = (sel) => el.querySelector(sel);
      this.loader = createLoader({
        fetch: (loc, o) => ctx.api.jma.forecast(loc, o),
        maxAgeMin: ctx.config.jma.cacheMin,
        onChange: () => this.update(ctx.store.get(), ctx),
      });
      this.$('.jf-days').addEventListener('click', (e) => {
        const b = e.target.closest('button[data-date]');
        if (!b) return;
        const st = ctx.store.get();
        const from = Date.parse(`${jstDate(st.datetime)}T00:00:00Z`);
        const to = Date.parse(`${b.dataset.date}T00:00:00Z`);
        ctx.store.set({ datetime: new Date(st.datetime.getTime() + Math.round((to - from) / DAY) * DAY), followNow: false });
      });
    },

    update(state, ctx) {
      if (!state.location) return;
      const { config, calc } = ctx;
      const $ = this.$;
      const { lat, lon } = state.location;
      const st = this.loader.ensure(`${lat.toFixed(3)},${lon.toFixed(3)}`, state.location);
      const f = st.data;
      const status = $('.jf-status');
      const show = (text, isError = false) => {
        status.hidden = false;
        status.classList.toggle('is-error', isError);
        status.textContent = text;
        $('.jf-wrap').hidden = true;
        $('.jf-area').textContent = '';
        $('.jf-meta').innerHTML = '';
      };
      if (!f) {
        if (st.loading || !st.error) show('気象庁の予報を読み込んでいます…');
        else show(`気象庁の予報を読み込めませんでした（${st.error.message}）`, true);
        return;
      }
      if (!f.covered) {
        show('この地点は気象庁の予報区の外です（海の上など）。');
        return;
      }
      status.hidden = true;
      $('.jf-wrap').hidden = false;
      $('.jf-area').textContent = `${f.area.name}${f.town ? `（${f.town}）` : ''}`;

      const sel = jstDate(state.datetime);
      const key = `${f.url},${f.reportAt?.getTime()},${sel}`;
      if (this.key !== key) {
        this.key = key;
        $('.jf-days').innerHTML = f.days
          .map((d) => {
            const w = calc.weather.jmaWeather(d.code);
            const dt = new Date(`${d.date}T00:00:00Z`);
            const temps = d.tempMax != null || d.tempMin != null
              ? `<span class="jf-temp"><b class="jf-max">${d.tempMax ?? '—'}</b>/<b class="jf-min">${d.tempMin ?? '—'}</b><small>℃</small></span>`
              : '<span class="jf-temp">—</span>';
            return `<li><button type="button" data-date="${d.date}"${d.date === sel ? ' class="is-sel" aria-current="date"' : ''} title="${escapeHtml(d.text ?? w.label)}">
              <span class="jf-date">${dt.getUTCMonth() + 1}/${dt.getUTCDate()}<small>${WEEK[dt.getUTCDay()]}</small></span>
              ${weatherIconSvg(w.key, { size: 32, title: w.label })}
              <span class="jf-label">${escapeHtml(w.label)}</span>
              <span class="jf-pop">${d.pop != null ? `${d.pop}<small>%</small>` : '—'}</span>
              ${temps}
              ${d.reliability ? `<small class="jf-rel" data-rel="${escapeHtml(d.reliability)}">信頼度 ${escapeHtml(d.reliability)}</small>` : ''}
            </button></li>`;
          })
          .join('');
        const selBtn = $('.jf-days .is-sel');
        if (selBtn) {
          const wrap = $('.jf-wrap');
          wrap.scrollLeft = Math.max(0, selBtn.offsetLeft - wrap.clientWidth / 2 + selBtn.offsetWidth / 2);
        }
      }
      const report = f.reportAt ? `${formatShortDateTime(f.reportAt, config.timeZone)} 発表` : '';
      $('.jf-meta').innerHTML = `％は降水確率、気温は最高/最低。${escapeHtml(f.publishingOffice ?? '')} ${report}${f.tempPoint ? `・気温は${escapeHtml(f.tempPoint)}` : ''}。出典：気象庁「<a href="${escapeHtml(f.pageUrl)}" target="_blank" rel="noopener">天気予報</a>」を加工して作成`;
    },
  };
}
