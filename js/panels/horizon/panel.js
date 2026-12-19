// 山と建物の影パネル（0.18.1〜。それまでの「山の稜線と日の出入り」と「建物と影」の2つのパネルを1つにしたもの）：
// 地点が「まわりの山」「まわりの建物」の影に入る時間を、1つのパネルで見られるようにします。
//
//   - 山の部分 … ./ridge-part.js（山の稜線のパノラマ、実際の日の出入り・月の出入り、地図の稜線の線）
//   - 建物の部分 … ./buildings-part.js（PLATEAU の建物、表示中の時刻に建物の影か、影の長さの図、地図の建物と影）
//
// 開いたときだけ、標高タイルと建物（対応地域だけ）を読み込みます（ctx.isOpen()）。
// 読み込んだ山・建物は store の horizon・buildings に書き、太陽と光・被写体・朝焼けパネルが影として使います。
// まとめ方の仕組みは js/core/combine-panels.js。見た目は同じフォルダの panel.css（2つの部分の分）。

import { combinePanels } from '../../core/combine-panels.js';
import ridgePart from './ridge-part.js';
import buildingsPart from './buildings-part.js';

export default combinePanels({
  id: 'horizon',
  title: '山と建物の影',
  icon: 'ridge',
  order: 19.5,
  css: true,
  parts: [
    { panel: ridgePart, heading: '山の稜線と日の出入り', icon: 'ridge' },
    { panel: buildingsPart, heading: '建物と影（PLATEAU）', icon: 'building' },
  ],
  // 畳んだときの1行：まだ開いていない（どちらも「開くと…」）ときは1つの文にする
  summary([ridge, bldg]) {
    const notYet = (s) => !s || s.text.startsWith('開くと');
    if (notYet(ridge) && notYet(bldg)) return ridge || bldg ? { text: '開くと、まわりの山と建物から実際の日の出入りと影を計算します', opts: {} } : null;
    const has = [ridge, bldg].filter((s) => s && !notYet(s));
    return { text: has.map((s) => s.text).join('・'), opts: { tone: has.some((s) => s.opts?.tone === 'warn') ? 'warn' : null } };
  },
});
