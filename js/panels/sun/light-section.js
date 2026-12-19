// 「太陽と光」パネルの光の部分（0.18.0〜。それまでの「光の色帯」パネル）：
// 1日の光の移り変わり（夜→天文薄明→航海薄明→ブルーアワー→ゴールデンアワー→昼→…）を色の帯で見せます。
// パネルとしては登録せず、js/panels/sun/panel.js が mountNow・mountBand・mountList で置き場所を決めて使います。
//
//   - いまの光：表示中の時刻がどの区分か、その区分が終わるまでの時間、次の区分
//   - 1日の色帯：0時〜24時。表示中の時刻の印、日の出・日の入りの印。帯を押すとその時刻へ
//   - 朝の光・夕の光：薄明〜ゴールデンアワーの短い時間を拡大した帯と、境目の時刻
//   - 区分の一覧：押すと、その区分の始まりの時刻へ移る（地図の太陽の向きも一緒に動く）
//   - 山の影（0.13.1〜）・建物の影（0.16.1〜）：山の稜線パネル・建物と影パネルで計算済みなら、
//     日は出ているのに地点が影になる時間帯を帯に斜線で重ねる
//
// 計算は ctx.calc.light（js/calc/light-phases.js）、影は ctx.calc.shade（js/calc/shade.js）、帯の図は js/ui/light-band.js。
// 同じ色帯は時刻バーのタイムスライダーの溝にも描かれます（js/ui/time-control.js）。

import { lightBandSvg, PHASE_STYLE } from '../../ui/light-band.js';
import { formatTime, formatDate, formatDuration } from '../../core/time.js';

const MIN = 60000;
// 2つの時刻の差（分）。画面の時刻と同じく、それぞれを分に丸めてから引く（「16:46–16:56」なら10分）
const minutesBetween = (a, b) => Math.round(b / MIN) - Math.round(a / MIN);
// 朝・夕の拡大図で、最初と最後の境目の外側に足す余白
const ZOOM_PAD_MIN = 12;

