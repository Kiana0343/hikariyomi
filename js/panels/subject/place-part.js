// 「被写体」パネルの場所の部分（0.18.1〜。それまでの「撮影地と被写体」パネル）：地図のピン（撮影地）と、地図で選んだ「被写体」の2点について、
// 距離・方位・高低差と、2点を結ぶ線の地形の断面から「被写体が見えるか（見通し）」を出します。
//
//   - 被写体は地図をタップして選ぶ（js/ui/map-pick.js）。撮影地と入れ替える・消すこともできる
//   - 距離・方位・高低差・被写体の頂上を見上げる角度（地球の丸みと光の曲がりを入れた見かけの角度）
//   - 見通し：地面まで見える／上の一部だけ見える／見えない（さえぎる地形の位置と、あと何 m 高ければ見えるか）
//   - 断面図：2点のあいだの地形・見通しの線・ぎりぎりの線（js/ui/section-figure.js）
//   - 被写体の高さ（地面から）：塔・ビルなどは標高データに入っていないので、自分で足す
//   - 地図：2点を結ぶ線（地面が見える区間は実線、隠れる区間は点線）と被写体の旗
//   - 太陽・月が被写体に重なる日時（ダイヤモンド富士・パール富士のような撮影計画。0.15.0〜）：
//     表示中の日から1年分を探して一覧に（押すとその日時へ）。計算は ctx.calc.alignment（js/calc/alignment.js）
//
// 被写体は store の target（js/core/target.js）。端末に保存し、共有 URL にも入れる（tg=…）。
// 標高タイル（最大 48 枚）は、このパネルを開いているときだけ読みます（一度読んだ2点は覚えておく）。
// 通信は ctx.api.elevation.section（js/api/elevation.js）、計算は ctx.calc.sightline（js/calc/sightline.js）。設定は js/config.js の target。

import { icon } from '../../ui/icons.js';
import { sectionFigureSvg } from '../../ui/section-figure.js';
import { azimuthName, deg, escapeHtml } from '../../ui/format.js';
import { createLoader } from '../../core/loader.js';
import { moreHtml, bullets } from '../../ui/more.js';
import { dayRange, formatDate, formatTime } from '../../core/time.js';
import { moonSvg } from '../../ui/moon-figure.js';
import { normalizeTarget } from '../../core/target.js';

