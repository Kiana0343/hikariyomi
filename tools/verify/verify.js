// 検証ページの本体：reference-data.js の値と、アプリの計算（js/calc/）の結果を比べて表にします。

import { CONFIG } from '../../js/config.js';
import { loadAstronomy, searchMoonPhase, BODY, observer, position } from '../../js/calc/astro-engine.js';
import { sunDay } from '../../js/calc/sun.js';
import { moonDay, moonAge } from '../../js/calc/moon.js';
import { horizonProfile, horizonAt, bodyDay, refraction } from '../../js/calc/horizon.js';
import { destination, inverse } from '../../js/calc/geo.js';
import { sightSection, pairInfo } from '../../js/calc/sightline.js';
import { alignmentSearch } from '../../js/calc/alignment.js';
import { prepareBuildings, shadowLength, shadowVector, shadeAt, localToLonLat } from '../../js/calc/buildings.js';
import { ecefToGeodetic, geodeticToEcef } from '../../js/api/b3dm.js';
import { siteShadeFor, buildingKey } from '../../js/calc/shade.js';
import { sunPosition } from '../../js/calc/sun.js';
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

// ===== 山の稜線（0.13.0〜）=====
// 本物の地形の代わりに、式で作った地形（円すいの山・平らな海）で計算し、手計算の角度と比べる。
// あわせて、山の無い海辺の「実際の日の出入り」が、暦（平らな地平線）とほぼ同じになることを確かめる
const RAD = Math.PI / 180;
function syntheticTerrain(lat, lon, heightFn) {
  const fromMercator = (z, px, py) => {
    const w = 256 * 2 ** z;
    const n = Math.PI - (2 * Math.PI * py) / w;
    return { lat: Math.atan(Math.sinh(n)) / RAD, lon: (px / w) * 360 - 180 };
  };
  return {
    lat,
    lon,
    siteZ: heightFn(lat, lon),
    maxZ: 4000,
    sampleMercator: (z, px, py) => {
      const p = fromMercator(z, px, py);
      return heightFn(p.lat, p.lon);
    },
  };
}
const cone = (plat, plon, top, radiusM) => (la, lo) => Math.max(0, top * (1 - inverse(plat, plon, la, lo).distanceM / radiusM));
// 手計算：地形の高さ h（m）、距離 d（m）、目の高さ eye（m）の見かけの角度
function expectedAngle(h, d, eye) {
  const k = CONFIG.horizon.refractionK;
  const R = CONFIG.horizon.earthRadiusM;
  return Math.atan((h - eye - (d * d * (1 - k)) / (2 * R)) / d) / RAD;
}

function runHorizon() {
  const rows = [];
  const site = { lat: 35.5, lon: 138.76 };
  const eye = CONFIG.horizon.eyeHeightM;
  const head = { place: '式で作った地形', date: '—', url: 'https://maps.gsi.go.jp/development/ichiran.html#dem' };
  const cases = [
    ['海（目の高さ1.6m）：水平線の見下ろす角度', () => 0, 90, -Math.sqrt((2 * eye * (1 - CONFIG.horizon.refractionK)) / CONFIG.horizon.earthRadiusM) / RAD],
    ['東南東 10km に 2000m の山', ...(() => { const p = destination(site.lat, site.lon, 120, 10000); return [cone(p.lat, p.lon, 2000, 3000), 120, expectedAngle(2000, 10000, eye)]; })()],
    ['東南東 100km に 3776m の山', ...(() => { const p = destination(site.lat, site.lon, 118, 100000); return [cone(p.lat, p.lon, 3776, 8000), 118, expectedAngle(3776, 100000, eye)]; })()],
    ['標高1000m のとがった山頂：水平線の見下ろす角度', cone(site.lat, site.lon, 1000, 60), 200, -Math.sqrt((2 * (1000 + eye) * (1 - CONFIG.horizon.refractionK)) / CONFIG.horizon.earthRadiusM) / RAD],
  ];
  for (const [label, fn, az, expect] of cases) {
    const prof = horizonProfile(syntheticTerrain(site.lat, site.lon, fn), CONFIG);
    rows.push({ ...head, ...checkNum(`${label}（方位 ${az}°）`, Number(expect.toFixed(3)), horizonAt(prof, az), TOL.angle, 3) });
  }
  // 海辺の実際の日の出入り（山が無い）と、国立天文台の暦
  for (const r of SUN) {
    const p = PLACES[r.place];
    const prof = horizonProfile(syntheticTerrain(p.lat, p.lon, () => 0), CONFIG);
    const day = bodyDay(prof, 'sun', noonOf(r.date), CONFIG);
    const h = { place: `${p.name}（海辺とみなす）`, date: r.date, url: r.url };
    rows.push({ ...h, ...checkTime('実際の日の出', r.date, r.rise, day.rise?.time) }, { ...h, ...checkTime('実際の日の入り', r.date, r.set, day.set?.time) });
  }
  return rows;
}

