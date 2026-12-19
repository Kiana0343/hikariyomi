// 画面に出すパネルの一覧です。
// 新しいパネルを足すときは：
//   1. js/panels/<名前>/panel.js（必要なら panel.css も）を作る
//   2. 下に import を1行、PANELS に1つ足す
// 並び順は各パネルの order で決まります（ここの順番ではありません）。

import location from './location/panel.js';
import sun from './sun/panel.js';
import moon from './moon/panel.js';
import weather from './weather/panel.js';
import glow from './glow/panel.js';
import fog from './fog/panel.js';
import stars from './stars/panel.js';
import subject from './subject/panel.js';
import marine from './marine/panel.js';
import horizon from './horizon/panel.js';

export const PANELS = [location, sun, weather, glow, fog, stars, subject, marine, horizon, moon];
