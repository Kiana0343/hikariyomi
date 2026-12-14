// 「夜の空」の図（自作 SVG）。星空・天の川パネルが使います。色は css/figures.css の --nf-… と光の色帯の --band-…。
//
//   nightFigureSvg({ samples, clouds, gcWindows, gcMinAlt, moonFraction, now, timeZone, title })
//     samples   … 10分ごとの { time, phase（光の区分の key）, moonAlt, gcAlt }（js/calc/stars.js の nightPlan に phase を足したもの）
//     clouds    … 1時間ごとの { time, cover（全雲量 %）}。無ければ雲の段は「値なし」
//     gcWindows … 天の川の中心が見える時間帯 [{ start, end, peakTime, peakAlt }]
//     gcMinAlt  … 見えるとみなす高さ（点線で引く）
//
//   横が時刻（日の入り前〜日の出後）、縦が高さ。背景は空の暗さ（光の色帯と同じ色）、
//   金色の線が天の川の中心、青い線が月の高さ。上の段は雲の量（濃いほど多い）。

import { zonedParts, formatTime } from '../core/time.js';
import { PHASE_STYLE } from './light-band.js';

const f = (n) => n.toFixed(1);
const VW = 340;
const X0 = 26;
const X1 = 336;
const CLOUD_Y = 0;
const CLOUD_H = 9;
const TOP = 16; // 高さのグラフの上端
const BOT = 128; // 地平線（0°）の位置
const BELOW = 10; // 地平線の下に見せる深さ（度）