// 撮影地と被写体の見通し（0.14.0〜）：式で作った地形の上で、手計算と比べる
function runSightline() {
  const rows = [];
  const site = { lat: 35.5, lon: 138.76 };
  const eye = CONFIG.horizon.eyeHeightM;
  const Rp = CONFIG.horizon.earthRadiusM / (1 - CONFIG.horizon.refractionK); // 光の曲がりを入れた見かけの地球の半径
  const c = 1 / (2 * Rp);
  const head = { place: '式で作った地形', date: '—', url: 'https://maps.gsi.go.jp/development/ichiran.html#dem' };
  const section = (to, fn, fromZ, toZ) => ({ from: site, to, metersPerPixel: 10, fromZ, toZ, heightAt: fn });
  // 海の上：目の高さ 1.6m から、D 先の被写体の下が水平線に隠れる高さ =（D − √(2R'h)）² ÷ 2R'
  for (const km of [10, 30, 50, 100]) {
    const D = km * 1000;
    const r = sightSection(section(destination(site.lat, site.lon, 90, D), () => 0, 0, 0), { heightM: 1000 }, CONFIG);
    const expect = (D - Math.sqrt(2 * Rp * eye)) ** 2 / (2 * Rp);
    rows.push({ ...head, ...checkNum(`海の上 ${km}km 先：水平線に隠れる高さ`, Number(expect.toFixed(2)), r.hiddenM, 0.5, 2, 'm') });
  }
  // 100km 先の 3776m の山頂を見上げる角度
  {
    const r = sightSection(section(destination(site.lat, site.lon, 250, 100000), () => 0, 0, 3776), {}, CONFIG);
    rows.push({ ...head, ...checkNum('100km 先の 3776m の山頂を見上げる角度', Number(expectedAngle(3776, 100000, eye).toFixed(3)), r.topAngle, 0.01, 3) });
  }
  // 20km 先の被写体（標高 0m）、10km 先に 500m のとがった尾根：被写体の位置で見える下限の標高
  {
    const to = destination(site.lat, site.lon, 30, 20000);
    const peak = destination(site.lat, site.lon, 30, 10000);
    const r = sightSection(section(to, cone(peak.lat, peak.lon, 500, 1000), 0, 0), { heightM: 1200 }, CONFIG);
    const tanA = (500 - eye) / 10000 - c * 10000;
    const expect = eye + 20000 * (tanA + c * 20000);
    rows.push({ ...head, ...checkNum('10km 先の 500m の尾根の向こう 20km：見える下限の標高', Number(expect.toFixed(1)), r.limitZ, 1, 1, 'm') });
    rows.push({ ...head, ...checkNum('同じ所に高さ 1200m の塔：見えている高さ', Number((1200 - expect).toFixed(1)), r.visibleM, 1, 1, 'm') });
  }
  return rows;
}

