// 霞み・空の抜けの目安（画面には触れません。入力 → 結果を返すだけ）
//
//   hazeAt({ air, hour }, config)
//     air  … その時刻の大気質 { aerosol_optical_depth, pm2_5, pm10, dust }（js/api/air.js の値）
//     hour … その時刻の天気（js/calc/weather.js の hourAt の形。湿度・視程に使う。無くてもよい）
//     → { points（霞みの点）, level: { key, label }, visKm（見通しの計算値）, factors: [{ label, value, effect, text }] }
//       effect は +2〜-2（＋は澄む方向）。参考に並べるだけの項目は null
//
//   visibilityFromAod(aod, config) … エアロゾルの量から、見通しのおおよその距離（km）
//   ridgeContrast(distanceKm, visKm) … その距離の山が、どれだけはっきり見えるか（0〜1）
//
// 考え方
//   - 空が霞むのは、空気中の微粒子（エアロゾル：PM2.5・黄砂・海塩・煙など）が光を散らすため
//   - エアロゾルの量（AOD）は「空の上から下までの微粒子の量」。地上近くの層（厚さ約 1.5km）に集まっているとみなして、
//     光の弱まり方（消散係数）を求め、見通しの距離（コントラストが 2% まで落ちる距離）を出す（コシュミーダーの式）
//   - 湿度が高いと、微粒子が水を吸って大きくなり、白っぽく霞む
// しきい値は js/config.js の haze。

const r0 = (v) => Math.round(v);

// 値がしきい値の並びのどこにあるか（いくつ以上か）→ 0〜しきい値の数
function stepOf(v, ths) {
  if (v == null) return null;
  let n = 0;
  for (const t of ths) if (v >= t) n++;
  return n;
}

export function visibilityFromAod(aod, config) {
  if (aod == null) return null;
  const c = config.haze;
  const beta = Math.max(0, aod) / c.mixingKm + c.rayleighPerKm; // 1km あたりの光の弱まり
  return Math.min(c.maxVisKm, 3.912 / beta);
}

// 距離 d の山の見え方（1＝はっきり、0＝見えない）。見通しの距離で 2% になる
export function ridgeContrast(d, visKm) {
  if (visKm == null) return 1;
  return Math.exp((-3.912 * d) / visKm);
}

export function levelOf(points, config) {
  const lv = config.haze.levels.find((l) => points <= l.max) ?? config.haze.levels[config.haze.levels.length - 1];
  return { key: lv.key, label: lv.label };
}

export function hazeAt({ air, hour }, config) {
  const c = config.haze;
  const aod = air?.aerosol_optical_depth ?? null;
  const pm = air?.pm2_5 ?? null;
  const dust = air?.dust ?? null;
  if (aod == null && pm == null) return null;
  const factors = [];

  // 1. エアロゾルの量
  const aodStep = stepOf(aod, c.aod);
  if (aodStep != null) {
    const words = ['とても少なく、遠くまで澄んで見える', '少なめ。遠くの山もよく見える', 'やや多い。遠くは白っぽくかすむ', '多い。遠くがはっきり霞む', 'とても多い。近くの景色もかすむ'];
    factors.push({ label: 'エアロゾル（微粒子）の量', value: `AOD ${aod.toFixed(2)}`, effect: aodStep <= 1 ? 1 - aodStep : -Math.min(2, aodStep - 1), text: words[aodStep] });
  }
  // 2. PM2.5
  const pmStep = stepOf(pm, c.pm25);
  if (pmStep != null) {
    const words = ['きれいな空気', 'ふつう', 'やや多い', '多い（環境基準の目安を超える）', 'とても多い'];
    factors.push({ label: 'PM2.5（地上付近）', value: `${r0(pm)} μg/m³`, effect: pmStep === 0 ? 1 : pmStep === 1 ? 0 : pmStep === 2 ? -1 : -2, text: words[pmStep] });
  }
  let points = Math.max(aodStep ?? 0, pmStep ?? 0);

  // 3. 黄砂
  const dustStep = stepOf(dust, c.dust);
  if (dustStep != null) {
    if (dustStep > 0) {
      points += dustStep;
      factors.push({ label: '黄砂（ダスト）', value: `${r0(dust)} μg/m³`, effect: -dustStep, text: dustStep >= 2 ? '黄砂が多く、空が黄色っぽく霞む' : '黄砂が混じっている可能性' });
    } else {
      factors.push({ label: '黄砂（ダスト）', value: `${r0(dust)} μg/m³`, effect: 0, text: '黄砂はほとんどない' });
    }
  }

  // 4. 湿気
  const rh = hour?.relative_humidity_2m;
  if (rh != null) {
    if (rh >= c.humidRH && (aod ?? 0) >= c.humidMinAod) {
      points += 1;
      factors.push({ label: '湿度', value: `${r0(rh)}%`, effect: -1, text: '湿気で微粒子が膨らみ、白っぽく霞みやすい' });
    } else {
      factors.push({ label: '湿度', value: `${r0(rh)}%`, effect: 0, text: rh >= c.humidRH ? '湿度は高いが、微粒子が少ない' : '湿気による霞みは小さい' });
    }
  }

  // 5. 見通し（エアロゾルからの計算値と、天気モデルの視程）
  const visKm = visibilityFromAod(aod, config);
  const modelVis = hour?.visibility;
  if (visKm != null || modelVis != null) {
    const parts = [];
    if (visKm != null) parts.push(`エアロゾルから約 ${visKm >= c.maxVisKm ? `${c.maxVisKm}+` : r0(visKm)}km`);
    if (modelVis != null) parts.push(`天気モデルの視程 ${modelVis >= 20000 ? '20+' : (modelVis / 1000).toFixed(1)}km`);
    factors.push({ label: '見通し', value: parts.join('・'), effect: null, text: '霧や雨のときは、天気モデルの視程の方が当てになる' });
  }

  return { points, level: levelOf(points, config), visKm, aod, pm, dust, factors };
}
