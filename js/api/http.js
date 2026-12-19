// 通信の共通処理です（データ取得層 js/api/ の土台）。
//
//   getJson(url, { cacheMin, timeoutSec })
//     … url から JSON を取ってくる。
//       - 同じ url は cacheMin 分のあいだ、通信せずに前の結果を返す（端末のメモリの中だけ。ページを開き直すと消える）
//       - 同じ url の通信が途中なら、新しく通信せずにそれを待つ（スライダーを動かしても通信が増えない）
//       - timeoutSec 秒で返事がなければあきらめる
//     失敗したときは ApiError を投げる。message は画面にそのまま出せる日本語
//
//   オフラインのとき（0.17.0〜）：電波が無いと、サービスワーカー（sw.js）が最後に保存した返事を出し、
//   保存した時刻（x-hy-saved-at・Content-Type の hy-saved-at）を付けます。そのときは fetchedAt がその時刻になり、
//   window に 'hikariyomi:saved-data' を知らせます（オフラインの印。js/ui/offline-badge.js）。
//   保存した返事は1分だけ覚えておき、その後はまた通信を試します（電波が戻ったら最新に）。
//
// 計算や表示はしません。

export class ApiError extends Error {
  constructor(message, { status = null, cause = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.cause = cause;
  }
}

const cache = new Map(); // url → { until: この時刻(ms)まで使う, at: 取得した時刻(ms), saved: 保存した返事か, data }
const SAVED_HEADER = 'x-hy-saved-at';
const SAVED_KEEP_MS = 60000;
const inflight = new Map(); // url → Promise

export function getJson(url, { cacheMin = 0, timeoutSec = 15 } = {}) {
  const hit = cache.get(url);
  if (hit && Date.now() < Math.min(hit.until, hit.saved ? Infinity : hit.at + cacheMin * 60000)) return Promise.resolve(hit.data);
  if (inflight.has(url)) return inflight.get(url);

  const job = (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutSec * 1000);
    let res;
    try {
      res = await fetch(url, { signal: ctrl.signal });
    } catch (err) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new ApiError('通信できません（オフラインです）。電波のある場所でもう一度試してください。', { cause: err });
      }
      if (err.name === 'AbortError') {
        throw new ApiError('返事が来ませんでした（時間切れ）。少し待ってもう一度試してください。', { cause: err });
      }
      throw new ApiError('通信できませんでした。通信状態を確認して、もう一度試してください。', { cause: err });
    } finally {
      clearTimeout(timer);
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      /* JSON でない返事 */
    }
    if (!res.ok) {
      const reason = body?.reason ? `（${body.reason}）` : '';
      const msg =
        res.status === 429
          ? '問い合わせが多すぎるため、しばらく受け付けてもらえません。時間をおいて試してください。'
          : `データを受け取れませんでした（エラー ${res.status}）${reason}`;
      throw new ApiError(msg, { status: res.status });
    }
    if (body == null) throw new ApiError('受け取ったデータを読めませんでした。');
    // 保存した返事の印：x-hy-saved-at か、Content-Type の「;hy-saved-at=時刻」（外のサービスの返事では独自の見出しが隠れるため）
    const savedAt = Number(res.headers.get(SAVED_HEADER)) || Number(/hy-saved-at=(\d+)/.exec(res.headers.get('content-type') ?? '')?.[1]) || null;
    const now = Date.now();
    cache.set(url, { until: savedAt ? now + SAVED_KEEP_MS : Infinity, at: savedAt ?? now, saved: Boolean(savedAt), data: body });
    if (savedAt && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('hikariyomi:saved-data', { detail: { url, savedAt } }));
    return body;
  })();

  inflight.set(url, job);
  job.then(
    () => inflight.delete(url),
    () => inflight.delete(url),
  );
  return job;
}

// いつ取得したデータか（キャッシュに残っていれば取得時刻、なければ null）。オフラインで保存した返事なら、保存した時刻
export function fetchedAt(url) {
  return cache.get(url)?.at ?? null;
}

// オフラインのため、保存した返事を使っているか
export function isSaved(url) {
  return Boolean(cache.get(url)?.saved);
}

// キャッシュを捨てる（「取り直す」ボタン用）
export function forget(url) {
  cache.delete(url);
}
