// 画面に出すパネルの一覧です。
// 新しいパネルを足すときは：
//   1. js/panels/<名前>/panel.js（必要なら panel.css も）を作る
//   2. 下に import を1行、PANELS に1つ足す
// 並び順は各パネルの order で決まります（ここの順番ではありません）。

import location from './location/panel.js';
import lightTimeline from './light-timeline/panel.js';
import sun from './sun/panel.js';
import moon from './moon/panel.js';
import weather from './weather/panel.js';
import glow from './glow/panel.js';
import cautions from './cautions/panel.js';
import fog from './fog/panel.js';
import haze from './haze/panel.js';
import stars from './stars/panel.js';
import subject from './subject/panel.js';
import marine from './marine/panel.js';
import horizon from './horizon/panel.js';
import target from './target/panel.js';
import buildings from './buildings/panel.js';

export const PANELS = [location, lightTimeline, weather, glow, fog, haze, stars, subject, marine, horizon, target, buildings, cautions, sun, moon];
