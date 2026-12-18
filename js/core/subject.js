// 被写体の向きの設定（状態 store の subject）の形と、その読み書きの道具です。
//
//   { mode: 'face', az: 200 } … 面（建物の正面など）。az は正面が向いている方位（北 0°、東回り）
//   { mode: 'line', az: 45 }  … 線（線路・海岸線など）。az は線の向き（0〜179°）
//
// 端末への保存（main.js）と共有 URL（url-state.js）と被写体パネルが、この形をそろえて使います。
// 光の計算は js/calc/aspect.js。

export const norm360 = (a) => ((a % 360) + 360) % 360;

// 正しい形の設定か
export function isSubject(s) {
  return Boolean(s) && (s.mode === 'face' || s.mode === 'line') && Number.isFinite(s.az);
}

// 設定の形をそろえる（角度は整数、線の向きは 0〜179°）。正しくなければ null
export function normalizeSubject(s) {
  if (!isSubject(s)) return null;
  const az = Math.round(norm360(s.az)) % 360;
  return { mode: s.mode, az: s.mode === 'line' ? az % 180 : az };
}

// 共有 URL の文字：'200' → 面（正面の向き 200°）、'L45' → 線（線の向き 45°）
export function readSubject(text) {
  const m = text && /^(L?)(\d{1,3}(?:\.\d+)?)$/i.exec(String(text).trim());
  if (!m) return null;
  const az = Number(m[2]);
  if (!(az >= 0 && az <= 360)) return null;
  return normalizeSubject({ mode: m[1] ? 'line' : 'face', az });
}
export function writeSubject(subject) {
  const s = normalizeSubject(subject);
  return s ? `${s.mode === 'line' ? 'L' : ''}${s.az}` : null;
}
