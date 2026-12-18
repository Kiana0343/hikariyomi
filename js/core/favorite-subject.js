// お気に入りの地点ごとに、被写体の向き（store の subject）を覚えておく仕組みです（0.11.1〜）。
//
//   - お気に入りの地点に移ったら、その地点で決めておいた向きに切り替える
//   - お気に入りの地点にいる間に向きを変えたら（消したときも）、そのお気に入りに書き込む
//   - お気に入りに入れるときは、その時の向きも一緒に入れる（js/panels/location/panel.js）
// お気に入りでない地点では、今までどおり最後に決めた向きをそのまま使います。
//
// お気に入りの形：{ id, name, memo, lat, lon, createdAt, subject?: { mode, az } | null }

import { findFavorite } from './storage.js';
import { normalizeSubject } from './subject.js';

export function sameSubject(a, b) {
  const x = normalizeSubject(a);
  const y = normalizeSubject(b);
  return x === y || (Boolean(x) && Boolean(y) && x.mode === y.mode && x.az === y.az);
}

// 地点 loc がお気に入りで、向きを覚えていれば、その向き（なければ null）
export function favoriteSubject(favorites, loc) {
  return normalizeSubject(findFavorite(favorites, loc)?.subject);
}

export function linkFavoriteSubject(store) {
  store.subscribe((state, prev) => {
    const fav = findFavorite(state.favorites, state.location);
    if (!fav) return;
    // 書き換えは、今の知らせを全員に配り終えてから（知らせの途中で store を書き換えないように）
    if (state.location !== prev.location) {
      const s = normalizeSubject(fav.subject);
      if (s && !sameSubject(s, state.subject)) queueMicrotask(() => store.set({ subject: s }));
      return;
    }
    if (state.subject !== prev.subject && !sameSubject(fav.subject, state.subject)) {
      queueMicrotask(() => {
        const st = store.get();
        store.set({ favorites: st.favorites.map((f) => (f.id === fav.id ? { ...f, subject: normalizeSubject(st.subject) } : f)) });
      });
    }
  });
}
