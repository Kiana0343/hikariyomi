// 「海辺」パネルのけあらし・水鏡の部分（0.19.0〜）：海の計算値と地上の天気から出す、撮影の「目安」。
//
//   - けあらし：表示中の時刻の出やすさ（4段階）と根拠（海面水温 − 気温、風）
//   - 水鏡：表示中の日の、干潮の前後 × 日の出・日の入りの前後 × 弱い風 が重なる時間帯
//   - 1日の時間帯：けあらし（1時間ごと）と水鏡の時間帯を帯で並べた図（上に光の色帯）。押すとその時刻へ
//   - この先の日ごとの水鏡の時間帯は、パネルの「この先の潮と波」の表に1行足す（chancesFor）
//
// 計算は ctx.calc.marine.kearashiAt・mirrorChances（js/calc/marine.js）、帯の図は js/ui/hint-strip.js。
// 地上の気温・風は ctx.api.weather（天気パネルと同じ返事を使い回す）。しきい値は js/config.js の marine.kearashi・marine.mirror。
// 決め方の説明は、海辺パネルの「くわしく」に入れる（SCENE_MORE）。

import { icon } from '../../ui/icons.js';
import { hintStripSvg, timeAtClick } from '../../ui/hint-strip.js';
import { escapeHtml } from '../../ui/format.js';
import { createLoader } from '../../core/loader.js';
import { dayRange, formatDate, formatTime, zonedParts } from '../../core/time.js';

const DAY = 86400000;
export const GRADE = {
  best: { mark: '◎', label: '映りやすい', level: 'high' },
  ok: { mark: '○', label: '映る見込み', level: 'good' },
  windy: { mark: '△', label: '風で波立つかも', level: 'fair' },
};
const KIND = { morning: '朝', evening: '夕' };

// 海辺パネルの「くわしく」に入れる、けあらし・水鏡の決め方
export function sceneMore(config) {
  const k = config.marine.kearashi;
  const m = config.marine.mirror;
  return {
    kearashi: [
      '冷えた空気が暖かい海の上に流れ出ると、海面から湯気のように霧が立つ（蒸気霧）。冬のよく晴れた朝に多い',
      `<b>海面水温 − 気温</b>の差で決める：${k.diffSteps.map((d, i) => `${d.min}℃ 以上で「${k.levels[k.levels.length - 2 - i].label}」`).join('、')}（留萌振興局の目安は差 15℃ 以上・風 3〜5m/s）`,
      `風 ${k.windStrongMs}m/s 以上は霧が流されるので1段下げ、${k.windGaleMs}m/s 以上は「ほぼない」。ほぼ無風（${k.windCalmMs}m/s 未満）は少し下げる`,
      `気温が ${k.airWarmC}℃ より高いとき、太陽が ${k.sunHighDeg}° より高いとき（日差しで消える）も1段下げる`,
      '陸から海へ吹く風（陸風）のときに沖へ流れ出やすい。風向きは地形で変わるので入れていない',
    ],
    mirror: [
      `<b>干潮の前後 ${m.lowTideHours} 時間</b>と、<b>日の出・日の入りの前後 ${m.lightMin} 分</b>が重なる時間帯`,
      `その間の風がいちばん強いときで、${m.windBestMs}m/s 以下は ◎、${m.windOkMs}m/s 以下は ○、それより強いと △（水面が波立つ）。波が ${m.waveMaxM}m より高いときも1段下げる`,
      '遠浅の砂浜や潮だまりがあり、干潮で水が薄く残る場所でだけ使える目安。岩場や深い海では映らない',
      '風は天気のモデルの地上10mの値。浜の風は地形で弱くも強くもなる',
    ],
  };
}

