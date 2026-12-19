// 被写体パネル（0.18.1〜。それまでの「撮影地と被写体」と「被写体の向きと光」の2つのパネルを1つにしたもの）：
// 被写体について決めること（どこにあるか・どちらを向いているか）と、そこから分かることを1つのパネルにまとめます。
//
//   - 場所の部分 … ./place-part.js（被写体を地図で選ぶ、距離・方位・高低差、見通しと断面図、ダイヤモンド・パールの日）
//   - 向きの部分 … ./aspect-part.js（面・線の向き、順光・サイド光・逆光の時間帯、ゴールデンアワーの光、1年の早見表）
//
// まとめ方の仕組みは js/core/combine-panels.js。見た目は同じフォルダの panel.css（2つの部分の分）。

import { combinePanels } from '../../core/combine-panels.js';
import placePart from './place-part.js';
import aspectPart from './aspect-part.js';

export default combinePanels({
  id: 'subject',
  title: '被写体',
  icon: 'facing',
  order: 18.9,
  css: true,
  parts: [
    { panel: placePart, heading: '場所：撮影地から被写体を見る', icon: 'sight' },
    { panel: aspectPart, heading: '向き：被写体に当たる光', icon: 'facing' },
  ],
  // 畳んだときの1行：まだ決めていない方の「〜すると…が出ます」は、もう片方に中身があれば出さない
  summary([place, aspect]) {
    const prompt = (s) => !s || /^(被写体を選ぶと|向きを決めると)/.test(s.text);
    const has = [place, aspect].filter((s) => !prompt(s));
    if (!has.length) return place || aspect ? { text: '被写体の場所か向きを決めると、見通しや光の当たり方が出ます', opts: {} } : null;
    return { text: has.map((s) => s.text).join('・'), opts: has.find((s) => s.opts?.tone)?.opts ?? {} };
  },
});
