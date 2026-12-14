// 天文計算ライブラリ（Astronomy Engine）の窓口です。
// アプリの中で Astronomy Engine を直接使うのは、このファイルだけです。
// 将来ライブラリを入れ替えるときは、このファイルの中身だけを書き換えれば、sun.js・moon.js はそのまま使えます。
//
// ここで返す時刻はすべて JavaScript の Date（世界共通の「瞬間」）、角度はすべて「度」です。
// 方位角は北を0°として東回り（東=90°、南=180°、西=270°）。

let A = null;
let loading = null;

// ライブラリを CDN から読み込む（何度呼んでも1回だけ読み込む）
export function loadAstronomy(url) {
  if (!loading) {
    loading = import(url).then((mod) => {
      A = mod;
      return mod;
    });
    loading.catch(() => {
      loading = null; // 失敗したら次に呼ばれたときにもう一度試す
    });
  }
  return loading;
}

export function isLoaded() {
  return A !== null;
}

function lib() {
  if (!A) throw new Error('Astronomy Engine がまだ読み込まれていません');
  return A;
}

// 天体の名前（ライブラリの呼び方に合わせる）
export const BODY = Object.freeze({ sun: 'Sun', moon: 'Moon' });

// 太陽系の外の決まった点（天の川の中心など）を、天体として使えるようにする。
// ライブラリの「自分で決める星」（Star1〜Star8）の枠を、key ごとに1つ割り当てます。返した名前は position などにそのまま渡せます。
//   raHours … 赤経（時、J2000）、decDeg … 赤緯（度、J2000）、distanceLy … 距離（光年）
const STAR_SLOTS = ['Star1', 'Star2', 'Star3', 'Star4', 'Star5', 'Star6', 'Star7', 'Star8'];
const starSlots = new Map();
export function fixedBody(key, raHours, decDeg, distanceLy = 1000) {
  let slot = starSlots.get(key);
  if (!slot) {
    slot = STAR_SLOTS[starSlots.size];
    if (!slot) throw new Error('決まった点の枠（8つ）を使い切りました');
    starSlots.set(key, slot);
  }
  lib().DefineStar(slot, raHours, decDeg, distanceLy);
  return slot;
}

// 観測地（緯度・経度・海面からの高さ m）
export function observer(lat, lon, heightM = 0) {
  return new (lib().Observer)(lat, lon, heightM);
}

// 見かけの位置：方位角・高度（refraction=true なら大気差込み）、赤経（時）・赤緯（度）、距離（km）
// 観測地から見た位置（地心ではなく地表から見た位置）で計算します。月では特に差が大きくなります。
export function position(body, date, obs, { refraction = true } = {}) {
  const a = lib();
  const eq = a.Equator(body, date, obs, true, true);
  const hor = a.Horizon(date, obs, eq.ra, eq.dec, refraction ? 'normal' : null);
  return {
    azimuth: hor.azimuth,
    altitude: hor.altitude,
    ra: eq.ra,
    dec: eq.dec,
    distanceKm: eq.dist * a.KM_PER_AU,
  };
}

// 天体の中心が、大気差を含まない高さ altitudeDeg を通る時刻を探す。
//   direction: +1 = 昇るとき、-1 = 沈むとき
//   start から limitDays 日以内に見つからなければ null
export function searchAltitude(body, obs, direction, start, limitDays, altitudeDeg) {
  const t = lib().SearchAltitude(body, obs, direction, start, limitDays, altitudeDeg);
  return t ? t.date : null;
}

// 天体が子午線を通る（南中する）時刻を探す。hourAngle=0 で南中、12 で北中（いちばん低くなる）
export function searchHourAngle(body, obs, hourAngle, start, direction = +1) {
  const ev = lib().SearchHourAngle(body, obs, hourAngle, start, direction);
  return { time: ev.time.date, altitude: ev.hor.altitude, azimuth: ev.hor.azimuth };
}

// 月相角：太陽と月の黄経の差（0=新月、90=上弦、180=満月、270=下弦）
export function moonPhaseAngle(date) {
  return lib().MoonPhase(date);
}

// 月相角が targetDeg になる時刻を探す（limitDays が負なら過去へ向かって探す）
export function searchMoonPhase(targetDeg, start, limitDays) {
  const t = lib().SearchMoonPhase(targetDeg, start, limitDays);
  return t ? t.date : null;
}

// 輝面比（0〜1、光って見える面積の割合）と位相角（度）
export function illumination(body, date) {
  const info = lib().Illumination(body, date);
  return { fraction: info.phase_fraction, phaseAngle: info.phase_angle };
}

// グリニッジ視恒星時（時）。月の傾きの計算に使う
export function siderealTime(date) {
  return lib().SiderealTime(date);
}
