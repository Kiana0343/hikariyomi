// 計算層の入口です。パネルには ctx.calc として渡されます。
//
//   ctx.calc.isReady()       … 天文ライブラリの読み込みが終わったか
//   ctx.calc.sun.sunDay(...) … 太陽の計算（js/calc/sun.js）
//   ctx.calc.moon.moonDay(...) … 月の計算（js/calc/moon.js）
//   ctx.calc.light.lightPhases(...) … 1日の光の区分（夜→薄明→ブルー→ゴールデン→昼。js/calc/light-phases.js）
//   ctx.calc.geo.destination(...) … 地図の上の距離と方位（js/calc/geo.js。天文ライブラリなしで使える）
//   ctx.calc.weather.weatherKind(...) … 天気の値の読み取り（天気コードの呼び名、視程・風の区分など。js/calc/weather.js。天文ライブラリなしで使える）
//   ctx.calc.glow.glowForEvent(...) … 朝焼け・夕焼けの目安（js/calc/glow.js。天文ライブラリなしで使える）
//   ctx.calc.fog.fogDay(...) … 霧・雲海の目安（js/calc/fog.js。天文ライブラリなしで使える）
//   ctx.calc.haze.hazeAt(...) … 霞み・空の抜けの目安（js/calc/haze.js。天文ライブラリなしで使える）
//   ctx.calc.stars.nightPlan(...) … 星空・天の川の目安：暗い時間・月明かり・雲・天の川の中心（js/calc/stars.js。天文ライブラリを使う）
//   ctx.calc.aspect.aspectDay(...) … 被写体の向きと光：順光・サイド光・逆光の時間帯、1年の早見表（js/calc/aspect.js。天文ライブラリを使う）
//   ctx.calc.marine.tideExtremes(...) … 海辺の潮位・波：満潮・干潮の時刻、潮名、波の呼び方（js/calc/marine.js。潮名だけ天文ライブラリを使う）
//   ctx.calc.horizon.horizonProfile(...) … 山の稜線（地平線のプロファイル）と、山に隠れる実際の日の出入り・山の影（js/calc/horizon.js。出入りは天文ライブラリを使う）
//   ctx.calc.sightline.sightSection(...) … 撮影地と被写体の2点：距離・方位・高低差・見通し（地形の断面）（js/calc/sightline.js。天文ライブラリなしで使える）
//   ctx.calc.alignment.alignmentSearch(...) … 太陽・月が被写体に重なる日時（ダイヤモンド富士・パール富士）を1年分探す（js/calc/alignment.js。天文ライブラリを使う）
//   ctx.calc.buildings.prepareBuildings(...) … 建物と影：建物の形を地点まわりの平面に直す、影の形、地点が建物の影になる時間帯（js/calc/buildings.js。天文ライブラリなしで使える。太陽の位置は呼ぶ側が渡す）
//   ctx.calc.shade.siteShadeFor(...) … 地点の日陰のまとめ：山の影と建物の影を合わせた時間帯（js/calc/shade.js。天文ライブラリを使う。0.16.1〜）
//   ctx.calc.cautions.lensFogAt(...) … 撮影の注意：レンズの曇り・三脚ブレ（js/calc/cautions.js。天文ライブラリなしで使える）
//
// 天文ライブラリは CDN から読み込むので、少し時間がかかります。
// 読み込みの間も地図は先に動き、終わったらパネルが描き直されます（js/main.js）。

import { loadAstronomy, isLoaded } from './astro-engine.js';
import * as sun from './sun.js';
import * as moon from './moon.js';
import * as light from './light-phases.js';
import * as geo from './geo.js';
import * as weather from './weather.js';
import * as glow from './glow.js';
import * as cautions from './cautions.js';
import * as fog from './fog.js';
import * as haze from './haze.js';
import * as stars from './stars.js';
import * as aspect from './aspect.js';
import * as marine from './marine.js';
import * as horizon from './horizon.js';
import * as sightline from './sightline.js';
import * as alignment from './alignment.js';
import * as buildings from './buildings.js';
import * as shade from './shade.js';

export function createCalc(config) {
  return {
    ready: () => loadAstronomy(config.cdn.astronomy),
    isReady: isLoaded,
    sun,
    moon,
    light,
    geo,
    weather,
    glow,
    cautions,
    fog,
    haze,
    stars,
    aspect,
    marine,
    horizon,
    sightline,
    alignment,
    buildings,
    shade,
  };
}
