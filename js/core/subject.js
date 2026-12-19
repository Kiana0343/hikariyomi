// 被写体の向きの設定（状態 store の subject）の形と、その読み書きの道具です。
//
//   { mode: 'face', az: 200 } … 面（建物の正面など）。az は正面が向いている方位（北 0°、東回り）
//   { mode: 'line', az: 45, side: 135, head?: 45, up?: 45 }
//                             … 線（線路・海岸線など）。az は線の向き（0〜179°）
//       side … 立ち位置：カメラを置く側が向いている方位（az ± 90° のどちらか）。0.11.4〜
//       head … 列車の進行方向（az か az + 180° のどちらか）。決めていなければ無し。0.11.4〜
//       up   … 上りの向き（az か az + 180° のどちらか）。決めていなければ無し
//              （無いときは js/calc/aspect.js の upHeading が config.aspect.rail.upToward に近づく向きとみなす）
//
//   side・head・up は「方位そのもの」で持ちます。線の向きを少し回したときは、それぞれ近いほうに寄せ直すので、
//   向きをなぞって回しても、立ち位置や進行方向が急に反対側へ飛びません。
//
// 端末への保存（main.js）と共有 URL（url-state.js）と被写体パネルとお気に入り（favorite-subject.js）が、この形をそろえて使います。
// 光の計算は js/calc/aspect.js。

export const norm360 = (a) => ((a % 360) + 360) % 360;
// 2つの方位の差（0〜180°）
const gap = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

// 正しい形の設定か
export function isSubject(s) {
  return Boolean(s) && (s.mode === 'face' || s.mode === 'line') && Number.isFinite(s.az);
}

// 線の両側のうち、最初に出す側（東寄り、真東・真西に近い線なら南寄り）
export function defaultSide(lineAz) {
  const a = norm360(lineAz + 90);
  return a > 0 && a <= 180 ? a : norm360(lineAz - 90);
}

// v を、choices のうちいちばん近い方位に寄せる
function snap(v, choices) {
  return choices.reduce((best, c) => (gap(v, c) < gap(v, best) ? c : best));
}

// 設定の形をそろえる（角度は整数、線の向きは 0〜179°、立ち位置・進行方向は線に合う向きへ寄せる）。正しくなければ null
export function normalizeSubject(s) {
  if (!isSubject(s)) return null;
  const az = Math.round(norm360(s.az)) % 360;
  if (s.mode !== 'line') return { mode: 'face', az };
  const L = az % 180;
  const out = { mode: 'line', az: L };
  out.side = Number.isFinite(s.side) ? snap(norm360(s.side), [L + 90, norm360(L + 270)]) : defaultSide(L);
  if (Number.isFinite(s.head)) out.head = snap(norm360(s.head), [L, L + 180]);
  if (Number.isFinite(s.up)) out.up = snap(norm360(s.up), [L, L + 180]);
  return out;
}

// 2つの設定が同じか
export function sameSubject(a, b) {
  const x = normalizeSubject(a);
  const y = normalizeSubject(b);
  if (!x || !y) return x === y;
  return x.mode === y.mode && x.az === y.az && x.side === y.side && x.head === y.head && x.up === y.up;
}

// 共有 URL の文字：
//   '200' → 面（正面の向き 200°）
//   'L45' → 線（線の向き 45°）。後ろに s135（立ち位置）・h225（進行方向）・u45（上りの向き）が付くことがある
export function readSubject(text) {
  const m = text && /^(L?)(\d{1,3}(?:\.\d+)?)(?:s(\d{1,3}))?(?:h(\d{1,3}))?(?:u(\d{1,3}))?$/i.exec(String(text).trim());
  if (!m) return null;
  const az = Number(m[2]);
  if (!(az >= 0 && az <= 360)) return null;
  if (!m[1]) return m[3] || m[4] || m[5] ? null : normalizeSubject({ mode: 'face', az });
  const num = (x) => (x == null ? undefined : Number(x));
  return normalizeSubject({ mode: 'line', az, side: num(m[3]), head: num(m[4]), up: num(m[5]) });
}
export function writeSubject(subject) {
  const s = normalizeSubject(subject);
  if (!s) return null;
  if (s.mode !== 'line') return String(s.az);
  return `L${s.az}s${s.side}${s.head != null ? `h${s.head}` : ''}${s.up != null ? `u${s.up}` : ''}`;
}