export function nightFigureSvg({ samples, clouds = null, gcWindows = [], gcMinAlt = 10, moonFraction = 0, now = null, timeZone, title = '夜の空' }) {
  if (!samples?.length) return '';
  const from = samples[0].time.getTime();
  const to = samples[samples.length - 1].time.getTime();
  const span = to - from;
  const w = X1 - X0;
  const x = (t) => X0 + ((t - from) / span) * w;
  const maxAlt = Math.max(60, Math.ceil(Math.max(...samples.map((s) => Math.max(s.gcAlt, s.moonAlt))) / 10) * 10);
  const y = (alt) => BOT - (Math.max(-BELOW, alt) / maxAlt) * (BOT - TOP);
  const yBottom = y(-BELOW);
  const out = [];

  // 空の暗さ（10分ごと）
  for (let i = 0; i < samples.length - 1; i++) {
    const a = x(samples[i].time);
    const b = x(samples[i + 1].time);
    out.push(`<rect class="lb-seg ${PHASE_STYLE[samples[i].phase]?.cls ?? 'band-night'}" x="${f(a)}" y="${TOP - 2}" width="${f(b - a + 0.3)}" height="${f(yBottom - TOP + 2)}"/>`);
  }
  // 地平線の下は暗く
  out.push(`<rect class="nf-below" x="${X0}" y="${f(BOT)}" width="${w}" height="${f(yBottom - BOT)}"/>`);

  // 高さの目盛り（30° ごと）と、見えるとみなす高さ
  for (let a = 30; a < maxAlt; a += 30) {
    out.push(`<line class="nf-grid" x1="${X0}" y1="${f(y(a))}" x2="${X1}" y2="${f(y(a))}"/>`);
    out.push(`<text class="nf-axis" x="${X0 - 3}" y="${f(y(a) + 3)}" text-anchor="end">${a}°</text>`);
  }
  out.push(`<line class="nf-min" x1="${X0}" y1="${f(y(gcMinAlt))}" x2="${X1}" y2="${f(y(gcMinAlt))}"/>`);
  out.push(`<text class="nf-axis" x="${X0 - 3}" y="${f(y(gcMinAlt) + 3)}" text-anchor="end">${gcMinAlt}°</text>`);
  out.push(`<line class="nf-horizon" x1="${X0}" y1="${BOT}" x2="${X1}" y2="${BOT}"/>`);
  out.push(`<text class="nf-axis" x="${X0 - 3}" y="${BOT + 3}" text-anchor="end">0°</text>`);

  // 天の川の中心が見える時間帯（帯で示す）
  for (const g of gcWindows) {
    const a = x(g.start);
    const b = x(g.end);
    out.push(`<rect class="nf-gcwin" x="${f(a)}" y="${TOP - 2}" width="${f(Math.max(1, b - a))}" height="${f(BOT - TOP + 2)}"/>`);
  }

  // 線（地平線の下の部分は薄く）
  const line = (get, cls) => {
    const pts = samples.map((s) => `${f(x(s.time))} ${f(y(get(s)))}`);
    return `<path class="${cls}" d="M${pts.join('L')}"/>`;
  };
  const clip = `nf-clip-${Math.random().toString(36).slice(2, 8)}`;
  out.push(`<defs><clipPath id="${clip}"><rect x="${X0}" y="0" width="${w}" height="${BOT}"/></clipPath></defs>`);
  out.push(line((s) => s.moonAlt, 'nf-moon is-below'));
  out.push(line((s) => s.gcAlt, 'nf-gc is-below'));
  out.push(`<g clip-path="url(#${clip})">${line((s) => s.moonAlt, 'nf-moon')}${line((s) => s.gcAlt, 'nf-gc')}</g>`);

  // 線の名前（いちばん高いところの近くに置く。図の外にはみ出さないように）
  const labelAt = (get, text, cls) => {
    let best = samples[0];
    for (const s of samples) if (get(s) > get(best)) best = s;
    if (get(best) <= 0) return '';
    const half = text.length * 5 + 4; // 文字の幅の半分（10px の字）
    const xx = Math.max(X0 + half, Math.min(X1 - half, x(best.time)));
    return `<text class="nf-label ${cls}" x="${f(xx)}" y="${f(y(get(best)) - 5)}" text-anchor="middle">${text}</text>`;
  };
  const labels = [labelAt((s) => s.gcAlt, '天の川の中心', 'is-gc'), labelAt((s) => s.moonAlt, `月（${Math.round(moonFraction * 100)}%）`, 'is-moon')];
  // 2つの名前が重なるときは、月の名前を線の下へ
  if (labels[0] && labels[1]) {
    const m0 = /x="([\d.]+)" y="([\d.]+)"/.exec(labels[0]);
    const m1 = /x="([\d.]+)" y="([\d.]+)"/.exec(labels[1]);
    if (Math.abs(m0[1] - m1[1]) < 70 && Math.abs(m0[2] - m1[2]) < 12) labels[1] = labels[1].replace(`y="${m1[2]}"`, `y="${f(Number(m1[2]) + 18)}"`);
  }
  out.push(...labels);

  // 雲の段
  out.push(`<rect class="hs-bg" x="${X0}" y="${CLOUD_Y}" width="${w}" height="${CLOUD_H}"/>`);
  if (clouds?.some((c) => c.cover != null)) {
    const hourW = (3600000 / span) * w;
    for (const c of clouds) {
      if (c.cover == null || c.time < from - 1800000 || c.time > to + 1800000) continue;
      const a = Math.max(X0, x(c.time) - hourW / 2);
      const b = Math.min(X1, x(c.time) + hourW / 2);
      if (b <= a) continue;
      out.push(`<rect class="nf-cloud" x="${f(a)}" y="${CLOUD_Y}" width="${f(b - a + 0.2)}" height="${CLOUD_H}" fill-opacity="${(0.08 + 0.92 * (c.cover / 100)).toFixed(2)}"/>`);
    }
  } else {
    out.push(`<text class="nf-axis" x="${f((X0 + X1) / 2)}" y="${CLOUD_Y + 7.5}" text-anchor="middle">雲の計算値なし</text>`);
  }
  out.push(`<rect class="cd-frame" x="${X0}" y="${CLOUD_Y}" width="${w}" height="${CLOUD_H}"/>`);
  out.push(`<text class="cd-label" x="${X0 - 3}" y="${CLOUD_Y + 7.5}" text-anchor="end">雲</text>`);

  // 時刻の目盛り（2時間ごと）
  const axisY = yBottom + 11;
  const first = Math.ceil(from / 3600000) * 3600000;
  for (let t = first; t <= to; t += 3600000) {
    const h = zonedParts(new Date(t), timeZone).hour;
    if (h % 2) continue;
    const xx = x(t);
    out.push(`<line class="nf-tick" x1="${f(xx)}" y1="${f(yBottom)}" x2="${f(xx)}" y2="${f(yBottom + 3)}"/>`);
    out.push(`<text class="lb-axis" x="${f(xx)}" y="${f(axisY)}" text-anchor="middle">${h}</text>`);
  }

  if (now && now >= from && now <= to) {
    const xx = x(now);
    out.push(`<line class="lb-now-halo" x1="${f(xx)}" y1="${CLOUD_Y}" x2="${f(xx)}" y2="${f(yBottom)}"/>`);
    out.push(`<line class="lb-now" x1="${f(xx)}" y1="${CLOUD_Y}" x2="${f(xx)}" y2="${f(yBottom)}"/>`);
  }
  out.push(`<rect class="cd-frame" x="${X0}" y="${TOP - 2}" width="${w}" height="${f(yBottom - TOP + 2)}"/>`);

  const gcText = gcWindows.length ? `。天の川の中心が見えるのは ${gcWindows.map((g) => `${formatTime(g.start, timeZone)}〜${formatTime(g.end, timeZone)}`).join('、')}` : '';
  return `<svg class="cd-svg nf-svg" viewBox="0 0 ${VW} ${f(axisY + 3)}" role="img" aria-label="${title}${gcText}" data-from="${from}" data-to="${to}" data-x0="${X0}" data-w="${w}" data-vw="${VW}">${out.join('')}</svg>`;
}
