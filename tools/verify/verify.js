// 検証ページの本体：reference-data.js の値と、アプリの計算（js/calc/）の結果を比べて表にします。

import { CONFIG } from '../../js/config.js';
import { loadAstronomy, searchMoonPhase } from '../../js/calc/astro-engine.js';
import { sunDay } from '../../js/calc/sun.js';
import { moonDay, moonAge } from '../../js/calc/moon.js';
import { zonedDate, formatTime } from '../../js/core/time.js';
import { SOURCE, PLACES, SUN, MOON, PHASES } from './reference-data.js';

const TZ = CONFIG.timeZone;
const TOL = { timeSec: 60, angle: 0.1, age: 0.1 };

for (const [name, value] of Object.entries(CONFIG.palette)) {
  document.documentElement.style.setProperty(`--c-${name}`, value);
}

// '2026-12-13' と '6:41' → Date（日本時間）
function toDate(dateStr, hm) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [h, min] = hm.split(':').map(Number);
  return zonedDate(y, m, d, h, min, TZ);
}
function noonOf(dateStr) {
  return toDate(dateStr, '12:00');
}

// 比べる：時刻
//   ref: '6:41' か null、ours: Date か null、mode: 'round'（四捨五入の表）か 'floor'（切り捨ての表）
function checkTime(label, dateStr, ref, ours, mode = 'round') {
  if (ref == null || ours == null) {
    const ok = ref == null && ours == null;
    return { label, ref: ref ?? 'なし', ours: ours ? formatTime(ours, TZ, { seconds: true }) : 'なし', diff: '', ok };
  }
  let refDate = toDate(dateStr, ref);
  // 「6:41」は 6:41:00 の前後の時刻をまとめた値なので、その中央と比べる
  if (mode === 'floor') refDate = new Date(refDate.getTime() + 30000);
  const diffSec = (ours - refDate) / 1000;
  return {
    label,
    ref,
    ours: formatTime(ours, TZ, { seconds: true }),
    diff: `${diffSec >= 0 ? '+' : ''}${diffSec.toFixed(0)}秒`,
    ok: Math.abs(diffSec) <= TOL.timeSec,
  };
}

function checkNum(label, ref, ours, tol, digits = 2, unit = '°') {
  if (ref == null || ours == null) {
    return { label, ref: ref ?? 'なし', ours: ours == null ? 'なし' : ours.toFixed(digits), diff: '', ok: ref == null && ours == null };
  }
  const d = ours - ref;
  return {
    label,
    ref: `${ref}${unit}`,
    ours: `${ours.toFixed(digits)}${unit}`,
    diff: `${d >= 0 ? '+' : ''}${d.toFixed(digits)}${unit}`,
    ok: Math.abs(d) <= tol + 1e-9,
  };
}

function runSun() {
  const rows = [];
  for (const r of SUN) {
    const p = PLACES[r.place];
    const day = sunDay(p.lat, p.lon, noonOf(r.date), CONFIG);
    const head = { place: p.name, date: r.date, url: r.url };
    rows.push(
      { ...head, ...checkTime('日の出', r.date, r.rise, day.rise?.time) },
      { ...head, ...checkNum('日の出の方位', r.riseAz, day.rise?.azimuth, TOL.angle) },
      { ...head, ...checkTime('南中', r.date, r.transit, day.transit?.time) },
      { ...head, ...checkNum('南中高度', r.transitAlt, day.transit?.altitude, TOL.angle) },
      { ...head, ...checkTime('日の入り', r.date, r.set, day.set?.time) },
      { ...head, ...checkNum('日の入りの方位', r.setAz, day.set?.azimuth, TOL.angle) },
    );
  }
  return rows;
}