export function createLightSection() {
  return {
    // el の中に3つの置き場所（.lt-slot-now・.lt-slot-band・.lt-slot-list）がある前提
    mount(el, ctx) {
      el.querySelector('.lt-slot-now').innerHTML = `
        <div class="lt-now">
          <i class="lt-now__sw"></i>
          <div class="lt-now__text">
            <p class="lt-now__phase"></p>
            <p class="lt-now__range"></p>
            <p class="lt-now__next"></p>
          </div>
        </div>`;
      el.querySelector('.lt-slot-band').innerHTML = `
        <figure class="fig lt-fig">
          <div class="lt-day" data-jump></div>
        </figure>
        <p class="note lt-shade"></p>

        <div class="lt-zooms">
          <figure class="fig lt-zoom">
            <figcaption class="sub">朝の光（拡大）</figcaption>
            <div class="lt-morning" data-jump></div>
          </figure>
          <figure class="fig lt-zoom">
            <figcaption class="sub">夕の光（拡大）</figcaption>
            <div class="lt-evening" data-jump></div>
          </figure>
        </div>`;
      el.querySelector('.lt-slot-list').innerHTML = `
        <h3 class="sub">区分と時刻</h3>
        <ol class="lt-list"></ol>
        <p class="note">帯や一覧を押すと、その時刻に移ります。区分は太陽の中心の高さで決めています：ゴールデンアワー −4°〜+6°、ブルーアワー −6°〜−4°、航海薄明 −12°〜−6°、天文薄明 −18°〜−12°（設定は js/config.js の sunPhases）。</p>`;

      this.$ = (sel) => el.querySelector(sel);
      this.cache = { key: null };
      // 「山の影も入れる」→ 山の稜線パネル、「建物の影も入れる」→ 建物と影パネルを開く
      // （開くと標高・建物を読み込み、計算が済むとここにも斜線が出る）
      this.$('.lt-shade').addEventListener('click', (e) => {
        const b = e.target.closest('[data-open-panel]');
        if (!b) return;
        const s = ctx.store.get();
        ctx.store.set({ panelsOpen: { ...(s.panelsOpen ?? {}), [b.dataset.openPanel]: true } });
      });

      // 帯を押す → その時刻へ。各図の SVG に data-from / data-to（その図の左端・右端の時刻）が入っている
      for (const box of el.querySelectorAll('[data-jump]')) {
        box.addEventListener('click', (e) => {
          const svg = box.querySelector('svg');
          if (!svg) return;
          const r = svg.getBoundingClientRect();
          const k = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
          const from = Number(svg.dataset.from);
          const to = Number(svg.dataset.to);
          // 1分単位にそろえ、24時ちょうどは 23:59 に（同じ日のままにする）
          const t = Math.min(to - MIN, Math.round((from + k * (to - from)) / MIN) * MIN);
          ctx.store.set({ datetime: new Date(t), followNow: false });
        });
      }
      // 一覧の行を押す → その区分の始まりへ。
      // 区分の始まりは秒の付いた時刻なので、分に切り上げて「確実にその区分の中」の時刻にする
      // （切り捨てると、1つ前の区分のまま表示されることがある）
      this.$('.lt-list').addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-start]');
        if (!btn) return;
        const start = Number(btn.dataset.start);
        const end = Number(btn.dataset.end);
        let t = Math.ceil(start / MIN) * MIN;
        if (t >= end) t = (start + end) / 2; // 1分もない短い区分のとき
        ctx.store.set({ datetime: new Date(t), followNow: false });
      });
    },

    // 地点・日付ごとの計算（同じ地点・日付のうちは使い回す）
    dayData(lat, lon, now, ctx) {
      const { config, calc } = ctx;
      const key = `${lat},${lon},${formatDate(now, config.timeZone)}`;
      if (this.cache.key !== key) {
        const phases = calc.light.lightPhases(lat, lon, now, config);
        const sun = calc.sun.sunDay(lat, lon, now, config);
        this.cache = { key, phases, sun, next: null, prev: null };
      }
      return this.cache;
    },

    // 前の日・次の日の区分（日付をまたぐ「夜」の本当の始まり・終わりを知るため。必要なときだけ計算）
    neighbor(which, lat, lon, ctx) {
      const c = this.cache;
      if (!c[which]) {
        const t = which === 'next' ? new Date(c.phases.end.getTime() + MIN) : new Date(c.phases.start.getTime() - MIN);
        c[which] = ctx.calc.light.lightPhases(lat, lon, t, ctx.config).segments;
      }
      return c[which];
    },

    // 帯の下の、山・建物の影の説明（計算済みでなければ「山の影も入れる」「建物の影も入れる」ボタン）
    renderShade(state, ctx, shade) {
      const { calc } = ctx;
      const tz = ctx.config.timeZone;
      const el = this.$('.lt-shade');
      const range = (s) => `${formatTime(s.start, tz)}〜${formatTime(s.end, tz)}`;
      const parts = [];
      if (shade) {
        const sunny = shade.visible.filter((v) => v.end - v.start >= MIN);
        const lit = sunny.length ? `実際に日が当たるのは ${sunny.map(range).join('、')}` : `この日は一日中、${shade.sources}に隠れて日が当たりません`;
        if (shade.merged.length) {
          const lists = [
            shade.ridge?.hidden.length ? `山の影 ${shade.ridge.hidden.map(range).join('、')}` : null,
            shade.building?.spans.length ? `建物の影 ${shade.building.spans.map(range).join('、')}` : null,
          ].filter(Boolean);
          parts.push(`<i class="sw lb-shade-sw"></i> 斜線は日は出ているのに地点が影になる時間（${lists.join('。')}）。${lit}。`);
        } else {
          parts.push(`まわりの${shade.sources}の影に入る時間はありません。${lit}。`);
        }
      } else {
        parts.push('帯は平らな地平線での光です（山や建物の影は入っていません）。');
      }
      // まだ入れていない影
      const opening = (id) => state.panelsOpen?.[id] === true;
      const btn = (id, label, sub) => `<span class="lt-shade__add"><button type="button" class="lt-shade__btn" data-open-panel="${id}">${label}</button><small>${sub}</small></span>`;
      // 山と建物の影パネル（0.18.1〜。山と建物を1つのパネルで読み込む）を開くと、どちらも入る
      const st = calc.shade.buildingStatus(state);
      const needRidge = !shade?.ridge;
      const needBuilding = !shade?.building && st !== 'none';
      if (needRidge || needBuilding) {
        const what = needRidge && needBuilding ? '山と建物の影' : needRidge ? '山の影' : '建物の影';
        parts.push(
          opening('horizon')
            ? `<span class="lt-shade__wait">${what}を計算しています…（山と建物の影パネル）</span>`
            : btn('horizon', `${what}も入れる`, needBuilding ? 'まわりの標高と建物（PLATEAU の対応地域だけ）を読み込みます' : 'まわりの標高を読み込みます'),
        );
      }
      if (!shade?.building && st === 'none') parts.push('<small class="lt-shade__none">建物の影：この地点は PLATEAU（3D都市モデル）の対応地域の外です。</small>');
      el.innerHTML = parts.join(' ');
    },

    update(state, ctx) {
      const { config, calc } = ctx;
      const tz = config.timeZone;
      const { lat, lon } = state.location;
      const now = state.datetime;
      const $ = this.$;
      const { phases, sun } = this.dayData(lat, lon, now, ctx);
      const segs = phases.segments;

      // ===== いまの光 =====
      const i = calc.light.phaseIndexAt(segs, now);
      const cur = segs[i] ?? segs[segs.length - 1];
      // 日付をまたぐ区間は、前の日・次の日の計算で本当の始まり・終わりを求める
      let curStart = cur.start;
      let curEnd = cur.end;
      let next = segs[i + 1];
      if (i === 0) {
        const prev = this.neighbor('prev', lat, lon, ctx);
        const last = prev[prev.length - 1];
        if (last && last.key === cur.key) curStart = last.start;
      }
      if (i === segs.length - 1) {
        const nextDay = this.neighbor('next', lat, lon, ctx);
        if (nextDay[0]?.key === cur.key) {
          curEnd = nextDay[0].end;
          next = nextDay[1];
        } else {
          next = nextDay[0];
        }
      }
      $('.lt-now__sw').className = `lt-now__sw ${PHASE_STYLE[cur.key].cls}`;
      $('.lt-now__phase').textContent = cur.label;
      $('.lt-now__phase').dataset.phase = cur.key;
      const dayMark = (t) => (formatDate(t, tz) === formatDate(now, tz) ? '' : t < now ? '前日 ' : '翌日 ');
      $('.lt-now__range').textContent =
        `${dayMark(curStart)}${formatTime(curStart, tz)}–${dayMark(curEnd)}${formatTime(curEnd, tz)}` +
        `（終わりまで ${formatDuration(minutesBetween(now, curEnd))}）`;
      // 山・建物の影（山の稜線パネル・建物と影パネルで計算済みのときだけ）
      const shade = calc.shade.siteShadeFor(state, config);
      const piece = shade?.hidden.find((h) => now >= h.start && now < h.end);
      const after = piece ? shade.visible.find((v) => v.start >= now && !v.startEdge) : null;
      const afterWord = after ? (piece.by === 'ridge' && !shade.building ? `（${formatTime(after.start, tz)} に稜線から日が出ます）` : `（${formatTime(after.start, tz)} から日が当たります）`) : '';
      $('.lt-now__next').textContent =
        (next ? `次は ${next.label}：${dayMark(next.start)}${formatTime(next.start, tz)} から` : '') + (piece ? `${next ? '。' : ''}地点は${piece.label}です${afterWord}` : '');
      // 畳んだときの要点の材料：いまの光と、その終わり（パネルの要点は js/panels/sun/panel.js がまとめる）
      this.summary = { text: `${cur.label}（〜${dayMark(curEnd)}${formatTime(curEnd, tz)}）`, opts: {
        tone: cur.key === 'golden' || cur.key === 'blue' ? 'good' : null,
        figure: `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="1" y="1" width="12" height="12" rx="3" style="fill:${PHASE_STYLE[cur.key].color}"/></svg>`,
      } };

      // ===== 1日の色帯 =====
      const markers = [
        sun.rise && { time: sun.rise.time, label: `日の出 ${formatTime(sun.rise.time, tz)}` },
        sun.set && { time: sun.set.time, label: `日の入り ${formatTime(sun.set.time, tz)}` },
      ].filter(Boolean);
      $('.lt-day').innerHTML = lightBandSvg({
        segments: segs,
        from: phases.start,
        to: phases.end,
        timeZone: tz,
        now,
        markers,
        ticks: 'hours',
        shade: shade?.merged ?? [],
        title: `1日の光の色帯（${formatDate(now, tz, { year: false })}）`,
      });
      this.renderShade(state, ctx, shade);

      // ===== 朝・夕の拡大 =====
      // 南中（なければ正午）より前の境目を「朝」、後を「夕」とする
      const noon = sun.transit?.time ?? new Date((phases.start.getTime() + phases.end.getTime()) / 2);
      const edges = segs.slice(1).map((s) => s.start);
      const zoom = (sel, list, marker, title) => {
        const box = $(sel);
        box.closest('.lt-zoom').hidden = list.length === 0;
        if (!list.length) {
          box.innerHTML = '';
          return;
        }
        const from = new Date(Math.max(phases.start.getTime(), list[0].getTime() - ZOOM_PAD_MIN * MIN));
        const to = new Date(Math.min(phases.end.getTime(), list[list.length - 1].getTime() + ZOOM_PAD_MIN * MIN));
        box.innerHTML = lightBandSvg({
          segments: segs,
          from,
          to,
          timeZone: tz,
          now,
          markers: marker ? [marker] : [],
          ticks: 'edges',
          shade: shade?.merged ?? [],
          title,
        });
      };
      zoom('.lt-morning', edges.filter((t) => t < noon), markers.find((m) => m.time < noon), '朝の光の色帯（拡大）');
      zoom('.lt-evening', edges.filter((t) => t > noon), markers.find((m) => m.time > noon), '夕の光の色帯（拡大）');

      // ===== 区分の一覧 =====
      $('.lt-list').innerHTML = segs
        .map((s, k) => {
          const isNow = k === i;
          return `<li${isNow ? ' class="is-current"' : ''}><button type="button" data-start="${s.start.getTime()}" data-end="${s.end.getTime()}"${isNow ? ' aria-current="time"' : ''}>
            <i class="sw ${PHASE_STYLE[s.key].cls}"></i>
            <span class="lt-list__name">${s.label}</span>
            <span class="lt-list__time">${formatTime(s.start, tz)}–${k === segs.length - 1 ? '24:00' : formatTime(s.end, tz)}</span>
            <span class="lt-list__len">${formatDuration(minutesBetween(s.start, s.end))}</span>
          </button></li>`;
        })
        .join('');
    },
  };
}
