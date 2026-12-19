// URL のパラメータ（?lat=…&lon=…）と、アプリの状態とを行き来させます。共有用です。
//
//   readUrlState(location.search, config)
//     … URL から { location, datetime, basemap, zoom, subject, target } を読み取る（書いていない項目は入らない）
//   buildShareUrl(state, config, { zoom })
//     … 今の状態を表す URL を作る（LINE などで送るとき用）
//   clearUrlState(config)
//     … 読み取ったあと、アドレス欄の URL から共有用の項目を取り除く
//
// 項目名は js/config.js の urlParams、日時は config.timeZone（日本時間）で書きます。例：
//   ?lat=35.36060&lon=138.72740&t=2027-01-01T06:30&map=photo&name=富士山&dir=200
//   dir は被写体の向き（面なら正面の向き 200、線なら L45s135h45u45＝線の向き・立ち位置・進行方向・上り。読み書きは js/core/subject.js）
//   tg は撮影地と被写体の「被写体」の地点（tg=35.36060,138.72740、地面からの高さがあれば tg=35.71010,139.81070,634。js/core/target.js）

import { zonedDate, zonedParts } from './time.js';
import { readSubject, writeSubject } from './subject.js';
import { readTarget, writeTarget } from './target.js';

const pad2 = (n) => String(n).padStart(2, '0');

export function readUrlState(search, config) {
  const q = new URLSearchParams(search);
  const k = config.urlParams;
  const out = {};

  const lat = Number(q.get(k.lat));
  const lon = Number(q.get(k.lon));
  if (q.has(k.lat) && q.has(k.lon) && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
    const name = (q.get(k.name) ?? '').trim().slice(0, 80);
    out.location = { lat, lon, source: 'url', ...(name ? { name } : {}) };
  }

  // 日時：2027-01-01T06:30（日本時間）。日付だけ（2027-01-01）なら正午にする
  const t = q.get(k.time);
  const m = t && /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{1,2}):(\d{2}))?$/.exec(t);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const hh = m[4] != null ? Number(m[4]) : 12;
    const mm = m[5] != null ? Number(m[5]) : 0;
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && hh <= 23 && mm <= 59) {
      out.datetime = zonedDate(y, mo, d, hh, mm, config.timeZone);
    }
  }

  const map = q.get(k.basemap);
  if (map && config.basemaps.some((b) => b.id === map)) out.basemap = map;

  const z = Number(q.get(k.zoom));
  if (q.has(k.zoom) && Number.isFinite(z) && z >= 2 && z <= 18) out.zoom = z;

  const sj = readSubject(q.get(k.subject));
  if (sj) out.subject = sj;

  const tg = readTarget(q.get(k.target), config);
  if (tg) out.target = tg;

  return out;
}

// 状態 → URL のパラメータ（文字列。先頭の ? なし）
export function stateToQuery(state, config, { zoom } = {}) {
  const k = config.urlParams;
  const q = new URLSearchParams();
  const loc = state.location;
  if (loc) {
    q.set(k.lat, loc.lat.toFixed(config.urlCoordDigits));
    q.set(k.lon, loc.lon.toFixed(config.urlCoordDigits));
  }
  if (!state.followNow && state.datetime) {
    const p = zonedParts(state.datetime, config.timeZone);
    q.set(k.time, `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}`);
  }
  if (state.basemap && state.basemap !== config.defaultBasemap) q.set(k.basemap, state.basemap);
  if (loc?.name) q.set(k.name, loc.name);
  if (zoom != null) q.set(k.zoom, String(Math.round(zoom * 10) / 10));
  const sj = writeSubject(state.subject);
  if (sj) q.set(k.subject, sj);
  const tg = writeTarget(state.target, config);
  if (tg) q.set(k.target, tg);
  return q.toString();
}

// 共有用の URL（今開いているページの場所を土台にする）
export function buildShareUrl(state, config, opts) {
  const url = new URL(window.location.href);
  url.search = stateToQuery(state, config, opts);
  url.hash = '';
  return url.toString();
}

// 読み取った共有用の項目を、アドレス欄の URL から取り除く（履歴は増やさない）。
//   残しておくと、その URL のまま「ホーム画面に追加」したときに、毎回その日時・地点で開いてしまうため。
//   ページを開き直したときは、端末に保存した「前回見ていた地点」から戻します。
export function clearUrlState(config) {
  const url = new URL(window.location.href);
  let removed = false;
  for (const k of Object.values(config.urlParams)) {
    if (url.searchParams.has(k)) {
      url.searchParams.delete(k);
      removed = true;
    }
  }
  if (!removed) return;
  try {
    history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    /* 置き換えられない環境では何もしない */
  }
}
