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

// 1: 最初の形（お気に入りは登録した順。一覧では新しい順に並べていた）
// 2: 0.17.0〜。お気に入りは一覧に並べる順（並べ替えられるようにしたため。1 から読むときは逆順にする）
const FORMAT_VERSION = 2;

function emptyData() {
  return {
    v: FORMAT_VERSION,
    settings: {}, // { theme: 'auto' | 'light' | 'dark', basemap: 'pale', darkMap: true, subject: { mode, az } | null, target: { lat, lon, heightM } | null, panelsOpen: { id: true|false }, mapView: { lat, lon, zoom }（前回の地図の中心と拡大率。0.18.0〜） など }
    favorites: [], // [{ id, name, memo, lat, lon, createdAt, subject? }]（一覧に並べる順。subject は被写体の向き。js/core/favorite-subject.js）
    last: null, // 最後に見た地点 { lat, lon, name? }
  };
}

// 古い版の保存内容を、今の形に読み替える
function migrate(data) {
  if (!data || typeof data !== 'object') return emptyData();
  let d = { ...data };
  if (d.v === 1) d = { ...d, v: 2, favorites: Array.isArray(d.favorites) ? [...d.favorites].reverse() : [] };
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

// ===== お気に入りの書き出し・読み込み（0.17.0〜。機種変更やバックアップ用） =====
//   favoritesFile(favorites, config) … 書き出す JSON の文字
//   readFavoritesFile(text)          … 読み込んだ JSON の文字 → { favorites } か { error }（画面に出せる日本語）
//   mergeFavorites(list, incoming, max) … 今の一覧の後ろに足す。同じ地点（約1m 以内）は足さない
//       → { list, added, same, over }（same＝同じ地点で足さなかった数、over＝上限で足せなかった数）

const FILE_KIND = 'hikariyomi-favorites';

export function favoritesFile(favorites, config) {
  return JSON.stringify(
    {
      kind: FILE_KIND,
      v: 1,
      app: `${config.appName} ${config.version}`,
      exportedAt: new Date().toISOString(),
      favorites: favorites.map(({ id, name, memo, lat, lon, createdAt, subject }) => ({ id, name, memo: memo ?? '', lat, lon, createdAt, ...(subject ? { subject } : {}) })),
    },
    null,
    1,
  );
}

export function readFavoritesFile(text) {
  let d;
  try {
    d = JSON.parse(text);
  } catch {
    return { error: 'ファイルを読めませんでした（ヒカリヨミで書き出したファイルを選んでください）。' };
  }
  const list = Array.isArray(d) ? d : d?.kind === FILE_KIND || Array.isArray(d?.favorites) ? d.favorites : null;
  if (!Array.isArray(list)) return { error: 'お気に入りのファイルではないようです（ヒカリヨミで書き出したファイルを選んでください）。' };
  const favorites = [];
  for (const f of list) {
    if (!isPoint(f)) continue;
    const name = typeof f.name === 'string' && f.name.trim() ? f.name.trim().slice(0, 60) : `${f.lat.toFixed(4)}, ${f.lon.toFixed(4)}`;
    const memo = typeof f.memo === 'string' ? f.memo.slice(0, 500) : '';
    const fav = newFavorite({ lat: f.lat, lon: f.lon, name, memo, subject: f.subject && typeof f.subject === 'object' ? f.subject : null });
    if (typeof f.createdAt === 'string') fav.createdAt = f.createdAt;
    favorites.push(fav);
  }
  if (!favorites.length) return { error: 'ファイルの中に、読み込めるお気に入りがありませんでした。' };
  return { favorites };
}

export function mergeFavorites(list, incoming, max) {
  const out = [...list];
  let added = 0;
  let same = 0;
  let over = 0;
  for (const f of incoming) {
    if (findFavorite(out, f)) {
      same++;
      continue;
    }
    if (out.length >= max) {
      over++;
      continue;
    }
    out.push(f);
    added++;
  }
  return { list: out, added, same, over };
}
