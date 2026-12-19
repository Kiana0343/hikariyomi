// いくつかのパネルを、1つのパネルにまとめる仕組みです（0.18.1〜）。
// 重なっていた機能（霧・雲海と霞み、撮影地と被写体と被写体の向き、山の稜線と建物と影）を、
// 中身はそれぞれのファイルのまま、見出しの付いた「部分」として1つのパネルに並べます。
//
//   import { combinePanels } from '../../core/combine-panels.js';
//   export default combinePanels({
//     id: 'fog', title: '霧・霞み（目安）', icon: 'seaOfClouds', order: 18.5, css: true,
//     parts: [
//       { panel: fogPart, heading: '霧・雲海' },
//       { panel: hazePart, heading: '霞み・空の抜け' },
//     ],
//   });
//
// - 部分は、ふつうのパネルと同じ形のオブジェクト（mount・update・onOpenChange・unmount）。決まりごとは js/core/panel-registry.js
// - 部分ごとに専用の ctx を渡す：要点の1行（setSummary）だけを部分ごとに受け取り、まとめて1行にする。isOpen() はまとめたパネルが開いているか
// - 部分が requiresCalc なら、天文ライブラリの読み込みが終わるまでその部分だけ「準備中」と出す
// - 部分の見た目（CSS）は、まとめたパネルのフォルダの panel.css に入れる
// - 要点の1行：既定では部分の要点を「・」でつなぐ（同じ文は1つに）。summary(list) を渡すと自分で組み立てられる（list は部分ごとの { text, opts } か null）

import { icon as iconSvg } from '../ui/icons.js';

const CALC_WAIT = '計算の準備をしています…';

export function combinePanels({ id, title, icon, order, css = false, parts, summary = null }) {
  const list = parts.map((p) => ({ ...p, sum: null, el: null, msg: null, ctx: null }));

  function joinSummary() {
    const sums = list.map((p) => p.sum);
    if (summary) return summary(sums);
    const has = sums.filter(Boolean);
    if (!has.length) return null;
    const tone = has.find((s) => s.opts?.tone === 'warn') ? 'warn' : (has.find((s) => s.opts?.tone)?.opts.tone ?? null);
    const figure = has.find((s) => s.opts?.figure)?.opts.figure ?? '';
    return { text: [...new Set(has.map((s) => s.text))].join('・'), opts: { tone, figure } }; // 同じ文（「取得しています…」など）は1つに
  }

  return {
    id,
    title,
    icon,
    order,
    css,
    requiresLocation: list.some((p) => p.panel.requiresLocation !== false),
    // 部分ごとに「準備中」を出すので、パネル全体は止めない（読み込みが終わったら描き直す）
    usesCalc: true,
    parts: list.map((p) => p.panel),

    mount(el, ctx) {
      this.ctx = ctx;
      const push = () => {
        const s = joinSummary();
        ctx.setSummary?.(s?.text ?? null, s?.opts);
      };
      el.innerHTML = list
        .map(
          (p, i) => `
        <section class="cp-part" data-part="${i}" aria-labelledby="${id}-part-${i}">
          ${p.heading ? `<h3 class="cp-part__title" id="${id}-part-${i}">${p.icon ? iconSvg(p.icon, 18) : ''}${p.heading}</h3>` : ''}
          <p class="cp-part__msg" hidden></p>
          <div class="cp-part__body"></div>
        </section>`,
        )
        .join('');
      list.forEach((p, i) => {
        const sec = el.querySelector(`[data-part="${i}"]`);
        p.el = sec.querySelector('.cp-part__body');
        p.msg = sec.querySelector('.cp-part__msg');
        p.ctx = Object.create(ctx, {
          setSummary: {
            value: (text, opts = {}) => {
              const next = text == null || text === '' ? null : { text: String(text), opts };
              if (JSON.stringify(next) === JSON.stringify(p.sum)) return;
              p.sum = next;
              push();
            },
          },
        });
        try {
          p.panel.mount?.(p.el, p.ctx);
        } catch (err) {
          console.error(`[panel:${id}/${p.panel.id}] 準備でエラー`, err);
        }
      });
    },

    update(state, ctx, prev) {
      for (const p of list) {
        const wait = p.panel.requiresCalc && !ctx.calc?.isReady?.();
        p.msg.textContent = wait ? CALC_WAIT : '';
        p.msg.hidden = !wait;
        p.el.hidden = wait;
        if (wait) {
          p.ctx.setSummary(null);
          continue;
        }
        try {
          p.panel.update?.(state, p.ctx, prev);
        } catch (err) {
          console.error(`[panel:${id}/${p.panel.id}] 更新でエラー`, err);
        }
      }
    },

    onOpenChange(open) {
      for (const p of list) {
        try {
          p.panel.onOpenChange?.(open, p.ctx);
        } catch (err) {
          console.error(`[panel:${id}/${p.panel.id}] 畳む・開くでエラー`, err);
        }
      }
    },

    unmount() {
      for (const p of list) p.panel.unmount?.(p.ctx);
    },
  };
}
