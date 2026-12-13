// 撮影の注意の目安：レンズの曇り・三脚ブレ（画面には触れません。入力 → 結果を返すだけ）
//
//   lensFogAt(hour, config)  … その時刻のレンズの曇りやすさ
//   shakeAt(hour, config)    … その時刻の三脚ブレの心配
//     hour … js/calc/weather.js の hourAt(...) の形（temperature_2m・dew_point_2m・cloud_cover・wind_speed_10m など）
//     → { level: 'low'|'mid'|'high', label, value, text } （値が足りなければ null）
//
//   hourlyLevels(data, indices, fn, config) … 何時間ぶんかをまとめて（1日の帯の図に使う）
//   warnRuns(items) … 「注意」以上が続く時間帯（いちばん高い段階つき）
//
// しきい値は js/config.js の cautions。
//
// レンズの曇りの考え方
//   レンズの表面の温度が、空気の露点（空気中の水分が水滴になる温度）より下がると曇る。
//   晴れて風の弱い夜は、レンズが空（宇宙）へ熱を逃がして（放射冷却）、空気より 1〜3℃ 冷える。
//   そこで「気温 − 露点」から、その冷え込みの分（coolC）を引いた余裕で判定する。
// 三脚ブレの考え方
//   値は地上 10m の風。三脚の高さではこれより弱いことが多いが、尾根・海辺・橋の上では強いことがある。
//   突風（数秒の強い風）の方がブレに効くので、風速と突風の両方を見る。

import { hourAt } from './weather.js';

const n1 = (v) => (v == null ? '—' : v.toFixed(1));

export function lensFogAt(h, config) {
  const c = config.cautions.lensFog;
  const labels = config.cautions.levels;
  if (h.temperature_2m == null || h.dew_point_2m == null) return null;
  const spread = h.temperature_2m - h.dew_point_2m;
  const night = h.is_day === 0;
  const clear = h.cloud_cover != null && h.cloud_cover < c.clearPct;
  const calm = h.wind_speed_10m != null && h.wind_speed_10m < c.calmMs;
  // 放射冷却：夜で晴れていれば、風が弱いほど強く冷える
  const cool = night && clear ? (calm ? c.coolC : c.coolC / 2) : 0;
  const margin = spread - cool;
  const level = margin <= c.highC ? 'high' : margin <= c.midC ? 'mid' : 'low';
  const parts = [`気温と露点の差 ${n1(spread)}℃`];
  if (cool > 0) parts.push(`晴れた夜の冷え込み −${n1(cool)}℃`);
  let text;
  if (level === 'high') text = 'レンズの温度が露点を下回りやすく、曇りやすい';
  else if (level === 'mid') text = cool > 0 ? '晴れて冷え込むと、レンズが曇ることがある' : '空気が湿っていて、レンズが冷えると曇ることがある';
  else text = '空気が乾いていて、曇る心配は小さい';
  return { level, label: labels[level], value: parts.join('・'), text, spread, margin };
}

export function shakeAt(h, config) {
  const c = config.cautions.shake;
  const labels = config.cautions.levels;
  const w = h.wind_speed_10m;
  const g = h.wind_gusts_10m;
  if (w == null && g == null) return null;
  const level =
    (w ?? 0) >= c.windHigh || (g ?? 0) >= c.gustHigh ? 'high' : (w ?? 0) >= c.windMid || (g ?? 0) >= c.gustMid ? 'mid' : 'low';
  let text;
  if (level === 'high') text = '風が強く、長秒露光や望遠ではブレやすい';
  else if (level === 'mid') text = '突風で揺れることがある。長秒露光や望遠は注意';
  else text = '風は弱く、ブレの心配は小さい';
  return { level, label: labels[level], value: `風速 ${n1(w)}m/s・突風 ${n1(g)}m/s`, text };
}

// indices の各時刻について fn（lensFogAt など）を計算する → [{ i, time, ...結果 }]（値が無い時刻は level: null）
export function hourlyLevels(data, indices, fn, config) {
  return indices.map((i) => {
    const res = fn(hourAt(data, i), config);
    return { i, time: data.times[i], ...(res ?? { level: null }) };
  });
}

// 同じ段階が続く時間帯にまとめる（「21時〜翌5時は要注意」のような説明に使う）
//   → [{ level, from, to }]（to は最後の毎正時 + 1時間）
export function levelRuns(items) {
  const out = [];
  for (const it of items) {
    if (!it.level) continue;
    const last = out[out.length - 1];
    const end = new Date(it.time.getTime() + 3600000);
    if (last && last.level === it.level && last.to.getTime() === it.time.getTime()) last.to = end;
    else out.push({ level: it.level, from: it.time, to: end });
  }
  return out;
}

// 「注意」以上が続く時間帯にまとめる。段階はその中でいちばん高いもの（「0時〜7時 要注意」のように出すため）
//   → [{ level: 'mid'|'high', from, to }]
export function warnRuns(items) {
  const merged = levelRuns(items.map((it) => ({ ...it, level: it.level === 'mid' || it.level === 'high' ? 'warn' : it.level })));
  return merged
    .filter((r) => r.level === 'warn')
    .map((r) => {
      const inside = items.filter((it) => it.time >= r.from && it.time < r.to);
      return { level: inside.some((it) => it.level === 'high') ? 'high' : 'mid', from: r.from, to: r.to };
    });
}
