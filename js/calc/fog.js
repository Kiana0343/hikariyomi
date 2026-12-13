// 霧・雲海の目安（画面には触れません。入力 → 結果を返すだけ）
//
//   profileAt(profileData, i, surface, config)
//     … i 番目の時刻の「空気の縦の並び」：[{ z（海抜 m）, t（℃）, rh（%）, p（hPa。地上は null） }] を低い順に
//       surface … 地上（天気の格子の平均の高さ）の値 { z, t, rh }。無ければ null
//
//   layerOf(profile, config)
//     … いちばん低い「霧・雲の層」（湿度 satRH 以上が続くところ）：
//       { base, top, fromGround（地面から続く霧か）, tooThick（maxTopM より上まで続く）, inversion, dryAbove, aboveRh, tempRise } か null
//
//   fogAt({ profile, siteZ, groundZ, hour }, config)     … 撮影地が霧の中に入る見込み
//   seaAt({ profile, layer, siteZ, hour }, config)       … 撮影地から雲海を見下ろせる見込み
//     → { score, level: { key, label }, position, factors: [{ label, value, effect, text }] }
//
//   fogDay(...) … 1日ぶんをまとめて（帯の図・時間帯に使う）
//
// 考え方（README「霧・雲海の目安」に図つきで説明しています）
//   - 霧や低い雲は、湿度がほぼ100%の空気の層。上に暖かく乾いた空気（逆転層）がふたをすると、層が平らに広がって雲海になる
//   - 撮影地がその層の上面より高ければ雲海を見下ろせ、層の中なら霧の中、層の底より低ければ雲の下（曇り）
//   - 晴れて風の弱い夜は地面が冷え（放射冷却）、明け方に盆地や川沿いで霧ができやすい
// 気圧面の間隔は 200〜300m ほどあるので、層の上面・底は前後の値から直線で推定した「おおよその高さ」です。

import { nearestHourIndex } from './weather.js';

const r0 = (v) => Math.round(v);

// 気圧面の値を、高さの順に並べる
export function profileAt(data, i, surface, config) {
  const pts = [];
  for (const p of config.fog.pressureLevels) {
    const z = data.values[`geopotential_height_${p}hPa`]?.[i];
    const t = data.values[`temperature_${p}hPa`]?.[i];
    const rh = data.values[`relative_humidity_${p}hPa`]?.[i];
    if (z == null || t == null || rh == null) continue;
    pts.push({ z, t, rh, p });
  }
  if (surface && surface.z != null && surface.t != null && surface.rh != null) {
    // 地面より下の気圧面（山の多い所では 1000hPa などが地面の下になる）は除く
    const ground = surface.z;
    const above = pts.filter((q) => q.z > ground + 10);
    return [{ z: ground, t: surface.t, rh: surface.rh, p: null }, ...above].sort((a, b) => a.z - b.z);
  }
  return pts.sort((a, b) => a.z - b.z);
}

// 高さ z の値を、前後の点から直線で求める（範囲の外は端の値）
export function valueAtHeight(profile, z, key) {
  if (!profile.length) return null;
  if (z <= profile[0].z) return profile[0][key];
  for (let k = 1; k < profile.length; k++) {
    const a = profile[k - 1];
    const b = profile[k];
    if (z <= b.z) return a[key] + ((b[key] - a[key]) * (z - a.z)) / (b.z - a.z);
  }
  return profile[profile.length - 1][key];
}

// 湿度が th をまたぐ高さ（a と b の間を直線で）
function crossZ(a, b, th) {
  if (a.rh === b.rh) return (a.z + b.z) / 2;
  const k = (th - a.rh) / (b.rh - a.rh);
  return a.z + Math.max(0, Math.min(1, k)) * (b.z - a.z);
}

export function layerOf(profile, config) {
  const c = config.fog;
  const sat = (q) => q.rh >= c.satRH;
  const start = profile.findIndex((q) => sat(q) && q.z <= c.maxTopM);
  if (start < 0) return null;
  let end = start;
  while (end + 1 < profile.length && sat(profile[end + 1])) end++;
  const base = start === 0 ? profile[0].z : crossZ(profile[start - 1], profile[start], c.satRH);
  const tooThick = end + 1 >= profile.length || profile[end].z > c.maxTopM;
  const top = end + 1 < profile.length ? crossZ(profile[end], profile[end + 1], c.satRH) : profile[end].z;
  // 上面の上：気温が上がる（逆転層）か、湿度が大きく下がる（乾いた空気のふた）か。上面から 600m ほどの範囲を見る
  let tempRise = 0;
  let aboveRh = null;
  for (let k = end; k + 1 < profile.length && profile[k + 1].z <= top + 600; k++) {
    tempRise = Math.max(tempRise, profile[k + 1].t - profile[end].t);
  }
  if (end + 1 < profile.length) aboveRh = profile[end + 1].rh;
  return {
    base,
    top,
    fromGround: start === 0,
    tooThick,
    inversion: tempRise > 0,
    tempRise,
    aboveRh,
    dryAbove: aboveRh != null && profile[end].rh - aboveRh >= c.dryDropRH,
  };
}