export function createSceneSection() {
  return {
    mount(el, ctx) {
      const { config } = ctx;
      el.innerHTML = `
        <h3 class="sub">けあらし・水鏡（目安）</h3>
        <section class="ms-item" data-kind="kearashi">
          <div class="ms-item__head">
            ${icon('seaSmoke', 22)}
            <span class="ms-item__title">けあらし<small>海から湯気のように立つ霧</small></span>
            <b class="ms-item__level"></b>
          </div>
          <p class="ms-item__why"></p>
        </section>
        <section class="ms-item" data-kind="mirror">
          <div class="ms-item__head">
            ${icon('mirror', 22)}
            <span class="ms-item__title">水鏡<small>遠浅の浜の潮だまりに映る</small></span>
            <b class="ms-item__level"></b>
          </div>
          <p class="ms-item__why"></p>
        </section>
        <figure class="fig">
          <div class="ms-day" data-jump></div>
          <figcaption class="fig__legend">
            <span><i class="sw gl-fair"></i>少し・△</span>
            <span><i class="sw gl-good"></i>やや出やすい・○</span>
            <span><i class="sw gl-high"></i>出やすい・◎</span>
          </figcaption>
        </figure>
        <p class="note">${escapeHtml(config.marine.mirrorNote)}</p>`;
      this.el = el;
      this.$ = (sel) => el.querySelector(sel);
      this.cache = { kKey: null, kDay: null, cKey: null, chances: [] };
      this.wx = createLoader({
        fetch: (loc, o) => ctx.api.weather.hourly(loc, o),
        maxAgeMin: config.weather.cacheMin,
        onChange: () => this.onData?.(),
      });
      this.$('.ms-day').addEventListener('click', (e) => {
        const svg = e.currentTarget.querySelector('svg');
        const t = svg && timeAtClick(svg, e.clientX);
        if (t) ctx.store.set({ datetime: t, followNow: false });
      });
    },

    // 地上の天気（気温・風）。取得が終わったら onData を呼ぶ（パネルが描き直す）
    weather(state, ctx) {
      const d = ctx.config.weather.coordDigits;
      const { lat, lon } = state.location;
      return this.wx.ensure(`${lat.toFixed(d)},${lon.toFixed(d)}`, state.location);
    },

    // 水鏡の時間帯（取得した海・天気の値と地点ごとに1回だけ計算）。この先の表でも使う
    chancesFor(state, ctx, data, ext) {
      const { calc, config } = ctx;
      if (!calc.isReady()) return [];
      const wx = this.weather(state, ctx).data;
      const { lat, lon } = state.location;
      const k = `${lat},${lon},${data.url},${data.fetchedAt.getTime()},${wx?.fetchedAt?.getTime() ?? 0}`;
      if (this.cache.cKey === k) return this.cache.chances;
      const tz = config.timeZone;
      const sunEvents = [];
      const last = data.times[data.times.length - 1];
      for (let s = dayRange(data.times[0], tz).start; s < last; s = dayRange(new Date(s.getTime() + DAY * 1.5), tz).start) {
        try {
          const sd = calc.sun.sunDay(lat, lon, new Date(s.getTime() + DAY / 2), config);
          if (sd.rise) sunEvents.push({ kind: 'morning', time: sd.rise.time });
          if (sd.set) sunEvents.push({ kind: 'evening', time: sd.set.time });
        } catch {
          /* 天文の計算ができない日は飛ばす */
        }
      }
      const windAt = wx ? (t) => calc.marine.valueAt(wx.times, wx.values.wind_speed_10m, t) : () => null;
      const waveAt = (t) => calc.marine.valueAt(data.times, data.values.wave_height, t);
      this.cache.chances = calc.marine.mirrorChances({ extremes: ext, sunEvents, windAt, waveAt }, config);
      this.cache.cKey = k;
      return this.cache.chances;
    },

    // けあらしの1日ぶん（1時間ごと）
    kearashiDay(state, ctx, data, wx, day) {
      const { calc, config } = ctx;
      const { lat, lon } = state.location;
      const k = `${lat},${lon},${data.url},${data.fetchedAt.getTime()},${wx.fetchedAt?.getTime() ?? 0},${day.start.getTime()},${calc.isReady()}`;
      if (this.cache.kKey === k) return this.cache.kDay;
      const out = [];
      for (const i of calc.weather.indicesBetween(wx.times, day.start, new Date(day.end.getTime() - 1))) {
        const t = wx.times[i];
        let sunAlt = null;
        if (calc.isReady()) {
          try {
            sunAlt = calc.sun.sunPosition(lat, lon, t, config).altitude;
          } catch {
            sunAlt = null;
          }
        }
        const r = calc.marine.kearashiAt(
          {
            sst: calc.marine.valueAt(data.times, data.values.sea_surface_temperature, t),
            airT: wx.values.temperature_2m[i],
            wind: wx.values.wind_speed_10m[i],
            sunAlt,
          },
          config,
        );
        out.push({ time: t, r });
      }
      this.cache.kDay = out;
      this.cache.kKey = k;
      return out;
    },

    // 描く。戻り値は畳んだときの要点に足す短い文の配列
    render(state, ctx, { data, ext, light }) {
      const { config } = ctx;
      const tz = config.timeZone;
      const $ = this.$;
      const now = state.datetime;
      const day = dayRange(now, tz);
      const wxSt = this.weather(state, ctx);
      const wx = wxSt.data;
      const summary = [];

      // ---- けあらし
      const kBox = this.el.querySelector('[data-kind="kearashi"]');
      let kDay = [];
      if (!wx) {
        kBox.dataset.level = '';
        kBox.querySelector('.ms-item__level').textContent = '—';
        kBox.querySelector('.ms-item__why').textContent = wxSt.loading || !wxSt.error ? '気温と風を取得しています…' : `気温と風を取得できませんでした（${wxSt.error.message}）`;
      } else {
        kDay = this.kearashiDay(state, ctx, data, wx, day);
        const hit = kDay.reduce((b, x) => (!b || Math.abs(x.time - now) < Math.abs(b.time - now) ? x : b), null);
        if (!hit || Math.abs(hit.time - now) > 3600000) {
          kBox.dataset.level = '';
          kBox.querySelector('.ms-item__level').textContent = '—';
          kBox.querySelector('.ms-item__why').textContent = 'この時刻の気温・風の計算値はありません';
        } else {
          const r = hit.r;
          kBox.dataset.level = r.level.key;
          kBox.querySelector('.ms-item__level').textContent = r.level.label;
          const sst = r.factors[0]?.value;
          const wind = r.factors.find((f) => f.label === '風');
          const minus = r.diff >= config.marine.kearashi.diffSteps[0].min ? r.factors.filter((f) => f.effect < 0 && f.label !== '海面水温 − 気温').map((f) => f.text) : [];
          kBox.querySelector('.ms-item__why').innerHTML =
            r.diff == null
              ? escapeHtml(r.factors[0].text)
              : `<span>海と空気の温度差 <b>${escapeHtml(sst)}</b>${wind ? `・風 ${escapeHtml(wind.value)}` : ''}${minus.length ? `。${escapeHtml(minus[0])}` : ''}</span>`;
          if (r.level.key === 'high' || r.level.key === 'good') summary.push(`けあらし ${r.level.label}`);
        }
      }

      // ---- 水鏡（表示中の日）
      const chances = this.chancesFor(state, ctx, data, ext);
      const inDay = chances.filter((c) => c.sunTime >= day.start && c.sunTime < day.end);
      const mBox = this.el.querySelector('[data-kind="mirror"]');
      const order = ['best', 'ok', 'windy'];
      const top = [...inDay].sort((a, b) => order.indexOf(a.grade) - order.indexOf(b.grade))[0];
      if (!ctx.calc.isReady()) {
        mBox.dataset.level = '';
        mBox.querySelector('.ms-item__level').textContent = '—';
        mBox.querySelector('.ms-item__why').textContent = '計算の準備をしています…';
      } else if (!top) {
        mBox.dataset.level = 'poor';
        mBox.querySelector('.ms-item__level').textContent = 'この日はなし';
        const next = chances.find((c) => c.sunTime >= day.end && c.grade !== 'windy');
        mBox.querySelector('.ms-item__why').innerHTML = next
          ? `干潮と日の出・日の入りが重ならない日です。次は <button type="button" class="ms-jump" data-time="${next.sunTime.getTime()}">${dateText(next.sunTime, tz)} ${KIND[next.kind]} ${GRADE[next.grade].mark}</button>`
          : '干潮と日の出・日の入りが重ならない日です';
      } else {
        const g = GRADE[top.grade];
        mBox.dataset.level = g.level;
        mBox.querySelector('.ms-item__level').textContent = `${g.mark} ${KIND[top.kind]}`;
        mBox.querySelector('.ms-item__why').innerHTML = inDay
          .map(
            (c) =>
              `<button type="button" class="ms-jump" data-time="${c.sunTime.getTime()}">${GRADE[c.grade].mark} ${KIND[c.kind]} ${formatTime(c.start, tz)}〜${formatTime(c.end, tz)}</button><small>干潮 ${formatTime(c.low.time, tz)}${c.windMax != null ? `・風 ${c.windMax.toFixed(1)}m/s` : ''}</small>`,
          )
          .join('');
        if (top.grade !== 'windy') summary.push(`水鏡 ${g.mark}${KIND[top.kind]}`);
      }
      for (const b of this.el.querySelectorAll('.ms-jump')) {
        b.onclick = () => ctx.store.set({ datetime: new Date(Number(b.dataset.time)), followNow: false });
      }

      // ---- 1日の帯
      $('.ms-day').innerHTML = hintStripSvg({
        from: day.start,
        to: day.end,
        rows: [
          { label: 'けあらし', palette: 'chance', items: kDay.map((x) => ({ time: x.time, level: x.r.level.key })) },
          { label: '水鏡', palette: 'chance', spans: inDay.map((c) => ({ start: c.start, end: c.end, level: GRADE[c.grade].level })) },
        ],
        lightSegments: light,
        now,
        timeZone: tz,
        title: `${formatDate(day.start, tz, { year: false })}のけあらし・水鏡`,
      });
      return summary;
    },
  };
}

function dateText(t, tz) {
  const p = zonedParts(t, tz);
  return `${p.month}/${p.day}（${'日月火水木金土'[p.weekday]}）`;
}
