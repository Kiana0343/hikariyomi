// 端末への保存（localStorage）です。お気に入り地点・設定・最後に見た地点をまとめて1つの key に入れます。
//
//   const storage = createStorage(config);
//   storage.load();                  // → { settings, favorites, last }（保存がなければ空の形）
//   storage.save({ favorites });     // 書いた部分だけを上書きして保存
//
// 保存の形には版番号（v）を付けています。将来、形を変えるときは
//   1. FORMAT_VERSION を 1 つ上げる
//   2. migrate() に「古い版 → 新しい版」の読み替えを足す
// とすれば、前の版で保存したお気に入りも消えずに読めます。
//
// iPhone のプライベートブラウズなどで保存できないときは、エラーにせず「保存しない」で動き続けます。

const FORMAT_VERSION = 1;

function emptyData() {
  return {
    v: FORMAT_VERSION,
    settings: {}, // { theme: 'auto' | 'light' | 'dark', basemap: 'pale', darkMap: true, subject: { mode, az } | null, target: { lat, lon, heightM } | null, panelsOpen: { id: true|false } など }
    favorites: [], // [{ id, name, memo, lat, lon, createdAt, subject? }]（subject は被写体の向き。js/core/favorite-subject.js）
    last: null, // 最後に見た地点 { lat, lon, name? }
  };
}

// 古い版の保存内容を、今の形に読み替える
function migrate(data) {
  if (!data || typeof data !== 'object') return emptyData();
  let d = { ...data };
  // （例）if (d.v === 1) { d = { ...d, v: 2, ... }; }
  if (d.v !== FORMAT_VERSION) return emptyData(); // 知らない版（新しすぎる・壊れている）は読まない
  return {
    ...emptyData(),
    ...d,
    settings: { ...(d.settings ?? {}) },
    favorites: Array.isArray(d.favorites) ? d.favorites.filter(isFavorite) : [],
    last: isPoint(d.last) ? d.last : null,
  };
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
function isPoint(p) {
  return p && isNum(p.lat) && isNum(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
}
function isFavorite(f) {
  return isPoint(f) && typeof f.id === 'string' && typeof f.name === 'string';
}

export function createStorage(config) {
  const key = config.storage.key;
  let data = emptyData();
  let available = true;

  function load() {
    try {
      const raw = localStorage.getItem(key);
      data = raw ? migrate(JSON.parse(raw)) : emptyData();
    } catch (err) {
      console.warn('[storage] 保存内容を読めませんでした', err);
      data = emptyData();
    }
    return data;
  }

  function save(patch) {
    data = { ...data, ...patch, v: FORMAT_VERSION };
    try {
      localStorage.setItem(key, JSON.stringify(data));
      available = true;
      return true;
    } catch (err) {
      if (available) console.warn('[storage] 保存できませんでした（プライベートブラウズなど）', err);
      available = false;
      return false;
    }
  }

  return { load, save, isAvailable: () => available };
}

// ===== お気に入りの道具（画面に触れない） =====

// 同じ地点とみなす距離：緯度・経度の差がこれ以下（約1m）
const SAME_POINT_DEG = 0.00001;

// 地点 loc がお気に入りにあれば、そのお気に入りを返す
export function findFavorite(favorites, loc) {
  if (!loc) return null;
  return (
    favorites.find((f) => Math.abs(f.lat - loc.lat) <= SAME_POINT_DEG && Math.abs(f.lon - loc.lon) <= SAME_POINT_DEG) ?? null
  );
}

export function newFavorite({ lat, lon, name, memo = '', subject = null }) {
  const id = `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return { id, name, memo, lat, lon, createdAt: new Date().toISOString(), subject };
}
