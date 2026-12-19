// iPhone のホーム画面から開いたときの起動画面（apple-touch-startup-image）の画像を作る道具です（0.17.0〜）。
// アプリの動作には使いません。ロゴや色を変えたときに作り直します。
//
//   使い方（Node.js と Playwright が入っているパソコンで）:
//     node tools/splash/make-splash.mjs
//   → assets/splash/ に PNG を書き、index.html に貼る <link> の行を表示します（index.html の「起動画面」の所と差し替え）
//
// 画面の大きさ（CSS の幅×高さ・倍率）は iPhone の機種ごとの値です。新しい大きさの iPhone が出たら SIZES に足します。
// 背景は js/config.js の夜の紺（#1C2230）。manifest.webmanifest の background_color と同じにしています。
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Playwright は require で読む（パソコン全体に入れた Playwright も NODE_PATH で見つけられるように）
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'assets/splash');
const BG = '#1C2230';

// [幅, 高さ, 倍率, 機種（覚え書き）]
const SIZES = [
  [375, 667, 2, 'iPhone SE（第2・3世代）・8'],
  [414, 736, 3, 'iPhone 8 Plus'],
  [375, 812, 3, 'iPhone X・XS・11 Pro'],
  [414, 896, 2, 'iPhone XR・11'],
  [414, 896, 3, 'iPhone XS Max・11 Pro Max'],
  [360, 780, 3, 'iPhone 12 mini・13 mini'],
  [390, 844, 3, 'iPhone 12・13・14・16e'],
  [428, 926, 3, 'iPhone 12 Pro Max・13 Pro Max・14 Plus'],
  [393, 852, 3, 'iPhone 14 Pro・15・15 Pro・16'],
  [430, 932, 3, 'iPhone 14 Pro Max・15 Plus・15 Pro Max・16 Plus'],
  [402, 874, 3, 'iPhone 16 Pro・17・17 Pro'],
  [420, 912, 3, 'iPhone Air'],
  [440, 956, 3, 'iPhone 16 Pro Max・17 Pro Max'],
];

// ロゴ（assets/logo/logo.svg の中身から、背景の四角を除いたもの）
const logo = fs.readFileSync(path.join(ROOT, 'assets/logo/logo.svg'), 'utf8').replace(/<rect[^>]*\/>/, '');

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const links = [];
for (const [w, h, dpr, note] of SIZES) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  const size = Math.round(w * 0.42);
  await page.setContent(`<!doctype html><html><body style="margin:0;background:${BG};width:${w}px;height:${h}px;display:grid;place-items:center">
    <div style="width:${size}px;height:${size}px;margin-bottom:${Math.round(h * 0.06)}px">${logo.replace('<svg ', `<svg width="${size}" height="${size}" `)}</div></body></html>`);
  const file = `splash-${w * dpr}x${h * dpr}.png`;
  await page.screenshot({ path: path.join(OUT, file) });
  await page.close();
  links.push(`  <!-- ${note} -->\n  <link rel="apple-touch-startup-image" href="assets/splash/${file}" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)">`);
}
await browser.close();
console.log(links.join('\n'));
