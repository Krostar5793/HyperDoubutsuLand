/**
 * ゲームの決まり（特技・属性・状態異常の名前など、管理画面でしか変わらないもの）の読み込みを、しばらく覚えておく。
 * 画面を移動するたびに同じものを読み直さないため（スマホの通信の往復を減らす）。
 * 管理画面で何かを保存すると忘れる（session.tsx の notifyChanged）。それ以外でも MASTER_TTL_MS たてば読み直す。
 * ブラウザのメモリにだけ置くので、ページを読み込み直せば消える
 */
const MASTER_TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

export function cachedMaster<T>(key: string, load: () => PromiseLike<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < MASTER_TTL_MS) return hit.value as Promise<T>;
  // Supabase の読み込みは失敗しても例外にならず { error } を返すので、それも失敗として扱う（覚えない）
  const value = Promise.resolve(load()).then((v) => {
    const err = (v as { error?: { message?: string } | null } | null)?.error;
    if (err) throw new Error(err.message ?? "読み込みに失敗しました");
    return v;
  });
  cache.set(key, { at: Date.now(), value });
  // 失敗したものは覚えない
  value.catch(() => {
    if (cache.get(key)?.value === value) cache.delete(key);
  });
  return value;
}

export function clearMasterCache() {
  cache.clear();
}
