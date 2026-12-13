// 天気の値を読み取る計算です（画面には触れません）。
// 値は js/api/weather.js が返す形（times と values）をそのまま受け取ります。
// しきい値は js/config.js の weather にまとめてあります。

const HOUR = 3600000;

// WMO の天気コード → 天気の種類（アイコンの名前）と日本語の呼び名
// 表は Open-Meteo の説明（https://open-meteo.com/en/docs の WMO Weather interpretation codes）に従う
const CODES = {
  0: ['clear', '快晴'],
  1: ['mostly-clear', '晴れ'],
  2: ['partly', '晴れ時々曇り'],
  3: ['overcast', '曇り'],
  45: ['fog', '霧'],
  48: ['fog', '霧（霧氷）'],
  51: ['drizzle', '弱い霧雨'],
  53: ['drizzle', '霧雨'],
  55: ['drizzle', '強い霧雨'],
  56: ['freezing', '着氷性の霧雨'],
  57: ['freezing', '強い着氷性の霧雨'],
  61: ['rain', '弱い雨'],
  63: ['rain', '雨'],
  65: ['heavy-rain', '強い雨'],
  66: ['freezing', '着氷性の雨'],
  67: ['freezing', '強い着氷性の雨'],
  71: ['snow', '弱い雪'],
  73: ['snow', '雪'],
  75: ['snow', '強い雪'],
  77: ['snow', '霧雪'],
  80: ['rain', '弱いにわか雨'],
  81: ['rain', 'にわか雨'],
  82: ['heavy-rain', '激しいにわか雨'],
  85: ['snow', 'にわか雪'],
  86: ['snow', '強いにわか雪'],
  95: ['thunder', '雷雨'],
  96: ['thunder', 'ひょうを伴う雷雨'],
  99: ['thunder', '強いひょうを伴う雷雨'],
};

export function weatherKind(code) {
  const hit = CODES[code];
  return hit ? { key: hit[0], label: hit[1] } : { key: 'unknown', label: '不明' };
}

// date にいちばん近い「毎正時」の番号。範囲の外（予報が無い）なら -1
export function nearestHourIndex(times, date) {
  if (!times?.length) return -1;
  const t = date.getTime();
  const first = times[0].getTime();
  const i = Math.round((t - first) / HOUR);
  if (i < 0 || i >= times.length) return -1;
  // 1時間おきに並んでいるはずだが、念のため前後も見て最も近いものを選ぶ
  let best = i;
  for (const k of [i - 1, i + 1]) {
    if (k >= 0 && k < times.length && Math.abs(times[k] - t) < Math.abs(times[best] - t)) best = k;
  }
  return Math.abs(times[best] - t) <= HOUR / 2 ? best : -1;
}

// その時刻の値をまとめて取り出す
export function hourAt(data, i) {
  const out = { time: data.times[i] };
  for (const [name, arr] of Object.entries(data.values)) out[name] = arr[i];
  return out;
}

// from 以上 to 以下（1日の 0時〜24時など）に入る時刻の番号の一覧
export function indicesBetween(times, from, to) {
  const out = [];
  times.forEach((t, i) => {
    if (t >= from && t <= to) out.push(i);
  });
  return out;
}

// 予報のある範囲（気温に値のある最初と最後の時刻）
export function coverage(data) {
  const arr = data.values.temperature_2m ?? [];
  let a = -1;
  let b = -1;
  arr.forEach((v, i) => {
    if (v == null) return;
    if (a < 0) a = i;
    b = i;
  });
  return a < 0 ? null : { from: data.times[a], to: data.times[b] };
}

// 視程（m）→ 見通しの区分
export function visibilityClass(m, th) {
  if (m == null) return null;
  if (m < th.fogM) return { key: 'fog', label: '霧（1km 未満）' };
  if (m < th.mistM) return { key: 'mist', label: 'もや・霞み' };
  if (m < th.clearM) return { key: 'normal', label: 'ふつう' };
  return { key: 'clear', label: '遠くまで見える' };
}

// 風速（m/s）→ 強さの区分
export function windClass(ms, th) {
  if (ms == null) return null;
  if (ms < th.calmMs) return { key: 'calm', label: 'ほぼ無風' };
  if (ms < th.breezyMs) return { key: 'light', label: '弱い' };
  if (ms < th.strongMs) return { key: 'breezy', label: 'やや強い' };
  return { key: 'strong', label: '強い' };
}

// 雲の量（%）→ ことば
export function cloudAmountWord(pct) {
  if (pct == null) return '—';
  if (pct < 10) return 'なし';
  if (pct < 30) return '少し';
  if (pct < 70) return '多め';
  if (pct < 90) return '大部分';
  return '一面';
}

// 気温と露点の差（℃）。小さいほど空気が湿っていて、結露や霧が起きやすい
export function dewSpread(tempC, dewC) {
  if (tempC == null || dewC == null) return null;
  return tempC - dewC;
}

// 風向き（風が吹いてくる向き、北=0°）→ 風が吹いていく向き（地図の矢印用）
export function windToward(fromDeg) {
  return fromDeg == null ? null : (fromDeg + 180) % 360;
}
