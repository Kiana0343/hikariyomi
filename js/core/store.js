// アプリの「今の状態」を1か所で持つ入れ物です。
// 地点・日時・背景地図などをここに書き込むと、登録しておいた関数（パネルや地図）に知らせが届きます。
//
// 使い方：
//   const store = createStore({ location: null });
//   store.subscribe((state, prev) => { ... });  // 変化したときに呼ばれる
//   store.set({ location: { lat: 35.1, lon: 139.2 } });
//   store.get().location;

export function createStore(initialState) {
  let state = Object.freeze({ ...initialState });
  const listeners = new Set();

  return {
    get() {
      return state;
    },

    // patch に書いた項目だけを上書きする
    set(patch) {
      const prev = state;
      state = Object.freeze({ ...state, ...patch });
      for (const fn of listeners) {
        try {
          fn(state, prev);
        } catch (err) {
          console.error('[store] 通知先でエラー', err);
        }
      }
    },

    // 変化の知らせを受け取る関数を登録する。戻り値を呼ぶと解除できる
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

// 前と今で、指定した項目が変わったかどうか
export function changed(state, prev, ...keys) {
  return !prev || keys.some((k) => state[k] !== prev[k]);
}