function runMoon() {
  const rows = [];
  for (const r of MOON) {
    const p = PLACES[r.place];
    const day = moonDay(p.lat, p.lon, noonOf(r.date), CONFIG);
    const head = { place: p.name, date: r.date, url: r.url };
    rows.push(
      { ...head, ...checkTime('月の出', r.date, r.rise, day.rise?.time) },
      { ...head, ...checkNum('月の出の方位', r.riseAz, day.rise?.azimuth, TOL.angle) },
      { ...head, ...checkTime('南中', r.date, r.transit, day.transit?.time) },
      { ...head, ...checkNum('南中高度', r.transitAlt, day.transit?.altitude, TOL.angle) },
      { ...head, ...checkTime('月の入り', r.date, r.set, day.set?.time) },
      { ...head, ...checkNum('月の入りの方位', r.setAz, day.set?.azimuth, TOL.angle) },
      { ...head, ...checkNum('正午月齢', r.age, moonAge(noonOf(r.date)), TOL.age, 2, '日') },
    );
  }
  return rows;
}

const KIND = { new: { name: '新月（朔）', angle: 0 }, first: { name: '上弦', angle: 90 }, full: { name: '満月（望）', angle: 180 }, last: { name: '下弦', angle: 270 } };

function runPhases() {
  return PHASES.map((r) => {
    const k = KIND[r.kind];
    // 表の時刻の2日前から4日間で、その満ち欠けになる瞬間を探す
    const near = toDate(r.date, r.time);
    const ours = searchMoonPhase(k.angle, new Date(near.getTime() - 2 * 86400000), 4);
    return { place: '（地点によらない）', date: r.date, url: r.url, ...checkTime(k.name, r.date, r.time, ours, 'floor') };
  });
}

function table(title, rows) {
  const pass = rows.filter((r) => r.ok).length;
  const body = rows
    .map(
      (r) => `<tr class="${r.ok ? 'ok' : 'ng'}">
        <td>${r.place}</td><td><a href="${r.url}" target="_blank" rel="noopener">${r.date}</a></td><td>${r.label}</td>
        <td class="num">${r.ref}</td><td class="num">${r.ours}</td><td class="num">${r.diff}</td>
        <td class="mark">${r.ok ? '合格' : '不合格'}</td></tr>`,
    )
    .join('');
  return `<section class="group">
    <h2>${title} <span class="count ${pass === rows.length ? 'ok' : 'ng'}">${pass} / ${rows.length} 合格</span></h2>
    <div class="scroll"><table>
      <thead><tr><th>地点</th><th>日付</th><th>項目</th><th>国立天文台</th><th>ヒカリヨミ</th><th>ずれ</th><th>判定</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>
  </section>`;
}

async function main() {
  const summary = document.getElementById('summary');
  try {
    await loadAstronomy(CONFIG.cdn.astronomy);
  } catch (err) {
    summary.className = 'summary ng';
    summary.textContent = '天文計算のライブラリを読み込めませんでした。通信状態を確認して、開き直してください。';
    console.error(err);
    return;
  }
  const t0 = performance.now();
  const groups = [
    ['太陽：日の出・南中・日の入り', runSun()],
    ['月：月の出・南中・月の入り・月齢', runMoon()],
    ['月の満ち欠け（朔弦望）', runPhases()],
  ];
  const ms = performance.now() - t0;
  const all = groups.flatMap(([, rows]) => rows);
  const pass = all.filter((r) => r.ok).length;
  const ok = pass === all.length;
  summary.className = `summary ${ok ? 'ok' : 'ng'}`;
  summary.innerHTML = `<b>${ok ? 'すべて合格' : '不合格があります'}</b>：${all.length} 項目中 ${pass} 項目が合格
    <small>（比べた値：${SOURCE.name}、${SOURCE.copied} に書き写し ／ ヒカリヨミ ${CONFIG.version} ／ 計算 ${ms.toFixed(0)} ミリ秒）</small>`;
  document.getElementById('results').innerHTML = groups.map(([t, rows]) => table(t, rows)).join('');
  window.verifyResult = { total: all.length, pass, failed: all.filter((r) => !r.ok) };
}

main();
