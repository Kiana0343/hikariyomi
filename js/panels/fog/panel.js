// 霧・霞みパネル（0.18.1〜。それまでの「霧・雲海」と「霞み・空の抜け」の2つのパネルを1つにしたもの）：
// どちらも「空気の湿り気・汚れで、遠くがどう見えるか」の目安なので、1つのパネルに2つの部分として並べます。
//
//   - 霧・雲海の部分 … ./fog-part.js（雲海・霧の見込みと根拠、空気の縦の断面図、1日の時間帯）
//   - 霞み・空の抜けの部分 … ./haze-part.js（空の抜けの段階・見通し・山の見え方の図・根拠、1日の時間帯、この先の一覧）
//
// まとめ方の仕組みは js/core/combine-panels.js。見た目は同じフォルダの panel.css（2つの部分の分）。

import { combinePanels } from '../../core/combine-panels.js';
import fogPart from './fog-part.js';
import hazePart from './haze-part.js';

export default combinePanels({
  id: 'fog',
  title: '霧・霞み（目安）',
  icon: 'seaOfClouds',
  order: 18.5,
  css: true,
  parts: [
    { panel: fogPart, heading: '霧・雲海', icon: 'seaOfClouds' },
    { panel: hazePart, heading: '霞み・空の抜け', icon: 'haze' },
  ],
});