// 太陽・月が被写体に重なる日時の検索（0.15.0〜）
//   1. 決めた時刻の太陽・月の方位と見かけの高さに「被写体」を置き、検索でその時刻が見つかるか（1秒以内で合格）
//   2. 参考：田貫湖のダイヤモンド富士（毎年4月20日・8月20日ごろと紹介されている）の日付（±3日で合格。
//      湖岸を 300m 動くと日付が3日ほど変わり、紹介する記事でも 4月20日・4月24日と分かれるため）
function runAlignment() {
  const rows = [];
  const tokyo = { lat: 35.6895, lon: 139.6917 };
  const eyeZ = 40;
  const cases = [
    ['太陽・夕方（高さ 2° ほど）', 'sun', '2027-02-08', '16:55'],
    ['太陽・朝（高さ 10° ほど）', 'sun', '2027-05-15', '5:20'],
    ['月・昇る途中（高さ 5° ほど）', 'moon', '2027-03-22', '18:40'],
    ['月・高い所（高さ 40° ほど）', 'moon', '2027-08-15', '23:00'],
  ];
  const obs = observer(tokyo.lat, tokyo.lon, eyeZ);
  for (const [label, body, date, hm] of cases) {
    const t = toDate(date, hm);
    const p = position(BODY[body], t, obs, { refraction: false });
    const angle = p.altitude + refraction(p.altitude, CONFIG);
    const res = alignmentSearch({ ...tokyo, eyeZ, azimuth: p.azimuth, angle }, { from: new Date(t.getTime() - 2 * 86400000), days: 4, bodies: [body] }, CONFIG);
    const hit = res.events.reduce((best, e) => (!best || Math.abs(e.time - t) < Math.abs(best.time - t) ? e : best), null);
    const h = { place: '東京（式で置いた被写体）', date, url: 'https://eco.mtk.nao.ac.jp/koyomi/' };
    rows.push({ ...h, ...checkNum(`${label}：見つけた時刻のずれ（${hm}）`, 0, hit ? (hit.time - t) / 1000 : null, 1, 1, '秒') });
    rows.push({ ...h, ...checkNum(`${label}：高さのずれ`, 0, hit ? hit.offset : null, 0.01, 3) });
  }
  // 参考：田貫湖（北岸、標高 約660m）から富士山頂（3776m）。ダイヤモンド富士は毎年4月20日・8月20日ごろ
  {
    const site = { lat: 35.3446, lon: 138.5567 };
    const fuji = { lat: 35.360625, lon: 138.727363 };
    const { distanceM, azimuth } = pairInfo(site, fuji);
    const eye = 660 + CONFIG.horizon.eyeHeightM;
    const angle = expectedAngle(3776, distanceM, eye);
    const res = alignmentSearch({ ...site, eyeZ: eye, azimuth, angle }, { from: toDate('2027-01-01', '0:00'), days: 365, bodies: ['sun'] }, CONFIG);
    const url = 'https://gurutabi.gnavi.co.jp/a/a_1976/';
    for (const [md, ref] of [['4月', '2027-04-20'], ['8月', '2027-08-20']]) {
      const best = res.events.filter((e) => e.best && formatTime(e.time, TZ) < '7:00' && Math.abs(e.time - toDate(ref, '6:00')) < 20 * 86400000)[0];
      const diffDays = best ? (best.time - toDate(ref, '6:00')) / 86400000 : null;
      rows.push({ place: '田貫湖（参考）', date: ref, url, ...checkNum(`${md}のダイヤモンド富士：紹介されている日との差（${best ? formatTime(best.time, TZ) : '—'}）`, 0, diffDays == null ? null : Math.round(diffDays), 3, 0, '日') });
    }
  }
  return rows;
}