export function levelOf(score, config) {
  const lv = config.fog.levels.find((l) => score >= l.min) ?? config.fog.levels[config.fog.levels.length - 1];
  return { key: lv.key, label: lv.label };
}

// 夜で、雲が少ない（放射冷却が効く）か
function radiative(hour, config) {
  return hour?.is_day === 0 && hour.cloud_cover != null && hour.cloud_cover < config.fog.clearPct;
}

// ===== 霧：撮影地が霧の中に入る見込み =====
export function fogAt({ profile, siteZ, groundZ, hour }, config) {
  const c = config.fog;
  if (!profile?.length) return null;
  const z = siteZ ?? groundZ ?? profile[0].z;
  const rh = valueAtHeight(profile, z, 'rh');
  if (rh == null) return null;
  const nearGround = groundZ == null || Math.abs(z - groundZ) < 300;
  const factors = [];
  let score = 0;

  // 1. 撮影地の高さの湿度
  let e;
  let text;
  if (rh >= 98) [e, text, score] = [2, '空気が水分でほぼいっぱい。霧や雲の中に入りやすい', 3];
  else if (rh >= c.satRH) [e, text, score] = [2, '湿度がとても高く、霧になりやすい', 2];
  else if (rh >= c.moistRH) [e, text, score] = [1, '湿度が高め。冷え込むと霧になることがある', 1];
  else [e, text, score] = [-1, '空気が乾いていて、霧になりにくい', 0];
  factors.push({ label: '撮影地の高さの湿度', value: `約 ${r0(rh)}%（海抜 ${r0(z)}m）`, effect: e, text });

  // 2. 風
  const w = hour?.wind_speed_10m;
  if (w != null) {
    if (w < c.calmMs) {
      score += 1;
      factors.push({ label: '風', value: `${w.toFixed(1)}m/s`, effect: 1, text: '風が弱く、霧が流されずに残りやすい' });
    } else if (w >= c.windyMs) {
      score -= 1;
      factors.push({ label: '風', value: `${w.toFixed(1)}m/s`, effect: -1, text: '風が強く、霧が散りやすい' });
    } else factors.push({ label: '風', value: `${w.toFixed(1)}m/s`, effect: 0, text: 'やや風がある' });
  }

  // 3. 放射冷却（地面に近い高さだけ）
  if (nearGround && radiative(hour, config)) {
    score += 1;
    factors.push({ label: '冷え込み', value: `雲量 ${r0(hour.cloud_cover)}%・夜`, effect: 1, text: '晴れた夜で地面が冷え、明け方に霧ができやすい' });
  }

  // 4. 視程・天気（地面に近い高さだけ。モデルが霧を出しているか）
  if (nearGround && hour) {
    const fogCode = hour.weather_code === 45 || hour.weather_code === 48;
    const vis = hour.visibility;
    if (fogCode || (vis != null && vis < 1000)) {
      score += 1;
      factors.push({
        label: 'モデルの霧',
        value: [fogCode ? '天気「霧」' : '', vis != null ? `視程 ${(vis / 1000).toFixed(1)}km` : ''].filter(Boolean).join('・'),
        effect: 2,
        text: '気象モデルの計算でも霧になっている',
      });
    }
  }
  if (!nearGround) {
    factors.push({ label: '高さの違い', value: `格子の平均 ${r0(groundZ)}m`, effect: 0, text: '撮影地は天気の格子の平均の高さと離れているので、地上の霧の計算値は使わず、上空の湿度だけで見ています' });
  }
  return { score, level: levelOf(score, config), rh, z, factors };
}

