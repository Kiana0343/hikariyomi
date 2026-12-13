// 数字を画面用の文字にする道具（方位の呼び名、角度など）

const DIR16 = ['北', '北北東', '北東', '東北東', '東', '東南東', '南東', '南南東', '南', '南南西', '南西', '西南西', '西', '西北西', '北西', '北北西'];

// 方位角（北=0°、東回り）→「南南西」のような16方位の呼び名
export function azimuthName(azimuth) {
  const i = Math.round((((azimuth % 360) + 360) % 360) / 22.5) % 16;
  return DIR16[i];
}

// 角度を「31.2°」に
export function deg(value, digits = 1) {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}°`;
}

// HTML に入れる文字の、特別な記号を無害化する
export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