// 建物と影（0.16.0〜）：影の長さ・地点が影に入る太陽の高さを手計算と比べる。3D Tiles の座標（地球の中心からの xyz）の直し方も
function runBuildings() {
  const rows = [];
  const head = { place: '式で作った建物', date: '—', url: 'https://www.mlit.go.jp/plateau/' };
  // 高さ 10m の建物の影の長さ = 10 ÷ tan(太陽の高さ)
  for (const alt of [15, 30, 45, 60]) {
    const expect = 10 / Math.tan((alt * Math.PI) / 180);
    rows.push({ ...head, ...checkNum(`高さ 10m・太陽の高さ ${alt}°：影の長さ`, Number(expect.toFixed(2)), shadowLength(10, { azimuth: 180, altitude: alt }, CONFIG), 0.01, 2, 'm') });
  }
  // 影の向き：太陽が南西（225°）なら影は北東（45°）
  {
    const v = shadowVector({ azimuth: 225, altitude: 30 }, CONFIG);
    const az = ((Math.atan2(v.x, v.y) * 180) / Math.PI + 360) % 360;
    rows.push({ ...head, ...checkNum('太陽が南西（225°）：影の向き', 45, az, 0.001, 3) });
  }
  // 地点の南 15〜25m に高さ 20m の建物（10m 四方）。太陽が真南のとき、地点が影から出る太陽の高さ = atan(20 ÷ 15)
  {
    const site = { lat: 35.6895, lon: 139.6917 };
    const box = (x0, x1, y0, y1, h) => {
      const v = [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h]];
      const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
      const tri = [];
      for (const t of f) for (const k of t) {
        const [lon, lat] = localToLonLat(site, v[k][0], v[k][1]);
        tri.push(lon, lat, 40 + v[k][2]);
      }
      return { key: 'box', tri: new Float64Array(tri) };
    };
    const model = prepareBuildings([box(-5, 5, -25, -15, 20)], site, CONFIG);
    let lo = 1;
    let hi = 89;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      if (shadeAt(model, 0, 0, shadowVector({ azimuth: 180, altitude: m }, CONFIG)).shaded) lo = m;
      else hi = m;
    }
    const expect = (Math.atan2(20, 15) * 180) / Math.PI;
    rows.push({ ...head, ...checkNum('南 15m の高さ 20m の建物：地点が影から出る太陽の高さ', Number(expect.toFixed(3)), (lo + hi) / 2, 0.01, 3) });
    rows.push({ ...head, ...checkNum('同じ建物の高さ（足元からの屋上の高さ）', 20, model.items[0].top, 0.01, 2, 'm') });
  }
  // 1日の建物の影の時間帯（0.16.1〜。光の色帯・被写体の向きと光パネルに重ねるもの）
  //   地点の南 15〜25m に、東西 1000m・高さ 20m の壁。地点から太陽へ向かう線が壁の箱を通るとき、地点は影
  //   （線が箱に入る点までの水平の距離 s として、s × tan(太陽の高さ) ≤ 20m）。
  //   この式を太陽の位置で細かく解いた時刻と、アプリの時間帯（js/calc/shade.js。三角形を地面に投げる別のやり方）を比べる
  {
    const site = { lat: 35.6895, lon: 139.6917 };
    const tri = [];
    const v = [[-500, -25, 0], [500, -25, 0], [500, -15, 0], [-500, -15, 0], [-500, -25, 20], [500, -25, 20], [500, -15, 20], [-500, -15, 20]];
    const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
    for (const t of f) for (const k of t) {
      const [lon, lat] = localToLonLat(site, v[k][0], v[k][1]);
      tri.push(lon, lat, 40 + v[k][2]);
    }
    const model = prepareBuildings([{ key: 'wall', tri: new Float64Array(tri) }], site, CONFIG);
    const h3 = { place: '式で作った壁（東京・南 15m・高さ 20m）', url: 'https://www.mlit.go.jp/plateau/' };
    const minAlt = CONFIG.buildings.minSunAltDeg;
    const shaded = (t) => {
      const p = sunPosition(site.lat, site.lon, t, CONFIG);
      if (!(p.altitude > minAlt)) return false;
      const ux = Math.sin((p.azimuth * Math.PI) / 180);
      const uy = Math.cos((p.azimuth * Math.PI) / 180);
      // 線（東へ s×ux、北へ s×uy）が x −500〜500・y −25〜−15 の四角に入る距離（slab 法）
      let sIn = 0;
      let sOut = Infinity;
      for (const [u, lo, hi] of [[ux, -500, 500], [uy, -25, -15]]) {
        if (Math.abs(u) < 1e-12) {
          if (lo > 0 || hi < 0) return false;
          continue;
        }
        const a1 = lo / u;
        const a2 = hi / u;
        sIn = Math.max(sIn, Math.min(a1, a2));
        sOut = Math.min(sOut, Math.max(a1, a2));
      }
      return sIn <= sOut && sIn * Math.tan((p.altitude * Math.PI) / 180) <= 20;
    };
    for (const [m, d] of [[3, 20], [12, 19]]) {
      // 3/20（春分の日）は太陽がほぼ真東から昇るので、朝の短い間だけ影（夕方は真西に近く、壁の端の外を通る）。12/19 は日が出ている間ずっと影
      const dateStr = `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const start = zonedDate(2026, m, d, 0, 0, TZ);
      // 式の答え：1分ごとに見て、変わるところを 0.1秒まで詰める
      const edges = [];
      let prev = shaded(start);
      for (let k = 1; k <= 1440; k++) {
        const t = new Date(start.getTime() + k * 60000);
        const cur = shaded(t);
        if (cur !== prev) {
          let lo = t.getTime() - 60000;
          let hi = t.getTime();
          while (hi - lo > 100) {
            const mid = (lo + hi) / 2;
            if (shaded(new Date(mid)) === prev) lo = mid;
            else hi = mid;
          }
          edges.push({ time: new Date(hi), into: cur });
        }
        prev = cur;
      }
      const res = siteShadeFor({ location: site, datetime: new Date(start.getTime() + 12 * 3600000), horizon: null, buildings: { key: buildingKey(site), model, covered: true } }, CONFIG);
      const ours = res.hidden.flatMap((h) => [{ time: h.start, into: true }, { time: h.end, into: false }]);
      edges.forEach((e, i) => {
        const o = ours[i];
        const ok = o && o.into === e.into;
        const diffSec = ok ? (o.time - e.time) / 1000 : null;
        rows.push({
          ...h3,
          date: dateStr,
          label: `${e.into ? '影に入る' : '影から出る'}時刻（${i + 1}つ目の境目）`,
          ref: formatTime(e.time, TZ, { seconds: true }),
          ours: o ? formatTime(o.time, TZ, { seconds: true }) : 'なし',
          diff: diffSec == null ? '' : `${diffSec >= 0 ? '+' : ''}${diffSec.toFixed(0)}秒`,
          ok: ok && Math.abs(diffSec) <= 2,
        });
      });
      rows.push({ ...h3, date: dateStr, ...checkNum('境目の数', edges.length, ours.length, 0, 0, '') });
    }
  }
  // 地球の中心からの xyz（3D Tiles の座標）→ 緯度・経度・高さ（GRS80）
  {
    const h2 = { place: '地球の座標の換算', date: '—', url: 'https://www.gsi.go.jp/sokuchikijun/datum-main.html' };
    rows.push({ ...h2, ...checkNum('赤道・経度0°・高さ0m の x（長半径）', 6378137, geodeticToEcef(0, 0, 0)[0], 0.001, 3, 'm') });
    rows.push({ ...h2, ...checkNum('北極・高さ0m の z（短半径）', 6356752.314, geodeticToEcef(90, 0, 0)[2], 0.001, 3, 'm') });
    const g = ecefToGeodetic(...geodeticToEcef(35.6895, 139.6917, 40));
    rows.push({ ...h2, ...checkNum('東京（高さ 40m）を xyz にして戻したときの高さ', 40, g.h, 0.001, 3, 'm') });
    rows.push({ ...h2, ...checkNum('同じく緯度のずれ（m に直して）', 0, (g.lat - 35.6895) * 111000, 0.001, 4, 'm') });
  }
  return rows;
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
    ['山の稜線：式で作った地形の角度と、海辺の実際の日の出入り', runHorizon()],
    ['撮影地と被写体：式で作った地形の見通し', runSightline()],
    ['太陽・月が被写体に重なる日時（ダイヤモンド・パール）', runAlignment()],
    ['建物と影：影の長さ・向き、影に入る太陽の高さ、1日の影の時間帯、3D Tiles の座標', runBuildings()],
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