// ===== 雲海：撮影地から見下ろせる見込み =====
export function seaAt({ profile, layer, siteZ, hour }, config) {
  const c = config.fog;
  if (!profile?.length) return null;
  const factors = [];
  if (siteZ == null) {
    return { score: 0, level: levelOf(-99, config), position: 'unknown', factors: [{ label: '撮影地の標高', value: '—', effect: 0, text: '標高が分からないため、雲海の判定ができません' }] };
  }
  if (!layer) {
    return {
      score: 0,
      level: levelOf(0, config),
      position: 'none',
      factors: [{ label: '霧・雲の層', value: `海抜 ${c.maxTopM}m まで湿度 ${c.satRH}% 未満`, effect: -2, text: '低いところに霧や雲の層が見当たらない' }],
    };
  }
  const layerValue = `底 約 ${r0(layer.base)}m・上面 約 ${r0(layer.top)}m${layer.fromGround ? '（地面から）' : ''}`;
  if (layer.tooThick) {
    return {
      score: 0,
      level: levelOf(0, config),
      position: siteZ < layer.base ? 'below' : 'inside',
      layer,
      factors: [{ label: '霧・雲の層', value: `底 約 ${r0(layer.base)}m・上は ${c.maxTopM}m より上まで`, effect: -2, text: '湿った層が厚く、上まで雲が続いている（雲海の上に出られない）' }],
    };
  }
  // 地面から続く霧で、撮影地が格子の平均より低い谷にあるときは、霧の中とみなす
  if (siteZ < layer.base && !layer.fromGround) {
    return { score: 0, level: levelOf(0, config), position: 'below', layer, factors: [{ label: '霧・雲の層', value: layerValue, effect: -2, text: `撮影地（${r0(siteZ)}m）より上に雲の層がある。見上げると曇り空` }] };
  }
  if (siteZ < layer.top + c.aboveMarginM) {
    // （層の底より低い谷も含む）
    return {
      score: 1,
      level: levelOf(1, config),
      position: 'inside',
      layer,
      factors: [{ label: '霧・雲の層', value: layerValue, effect: -1, text: `撮影地（${r0(siteZ)}m）は層の中。上面より ${r0(layer.top + c.aboveMarginM - siteZ)}m ほど高い場所なら、見下ろせるかもしれない` }],
    };
  }

  // 撮影地が層の上にあるとき
  let score = 2;
  factors.push({ label: '霧・雲の層', value: layerValue, effect: 2, text: `撮影地（${r0(siteZ)}m）は層の上面より ${r0(siteZ - layer.top)}m 高く、見下ろせる位置` });
  if (layer.inversion) {
    score += 1;
    factors.push({ label: '逆転層（暖かい空気のふた）', value: `上面の上で +${layer.tempRise.toFixed(1)}℃`, effect: 1, text: '上の空気の方が暖かく、層が平らに保たれやすい' });
  } else {
    factors.push({ label: '逆転層（暖かい空気のふた）', value: 'なし', effect: -1, text: '上へ行くほど冷えていて、層がわき上がったり崩れたりしやすい' });
  }
  if (layer.dryAbove) {
    score += 1;
    factors.push({ label: '上面の上の湿度', value: `約 ${r0(layer.aboveRh)}%`, effect: 1, text: '上が乾いていて、雲海の上面がくっきりしやすい' });
  } else if (layer.aboveRh != null) {
    factors.push({ label: '上面の上の湿度', value: `約 ${r0(layer.aboveRh)}%`, effect: 0, text: '上もやや湿っていて、上面がぼやけることがある' });
  }
  if (siteZ < c.lowSiteM) {
    score -= 1;
    factors.push({ label: '撮影地の高さ', value: `海抜 ${r0(siteZ)}m`, effect: -1, text: '撮影地が低く、見下ろせる範囲は狭い' });
  }
  const w = hour?.wind_speed_10m;
  if (w != null && w >= c.windyMs) {
    score -= 1;
    factors.push({ label: '風', value: `${w.toFixed(1)}m/s`, effect: -1, text: '風が強く、雲海が乱れやすい' });
  }
  return { score, level: levelOf(score, config), position: 'above', layer, factors };
}

// 1日ぶん（indices の各時刻）の霧・雲海 → [{ i, time, fog, sea, profile, layer }]
//   weatherData … 撮影地の天気（地上の値）。profileData と時刻の並びが違ってもよい（いちばん近い毎正時で合わせる）
export function fogDay({ profileData, weatherData, indices, siteZ, groundZ }, config) {
  return indices.map((i) => {
    const time = profileData.times[i];
    const k = weatherData ? nearestHourIndex(weatherData.times, time) : -1;
    const hour = k >= 0 ? Object.fromEntries(Object.entries(weatherData.values).map(([n, arr]) => [n, arr[k]])) : null;
    const surface = hour && groundZ != null ? { z: groundZ, t: hour.temperature_2m, rh: hour.relative_humidity_2m } : null;
    const profile = profileAt(profileData, i, surface, config);
    if (profile.length < 2) return { i, time, fog: null, sea: null, profile, layer: null, hour };
    const layer = layerOf(profile, config);
    return {
      i,
      time,
      profile,
      layer,
      hour,
      fog: fogAt({ profile, siteZ, groundZ, hour }, config),
      sea: seaAt({ profile, layer, siteZ, hour }, config),
    };
  });
}