// 距離：「850m」「12.3km」「128km」
function distText(m) {
  if (m < 1000) return `${Math.round(m)}m`;
  if (m < 100000) return `${(m / 1000).toFixed(1)}km`;
  return `${Math.round(m / 1000)}km`;
}
const meters = (m) => `${Math.round(m).toLocaleString('ja-JP')}m`;
const coordText = (p) => `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;

// 地図の旗（竿の根もとが地点）
const FLAG_SVG =
  '<svg width="22" height="26" viewBox="0 0 22 26" aria-hidden="true"><path class="ov-target__pole" d="M4 24V3"/><path class="ov-target__flag" d="M4 3.5h13l-3.5 4 3.5 4H4z"/><circle class="ov-target__base" cx="4" cy="23.5" r="2.6"/></svg>';

export default {
  id: 'target',
  title: '撮影地と被写体',
  icon: 'sight',
  order: 19.6,
  css: true,
  requiresLocation: true,
  usesCalc: true, // 太陽・月が重なる日の検索に天文計算を使う（読み込みが終わったら描き直す）

  mount(el, ctx) {
    const { config, store } = ctx;
    el.innerHTML = `
      <div class="tg-empty">
        <p class="tg-lead">地図のピンを撮影地として、撮りたい被写体（山の頂上・塔・灯台など）の場所を地図で選ぶと、距離・方位・高低差と、手前の地形に隠れずに見えるかを調べます。</p>
        <button type="button" class="btn btn--primary tg-pick">${icon('pickOnMap', 18)}地図で被写体を選ぶ</button>
      </div>
      <div class="tg-main" hidden>
        <div class="tg-head">
          <p class="tg-where"><span class="tg-where__label">${icon('flag', 16)}被写体</span><span class="tg-where__coord"></span></p>
          <div class="tg-actions">
            <button type="button" class="btn tg-pick">${icon('pickOnMap', 18)}選び直す</button>
            <button type="button" class="btn tg-swap">${icon('swap', 18)}撮影地と入れ替える</button>
            <a class="btn tg-gmaps" target="_blank" rel="noopener">${icon('external', 18)}Googleマップ</a>
            <button type="button" class="tg-clear">被写体を消す</button>
          </div>
        </div>

        <div class="keys tg-keys">
          <div class="key"><span class="key__label">${icon('ruler', 16)}距離</span><span class="key__time tg-dist"></span><span class="key__sub tg-dist-sub"></span></div>
          <div class="key"><span class="key__label">${icon('compassNeedle', 16)}方位</span><span class="key__time tg-az"></span><span class="key__sub tg-az-sub"></span></div>
          <div class="key"><span class="key__label">${icon('updown', 16)}高低差</span><span class="key__time tg-diff"></span><span class="key__sub tg-diff-sub"></span></div>
        </div>

        <p class="tg-status" role="status" hidden></p>
        <div class="tg-sight" hidden>
          <p class="tg-verdict"></p>
          <figure class="fig tg-fig">
            <div class="tg-section"></div>
            <figcaption class="fig__legend">
              <span><i class="sw tg-sw-land"></i>地形</span>
              <span class="tg-legend-water"><i class="sw tg-sw-water"></i>海</span>
              <span><i class="tg-line tg-line--hidden"></i>撮影地から見えない地面</span>
              <span><i class="tg-line tg-line--sight"></i>被写体の頂上への見通し</span>
              <span class="tg-legend-limit"><i class="tg-line tg-line--limit"></i>これより上が見える</span>
              <span class="tg-legend-sea"><i class="tg-line tg-line--sea"></i>海面（地球の丸み）</span>
              <span class="tg-scale"></span>
            </figcaption>
          </figure>

          <h3 class="sub">太陽・月が被写体に重なる日（ダイヤモンド・パール）</h3>
          <p class="tg-al-status"></p>
          <p class="tg-al-warn" hidden></p>
          <ul class="tg-al-list"></ul>
          <div class="tg-al-tools">
            <button type="button" class="tg-al-more" hidden></button>
            <button type="button" class="btn tg-al-again" hidden>${icon('search', 18)}表示中の日から探し直す</button>
          </div>
          <p class="note">◎ 頂上にぴったり　○ 円盤がかかる　△ 少しずれる　★ 続く日のうち、いちばん近い日。押すとその日時へ。</p>
        </div>

        <div class="tg-height">
          <label for="tg-height-input">被写体の高さ（地面から）</label>
          <div class="tg-height__row">
            <button type="button" data-hstep="-10" aria-label="10m 低く">−</button>
            <input id="tg-height-input" type="number" inputmode="numeric" min="0" max="${config.target.maxHeightM}" step="1" />
            <span>m</span>
            <button type="button" data-hstep="10" aria-label="10m 高く">＋</button>
          </div>
          <p class="note">塔・ビル・橋などは地面からの高さを入れる（山なら 0 のまま）。</p>
        </div>
      </div>
      <div class="tg-foot">
        ${moreHtml(
          `<h4>この2点の値</h4><p class="note tg-site"></p><h4>地図の線</h4>${bullets([
            '<i class="map-key__line is-target"></i><b>実線</b>：撮影地と被写体を結ぶ線',
            '<i class="map-key__line is-target-hidden"></i><b>点線</b>：撮影地から地面が見えない区間（手前の地形の陰）',
          ])}<h4>見通しの決め方</h4>${bullets([
            `2点を結ぶ線の上の標高を調べ、目の高さ ${config.horizon.eyeHeightM}m から見上げる角度がいちばん大きい地形で決める`,
            `遠くほど地球の丸みで沈む分と、光の曲がりで少し持ち上がって見える分（係数 ${config.horizon.refractionK}）を入れている`,
            '断面図は、見通しの線がまっすぐになるよう、地球の丸みを2点のあいだの盛り上がりとして描く',
          ])}<h4>ダイヤモンド・パールの印</h4>${bullets([
            '太陽・月の中心が被写体の方位を通る瞬間の、中心の高さと被写体の頂上の高さのずれで分ける',
            `◎ ずれが半径の ${Math.round(config.alignment.justRatio * 100)}% 以内　○ 円盤が頂上にかかる　△ 直径の約2倍まで`,
            '★ は何日か続けて近くを通るときの、いちばん近い日。押すと地図の太陽・月の線が被写体の方を向く',
          ])}<h4>注意</h4>${bullets([escapeHtml(config.target.notice)])}`,
          { title: 'くわしく（2点の値・地図の線・見通しの決め方）' },
        )}
        <p class="note">標高：<a href="https://maps.gsi.go.jp/development/ichiran.html#dem" target="_blank" rel="noopener">国土地理院 標高タイル</a>（基盤地図情報 数値標高モデル）</p>
      </div>`;

    this.$ = (sel) => el.querySelector(sel);
    this.el = el;
    this.ctx = ctx;
    this.progress = null;
    this.cache = { key: null, section: null, heightM: null, result: null };
    this.align = { key: null, from: null, data: null, running: false, showAll: false };
    const rerender = () => this.render(store.get(), ctx);
    this.section = createLoader({
      fetch: ({ from, to }) =>
        ctx.api.elevation.section(from, to, {
          onProgress: (done, total) => {
            this.progress = { done, total };
            this.showProgress();
          },
        }),
      maxAgeMin: 24 * 60,
      onChange: rerender,
    });

    const setTarget = (t) => store.set({ target: normalizeTarget(t, config) });

    // 地図で被写体を選ぶ
    el.querySelectorAll('.tg-pick').forEach((b) =>
      b.addEventListener('click', () => {
        store.set({
          mapPick: {
            prompt: '被写体（撮りたい山の頂上・塔など）の場所をタップしてください',
            onPick: ({ lat, lon }) => {
              const loc = store.get().location;
              if (!loc) return;
              const { distanceM } = ctx.calc.sightline.pairInfo(loc, { lat, lon });
              if (distanceM < config.target.minDistanceM) {
                ctx.toast('撮影地（ピン）に近すぎます。もう少し離れた場所をタップしてください', 4000);
                return;
              }
              const prev = store.get().target;
              // 選び直しのとき、被写体の高さは引き継がない（別の物を選んだはずなので）
              setTarget({ lat, lon, heightM: 0 });
              ctx.toast(prev ? '被写体を選び直しました' : `被写体を決めました（${distText(distanceM)}先）`);
            },
          },
        });
      }),
    );

    // 撮影地と入れ替える
    this.$('.tg-swap').addEventListener('click', () => {
      const { location: loc, target: t } = store.get();
      if (!loc || !t) return;
      store.set({
        location: { lat: t.lat, lon: t.lon, source: 'swap' },
        target: normalizeTarget({ lat: loc.lat, lon: loc.lon, heightM: 0 }, config),
      });
      ctx.toast('撮影地と被写体を入れ替えました');
    });

    this.$('.tg-clear').addEventListener('click', () => store.set({ target: null }));

    // 太陽・月が重なる日：押すとその日時へ
    this.$('.tg-al-list').addEventListener('click', (e) => {
      const b = e.target.closest('[data-time]');
      if (b) store.set({ datetime: new Date(Number(b.dataset.time)), followNow: false });
    });
    this.$('.tg-al-more').addEventListener('click', () => {
      this.align.showAll = !this.align.showAll;
      this.render(store.get(), ctx);
    });
    this.$('.tg-al-again').addEventListener('click', () => {
      this.align.key = null; // 表示中の日から探し直す
      this.render(store.get(), ctx);
    });

    // 被写体の高さ
    const input = this.$('#tg-height-input');
    input.addEventListener('change', () => {
      const t = store.get().target;
      if (!t) return;
      const v = Number(input.value);
      if (input.value === '' || !Number.isFinite(v)) return this.render(store.get(), ctx);
      setTarget({ ...t, heightM: v });
    });
    this.$('.tg-height__row').addEventListener('click', (e) => {
      const b = e.target.closest('[data-hstep]');
      const t = store.get().target;
      if (!b || !t) return;
      setTarget({ ...t, heightM: Math.max(0, (t.heightM ?? 0) + Number(b.dataset.hstep)) });
    });
  },

  onOpenChange(open, ctx) {
    if (open) this.render(ctx.store.get(), ctx);
  },

  update(state, ctx) {
    this.render(state, ctx);
  },

  unmount(ctx) {
    ctx?.overlays.clear('target');
  },

  showProgress() {
    const st = this.$('.tg-status');
    if (st.hidden || !this.progress) return;
    const { done, total } = this.progress;
    st.textContent = `2点のあいだの標高を読み込んでいます…（${done} / ${total}）`;
  },

  render(state, ctx) {
    const { config, calc } = ctx;
    const $ = this.$;
    const loc = state.location;
    const t = state.target;
    if (!loc) return;

    $('.tg-empty').hidden = Boolean(t);
    $('.tg-main').hidden = !t;
    if (!t) {
      ctx.setSummary?.('被写体を選ぶと、距離・方位・見通しを出します');
      ctx.overlays.clear('target');
      this.cache.result = null;
      return;
    }

    const from = { lat: loc.lat, lon: loc.lon };
    const to = { lat: t.lat, lon: t.lon };
    const pair = calc.sightline.pairInfo(from, to);
    const D = pair.distanceM;

    // 被写体の場所
    $('.tg-where__coord').textContent = coordText(t);
    $('.tg-gmaps').href = config.googleMapsUrl(t.lat.toFixed(6), t.lon.toFixed(6));
    const input = $('#tg-height-input');
    if (document.activeElement !== input) input.value = String(t.heightM ?? 0);

    // 距離・方位（標高を読む前でも出せる）
    $('.tg-dist').textContent = distText(D);
    $('.tg-az').textContent = `${Math.round(pair.azimuth)}°`;
    $('.tg-az-sub').textContent = `${azimuthName(pair.azimuth)}の方向`;

    const tooNear = D < config.target.minDistanceM;
    const tooFar = D > config.target.maxDistanceM;
    const open = ctx.isOpen?.() ?? true;
    const key = `${from.lat.toFixed(5)},${from.lon.toFixed(5)}|${to.lat.toFixed(5)},${to.lon.toFixed(5)}`;
    const st = tooNear || tooFar ? { data: null } : open ? this.section.ensure(key, { from, to }) : this.section.status(key);
    const status = $('.tg-status');
    const sight = $('.tg-sight');

    let result = null;
    if (st.data) {
      if (this.cache.section !== st.data || this.cache.heightM !== t.heightM) {
        this.cache = { key, section: st.data, heightM: t.heightM, result: calc.sightline.sightSection(st.data, { heightM: t.heightM }, config) };
      }
      result = this.cache.result;
    }

    if (!result) {
      sight.hidden = true;
      status.hidden = false;
      const err = st.error && !st.loading;
      status.classList.toggle('is-error', Boolean(err));
      status.textContent = tooNear
        ? '撮影地と被写体が近すぎます。'
        : tooFar
          ? `2点が ${Math.round(config.target.maxDistanceM / 1000)}km より離れているので、断面は出しません。`
          : err
            ? st.error.message
            : open
              ? '2点のあいだの標高を読み込んでいます…'
              : '開くと、2点のあいだの地形と見通しを調べます';
      if (st.loading) this.showProgress();
      $('.tg-diff').textContent = '—';
      $('.tg-diff-sub').textContent = '標高を読むと出ます';
      $('.tg-dist-sub').textContent = '2点を結ぶ直線';
      $('.tg-site').textContent = '';
      ctx.setSummary?.(`${distText(D)}・${azimuthName(pair.azimuth)}（${Math.round(pair.azimuth)}°）`);
      this.drawMap(ctx, from, to, null);
      return;
    }
    status.hidden = true;
    sight.hidden = false;

    // 高低差・見上げる角度
    const diff = result.heightDiffM;
    $('.tg-diff').textContent = Math.abs(diff) < 0.5 ? '±0m' : `${diff >= 0 ? '+' : '−'}${meters(Math.abs(diff))}`;
    $('.tg-diff-sub').textContent = result.topAngle >= 0 ? `見上げる角度 ${deg(result.topAngle)}` : `見下ろす角度 ${deg(-result.topAngle)}`;
    $('.tg-dist-sub').textContent = '2点を結ぶ直線';

    // 見通し
    const v = $('.tg-verdict');
    v.dataset.state = result.state;
    const b = result.block;
    // 海面の高さ（標高 1m 未満）なら「水平線」と呼ぶ
    const placeText = (p) => (p.z < 1 ? `${distText(p.d)}先の水平線（海面）` : `${distText(p.d)}先の地形（標高${meters(p.z)}）`);
    const blockText = b ? placeText(b) : '手前の地形';
    let head;
    let body = '';
    const limitText = `被写体の位置では、標高 ${meters(result.limitZ)} より上が見えます。`;
    let sub = '';
    if (result.state === 'full') {
      head = t.heightM ? '被写体の根もとまで見通せます' : '被写体まで見通せます';
      // 余裕：手前の地形の頂をかすめる線が、被写体の地面よりどれだけ下を通るか（被写体そのものの斜面は除く）
      const nr = result.near;
      if (nr && result.toZ - result.nearLimitZ < Math.max(300, (result.topZ - result.eyeZ) * 0.5)) {
        body = `いちばん見通しに迫るのは${placeText(nr)}で、そこをかすめる線は被写体の${t.heightM ? '根もと' : '地面'}の ${meters(result.toZ - result.nearLimitZ)} 下を通ります。`;
      }
    } else if (result.state === 'top') {
      head = `被写体の上の ${meters(result.visibleM)} が見えます`;
      body = `下の ${meters(result.hiddenM)} は、${blockText}に隠れます。`;
      sub = limitText;
    } else {
      head = '被写体は見えません';
      body = `${blockText}に隠れます。被写体があと ${meters(result.shortM)} 高ければ頂上が見えます。`;
      sub = limitText;
    }
    if (result.distanceM >= 5000) sub += `地球の丸みで、被写体の位置は平らな地面より ${meters(result.dropM)} 沈んで見えます。`;
    v.innerHTML = `<b>${escapeHtml(head)}</b>${body ? `<span>${escapeHtml(body)}</span>` : ''}${sub ? `<span class="tg-verdict__sub">${escapeHtml(sub)}</span>` : ''}`;

    // 断面図
    const fig = config.target.figure;
    const { svg, stretch, hasWater } = sectionFigureSvg({ result, width: fig.width, height: fig.height, minSpanM: fig.minSpanM, title: `撮影地から被写体まで ${distText(D)} の地形の断面` });
    $('.tg-section').innerHTML = svg;
    $('.tg-scale').textContent = stretch >= 1.5 ? `縦は横の約${stretch >= 100 ? Math.round(stretch / 10) * 10 : Math.round(stretch)}倍に伸ばしています` : '';
    this.el.querySelector('.tg-legend-limit').hidden = !(b && result.state !== 'full');
    this.el.querySelector('.tg-legend-sea').hidden = !this.el.querySelector('.sl-sea');
    this.el.querySelector('.tg-legend-water').hidden = !hasWater;

    // 標高の出どころ
    const s = st.data;
    const src = (z, source) => (source ? `${meters(z)}（${source.label}）` : `${meters(z)}（${z > 0 ? '10mメッシュから補った値' : '標高データなし。海面の高さ'}）`);
    $('.tg-site').textContent = `撮影地の標高 ${src(s.fromZ, s.fromSource)}、被写体の地面 ${src(s.toZ, s.toSource)}${t.heightM ? `＋高さ ${meters(t.heightM)}` : ''}。2点のあいだは標高タイル ${s.tileCount}枚（1画素 約${Math.round(s.metersPerPixel)}m）で調べました。`;

    // 要点の1行
    const verdictShort = result.state === 'full' ? '見通せる' : result.state === 'top' ? `上の${meters(result.visibleM)}が見える` : '地形に隠れて見えない';
    const nextText = this.renderAlign(state, ctx, result, { from, to, key });
    ctx.setSummary?.(`${distText(D)}・${azimuthName(pair.azimuth)}・${verdictShort}${nextText ? `・${nextText}` : ''}`, { tone: result.state === 'hidden' ? 'warn' : result.state === 'full' ? 'good' : null });

    this.drawMap(ctx, from, to, result);
  },

  // 太陽・月が被写体に重なる日（1年分）。次の重なり（要点の1行用の文字）を返す
  renderAlign(state, ctx, result, { from, key }) {
    const { config, calc, store } = ctx;
    const tz = config.timeZone;
    const cfg = config.alignment;
    const $ = this.$;
    const status = $('.tg-al-status');
    const list = $('.tg-al-list');
    const more = $('.tg-al-more');
    const again = $('.tg-al-again');
    const warn = $('.tg-al-warn');

    // 注意：被写体が見えない、被写体の後ろにもっと高い山がある（山の稜線パネルで計算済みのとき）
    const warns = [];
    if (result.state === 'hidden') warns.push('被写体は手前の地形に隠れて見えないので、重なる時刻になっても見えません。');
    const hz = state.horizon;
    if (hz && hz.key === calc.horizon.profileKey(from)) {
      const ridge = calc.horizon.horizonAt(hz.profile, result.azimuth);
      const far = calc.horizon.distanceAt(hz.profile, result.azimuth) > result.distanceM * 1.05; // 稜線が被写体より向こうにある
      if (far && ridge > result.topAngle + 0.3) warns.push(`被写体の向こうに、もっと高く見える山（見上げる角度 ${deg(ridge)}）があります。重なる時刻には、太陽・月はその山の後ろにあって見えません（山と建物の影パネルの値）。`);
    }
    warn.hidden = !warns.length;
    warn.textContent = warns.join('');

    if (!calc.isReady()) {
      status.textContent = '天文計算の準備をしています…';
      list.innerHTML = '';
      more.hidden = true;
      again.hidden = true;
      return '';
    }

    // 探す（地点・被写体・高さが変わったとき。始まりの日は、そのときの表示中の日）
    const aKey = `${key}|${result.topZ.toFixed(1)}`;
    const al = this.align;
    if (al.key !== aKey) {
      al.key = aKey;
      al.from = dayRange(state.datetime, tz).start;
      al.data = null;
      al.running = true;
      al.showAll = false;
      const sight = { lat: from.lat, lon: from.lon, eyeZ: result.eyeZ, azimuth: result.azimuth, angle: result.topAngle };
      const job = aKey;
      // 画面に「探しています」を出してから計算する（0.2〜0.5秒ほどかかる）
      setTimeout(() => {
        if (al.key !== job) return;
        try {
          al.data = calc.alignment.alignmentSearch(sight, { from: al.from, days: cfg.days }, config);
        } catch (err) {
          console.error(err);
          al.data = { error: true, events: [] };
        }
        al.running = false;
        this.render(store.get(), ctx);
      }, 30);
    }
    if (al.running || !al.data) {
      status.textContent = '1年分の太陽と月の通り道を調べています…';
      list.innerHTML = '';
      more.hidden = true;
      again.hidden = true;
      return '';
    }
    if (al.data.error) {
      status.textContent = '計算できませんでした。';
      return '';
    }

    const { events, to } = al.data;
    const lastDay = new Date(to.getTime() - 1);
    status.textContent = `${formatDate(al.from, tz)}から1年（${formatDate(lastDay, tz)}まで）に、太陽・月の中心が被写体の頂上の近くを通る日です。`;
    again.hidden = !(state.datetime < al.from || state.datetime > to);

    // 出すもの：◎・○の日と、△でも続く日の中でいちばん近い日。「少しずれる日も出す」で全部
    const main = events.filter((e) => e.grade !== 'near' || e.best);
    const shown = (al.showAll ? events : main).slice(0, cfg.listMax);
    const hiddenCount = events.length - main.length;
    more.hidden = hiddenCount === 0;
    more.textContent = al.showAll ? '少しずれる日を隠す' : `少しずれる日も出す（あと${hiddenCount}件）`;

    const mark = { just: '◎', touch: '○', near: '△' };
    const gradeText = { just: '頂上にぴったり', touch: '頂上にかかる', near: '少しずれる' };
    const kindText = (e) => (e.kind === 'rise' ? '昇る' : '沈む');
    const offsetText = (e) => (Math.abs(e.offset) < 0.005 ? '中心が頂上を通る' : `中心が頂上の ${Math.abs(e.offset).toFixed(2)}° ${e.offset > 0 ? '上' : '下'}を通る`);
    list.innerHTML = shown.length
      ? shown
          .map((e) => {
            const name = e.body === 'sun' ? 'ダイヤモンド' : 'パール';
            const ic = e.body === 'sun' ? icon('sun', 18) : moonSvg({ fraction: e.moonFraction ?? 0.5, brightLimbAngle: (e.moonAge ?? 0) < 14.77 ? 270 : 90, size: 18, title: '月の形' });
            const moonNote = e.body === 'moon' ? `・月齢 ${e.moonAge != null ? e.moonAge.toFixed(1) : '—'}（${Math.round((e.moonFraction ?? 0) * 100)}%）${e.sunAltitude > cfg.brightSunDeg ? (e.sunAltitude > 0 ? '・昼（空が明るい）' : '・薄明') : ''}` : '';
            const isNow = Math.abs(state.datetime - e.time) < 30 * 60000;
            return `<li><button type="button" class="tg-al-item tg-al-item--${e.body} is-${e.grade}${isNow ? ' is-now' : ''}" data-time="${e.time.getTime()}">
              <span class="tg-al-mark" aria-label="${gradeText[e.grade]}">${mark[e.grade]}</span>
              <span class="tg-al-icon">${ic}</span>
              <span class="tg-al-main"><b>${escapeHtml(formatDate(e.time, tz))} ${formatTime(e.time, tz)}</b><span>${name}・${kindText(e)}・${gradeText[e.grade]}${e.best ? ' ★' : ''}</span><small>${escapeHtml(offsetText(e) + moonNote)}</small></span>
            </button></li>`;
          })
          .join('')
      : `<li class="tg-al-none">この1年には、太陽・月が被写体の頂上の近く（±${cfg.maxOffsetDeg}°）を通る日がありません。${result.topAngle > 60 ? '被写体を見上げる角度が大きすぎます。' : ''}</li>`;

    // 要点の1行：表示中の時刻より後の、いちばん近い◎・○
    const next = events.find((e) => e.time > state.datetime && e.grade !== 'near');
    return next ? `次の${next.body === 'sun' ? 'ダイヤモンド' : 'パール'} ${formatDate(next.time, tz, { year: false, weekday: false })} ${formatTime(next.time, tz)}` : '';
  },

  // 地図：2点を結ぶ線（地面が見える区間は実線、隠れる区間は点線）と被写体の旗
  drawMap(ctx, from, to, result) {
    const items = [];
    if (result) {
      const { lat, lon } = result.samples;
      result.runs.forEach((r, i) => {
        const span = r.toIndex - r.fromIndex;
        const every = Math.max(1, Math.floor(span / 120));
        const coords = [];
        for (let j = r.fromIndex; j <= r.toIndex; j += every) coords.push([lon[j], lat[j]]);
        if (coords.length && (coords[coords.length - 1][0] !== lon[r.toIndex] || coords[coords.length - 1][1] !== lat[r.toIndex])) coords.push([lon[r.toIndex], lat[r.toIndex]]);
        if (coords.length > 1) items.push({ type: 'line', role: 'target-line', coords, dashed: !r.visible, key: `run${i}` });
      });
    } else {
      const { azimuth, distanceM } = ctx.calc.sightline.pairInfo(from, to);
      items.push({ type: 'line', role: 'target-line', coords: ctx.calc.geo.greatCircle(from.lat, from.lon, azimuth, distanceM, 32), key: 'line' });
    }
    items.push({ type: 'marker', coords: [to.lon, to.lat], html: FLAG_SVG, tone: 'target', key: 'flag' });
    ctx.overlays.set('target', { origin: from, items });
  },
};
