// 外から取ってくるデータ（天気など）を、パネルの中で扱いやすくする小さな道具です。
// 「取得中」「失敗」「同じ地点なら使い回す」「失敗したら少し待ってから取り直す」をまとめて引き受けます。
//
//   const loader = createLoader({
//     fetch: (args, { force }) => ctx.api.weather.hourly(args, { force }), // Promise を返す関数
//     maxAgeMin: 30,             // 取ってからこの分数を過ぎたら取り直す
//     retryAfterMs: 60000,       // 失敗したあと、自動で取り直すまでの間隔
//     onChange: () => 描き直す,   // 取得が終わった・失敗したときに呼ばれる
//   });
//   const st = loader.ensure(key, args); // key … 同じデータかどうかを見分ける文字（丸めた座標など）
//   st.data / st.loading / st.error（{ message }）
//
// 1つのローダーが覚えるのは最後の1件だけです（地点を変えたら、前の地点のデータは捨てる）。

const SAVED_RETRY_MIN = 1;

export function createLoader({ fetch, maxAgeMin = 30, retryAfterMs = 60000, onChange = () => {} }) {
  let data = null;
  let dataKey = null;
  let loadedAt = 0;
  let loadingKey = null;
  let error = null; // { key, at, message }
  let token = 0;

  function status(key) {
    return {
      data: dataKey === key ? data : null,
      loading: loadingKey === key,
      error: error && error.key === key ? error : null,
    };
  }

  function load(key, args, force) {
    const my = ++token;
    loadingKey = key;
    error = null;
    Promise.resolve()
      .then(() => fetch(args, { force }))
      .then((res) => {
        if (my !== token) return;
        data = res;
        dataKey = key;
        loadedAt = Date.now();
      })
      .catch((err) => {
        if (my !== token) return;
        console.error('[loader] データを取得できませんでした', err);
        error = { key, at: Date.now(), message: err?.name === 'ApiError' ? err.message : 'データを取得できませんでした。' };
      })
      .finally(() => {
        if (my !== token) return;
        loadingKey = null;
        onChange();
      });
  }

  return {
    // 必要なら取りにいき、今の状態を返す（取りにいった場合は loading: true）
    ensure(key, args, { force = false } = {}) {
      if (key == null) return { data: null, loading: false, error: null };
      // オフラインで保存した返事（data.saved。0.17.0〜）は1分で取り直しを試す（電波が戻ったら最新に）
      const age = data?.saved ? SAVED_RETRY_MIN : maxAgeMin;
      const fresh = dataKey === key && Date.now() - loadedAt < age * 60000;
      const recentError = error && error.key === key && Date.now() - error.at < retryAfterMs;
      if (force || (!fresh && loadingKey !== key && !recentError)) load(key, args, force);
      return status(key);
    },
    status,
  };
}
