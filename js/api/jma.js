// 気象庁の天気予報（府県天気予報・週間天気予報）を取ってくる（0.20.0〜）。
//
//   fetchJmaForecast({ lat, lon }, config, { force })
//     → {
//         office: { code, name },          // 予報を出す気象台の区分（例：130000 東京都）
//         area: { code, name },            // 地点の予報区（一次細分区域。例：130010 東京地方）
//         publishingOffice, reportAt,      // 発表した気象台と発表時刻（Date）
//         days: [{ date: 'YYYY-MM-DD', code, text, pop, tempMin, tempMax, reliability, short }],
//                                          // 日ごと。short: true は「今日・明日・明後日」の予報（それ以外は週間予報）
//         pops6h: [{ start: Date, pop }],  // 6時間ごとの降水確率（今日・明日）
//         tempPoint,                       // 気温の地点の名前（例：東京）
//         pageUrl, fetchedAt
//       }
//     地点 → 市区町村（国土地理院の逆ジオコーダー）→ 気象庁の区域表（area.json）で予報区と気象台 → 予報の JSON。
//
// 気象庁のホームページの中で使われているデータで、公式に案内された API ではありません（予告なく変わることがあります）。
// 変わったときは、このファイルだけを直します。設定は js/config.js の jma。

import { getJson, fetchedAt, forget, ApiError } from './http.js';

const DAY = 86400000;

// "2026-12-21T05:00:00+09:00" の日付（日本時間）
const jstDate = (iso) => new Date(new Date(iso).getTime() + 9 * 3600000).toISOString().slice(0, 10);
const jstHour = (iso) => new Date(new Date(iso).getTime() + 9 * 3600000).getUTCHours();
const num = (s) => (s == null || s === '' ? null : Number(s));

async function municipalityCode({ lat, lon }, config) {
  const url = `${config.buildings.reverseGeocodeUrl}?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}`;
  const body = await getJson(url, { cacheMin: 24 * 60, timeoutSec: 10 });
  const cd = body?.results?.muniCd;
  if (cd == null || String(cd).trim() === '') return null;
  return String(cd).trim().padStart(5, '0');
}

// 市区町村コード → { office, area }（area.json の class20s → class15s → class10s → offices）
export function areaOf(muniCd, table) {
  const c20 = table?.class20s?.[`${muniCd}00`];
  if (!c20) return null;
  const c15 = table.class15s?.[c20.parent];
  const c10code = c15?.parent;
  const c10 = table.class10s?.[c10code];
  const officeCode = c10?.parent;
  const office = table.offices?.[officeCode];
  if (!c10 || !office) return null;
  return { office: { code: officeCode, name: office.name }, area: { code: c10code, name: c10.name }, town: c20.name };
}

// 予報の JSON を日ごとにまとめる
export function normalizeJma(body, area) {
  if (!Array.isArray(body) || !body[0]?.timeSeries) throw new ApiError('気象庁の予報のデータの形が想定と違います。');
  const pick = (areas) => areas?.find((a) => a.area?.code === area.code) ?? areas?.[0] ?? null;
  const byDate = new Map();
  const day = (date) => {
    if (!byDate.has(date)) byDate.set(date, { date, code: null, text: null, pop: null, tempMin: null, tempMax: null, reliability: null, short: false });
    return byDate.get(date);
  };

  // ---- 週間予報（先に入れ、今日・明日・明後日の予報で上書きする）
  const week = body[1];
  if (week?.timeSeries?.[0]) {
    const ts = week.timeSeries[0];
    const a = pick(ts.areas);
    ts.timeDefines.forEach((t, i) => {
      const d = day(jstDate(t));
      d.code = a?.weatherCodes?.[i] ?? d.code;
      d.pop = num(a?.pops?.[i]);
      d.reliability = a?.reliabilities?.[i] || null;
    });
    const tt = week.timeSeries[1];
    const p = tt?.areas?.[0];
    tt?.timeDefines?.forEach((t, i) => {
      const d = day(jstDate(t));
      d.tempMin = num(p?.tempsMin?.[i]);
      d.tempMax = num(p?.tempsMax?.[i]);
    });
  }

  // ---- 今日・明日・明後日
  const short = body[0];
  const ts0 = short.timeSeries[0];
  const a0 = pick(ts0?.areas);
  ts0?.timeDefines?.forEach((t, i) => {
    const d = day(jstDate(t));
    d.short = true;
    d.code = a0?.weatherCodes?.[i] ?? d.code;
    d.text = a0?.weathers?.[i]?.replace(/\s+/g, ' ').trim() || null;
  });
  // 6時間ごとの降水確率 → 日ごとの最大
  const ts1 = short.timeSeries[1];
  const a1 = pick(ts1?.areas);
  const pops6h = [];
  ts1?.timeDefines?.forEach((t, i) => {
    const pop = num(a1?.pops?.[i]);
    if (pop == null) return;
    pops6h.push({ start: new Date(t), pop });
    const d = day(jstDate(t));
    d.pop = d.short && d.popFrom6h ? Math.max(d.pop, pop) : pop;
    d.popFrom6h = true;
  });
  // 気温（地点の値。0時＝朝の最低、9時＝日中の最高）
  const ts2 = short.timeSeries[2];
  const a2 = ts2?.areas?.[0];
  ts2?.timeDefines?.forEach((t, i) => {
    const v = num(a2?.temps?.[i]);
    if (v == null) return;
    const d = day(jstDate(t));
    if (jstHour(t) === 0) d.tempMin = v;
    else d.tempMax = v;
  });

  const days = [...byDate.values()].sort((x, y) => (x.date < y.date ? -1 : 1)).map(({ popFrom6h, ...d }) => d);
  return {
    publishingOffice: short.publishingOffice ?? null,
    reportAt: short.reportDatetime ? new Date(short.reportDatetime) : null,
    days,
    pops6h,
    tempPoint: a2?.area?.name ?? week?.timeSeries?.[1]?.areas?.[0]?.area?.name ?? null,
  };
}

export async function fetchJmaForecast(location, config, { force = false } = {}) {
  const j = config.jma;
  const muniCd = await municipalityCode(location, config);
  if (!muniCd) return { covered: false };
  const table = await getJson(j.areaUrl, { cacheMin: j.areaCacheMin, timeoutSec: 15 });
  const place = areaOf(muniCd, table);
  if (!place) return { covered: false };
  const url = j.forecastUrl.replace('{office}', place.office.code);
  if (force) forget(url);
  const body = await getJson(url, { cacheMin: j.cacheMin, timeoutSec: 15 });
  const n = normalizeJma(body, place.area);
  // 過去の日は外す（週間予報の先頭など）
  const yesterday = new Date(Date.now() + 9 * 3600000 - DAY).toISOString().slice(0, 10);
  return {
    covered: true,
    ...place,
    ...n,
    days: n.days.filter((d) => d.date > yesterday || d.short),
    pageUrl: j.pageUrl.replace('{office}', place.office.code),
    url,
    fetchedAt: new Date(fetchedAt(url) ?? Date.now()),
  };
}
