"use client";

import type { User } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { clearMasterCache } from "@/lib/master-cache";
import { createClient } from "@/lib/supabase/client";

/**
 * ブラウザでのログイン状態と、データの読み直し。
 * サーバーを使わない（静的配信）ので、ログインの確認・データの読み込みはすべてブラウザで行う。
 * データの保護は、これまでどおり DB 側（RLS・DB 関数・Edge Function）で行っている。
 */

type Supabase = ReturnType<typeof createClient>;
type Session = {
  supabase: Supabase;
  user: User;
  /** データを変えたときに増える番号。useLoad はこれが変わると読み直す */
  version: number;
  /** ユーザー情報（ゲストかどうか・メールアドレスなど）を読み直す */
  reloadUser: () => Promise<void>;
};

const Ctx = createContext<Session | null>(null);

// どこからでも「データが変わった」と知らせるための仕組み（Server Action の revalidatePath の代わり）
const listeners = new Set<() => void>();
export function notifyChanged() {
  // 管理画面で変えたものは、ゲームの決まり（マスターデータ）かもしれないので、覚えている分を捨てる
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/admin")) clearMasterCache();
  for (const l of listeners) l();
}

/** ログインしていなければログイン画面へ送る。ログイン済みなら中身を表示する */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [supabase] = useState(createClient);
  const [user, setUser] = useState<User | null>(null);
  const [version, setVersion] = useState(0);

  const reloadUser = useCallback(async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      router.replace("/login");
      return;
    }
    setUser(data.user);
  }, [supabase, router]);

  useEffect(() => {
    // まず端末に保存されたログイン情報ですぐに表示を始め（通信を待たない）、本当に有効かは裏で確かめる。
    // データの保護は DB 側（RLS・DB 関数・Edge Function）で行っているので、先に表示しても安全
    (async () => {
      const { data } = await supabase.auth.getSession();
      const local = data.session?.user;
      if (local) setUser((u) => u ?? local);
      const { data: checked } = await supabase.auth.getUser();
      if (!checked.user) {
        router.replace("/login");
        return;
      }
      // 同じユーザーなら入れ替えない（入れ替えると、すべての画面が読み直しになる）
      setUser((u) => (u && u.id === checked.user!.id ? u : checked.user));
    })();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") router.replace("/login");
      // 再設定メールのリンクが（Redirect URLs に載っておらず）トップに戻ってきたとき
      // （画面の読み込みからやり直す。クライアント内の移動だと、移動先で URL を読むときにまだ前の URL のことがある）
      if (event === "PASSWORD_RECOVERY") window.location.replace("/reset-password?recovered=1");
    });
    const bump = () => setVersion((v) => v + 1);
    listeners.add(bump);
    return () => {
      data.subscription.unsubscribe();
      listeners.delete(bump);
    };
  }, [supabase, router, reloadUser]);

  if (!user) return <Loading />;
  return <Ctx.Provider value={{ supabase, user, version, reloadUser }}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession は AuthGate の中で使ってください");
  return s;
}

/**
 * データを読み込む。deps か、notifyChanged() で読み直す。
 *   const { data, error } = useLoad(async (supabase, user) => ..., [id]);
 */
export function useLoad<T>(
  loader: (supabase: Supabase, user: User) => Promise<T>,
  deps: unknown[] = [],
  /** followChanges: false にすると、notifyChanged() では読み直さない（最初の値だけを使う画面用） */
  options: { followChanges?: boolean } = {},
): { data: T | undefined; error: string | null; reload: () => void } {
  const { supabase, user, version: latest } = useSession();
  const version = options.followChanges === false ? 0 : latest;
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    loader(supabase, user)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(null);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, user, version, tick, ...deps]);

  return { data, error, reload: () => setTick((t) => t + 1) };
}

export function Loading({ text = "読み込み中…" }: { text?: string }) {
  return <p className="p-4 text-sm opacity-60">{text}</p>;
}

export function LoadError({ error }: { error: string }) {
  return <p className="m-4 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>;
}

/** useLoad の結果を表示する（読み込み中・エラーのときは代わりの表示） */
export function Loaded<T>({
  state,
  children,
}: {
  state: { data: T | undefined; error: string | null };
  children: (data: T) => React.ReactNode;
}) {
  if (state.error) return <LoadError error={state.error} />;
  if (state.data === undefined) return <Loading />;
  return <>{children(state.data)}</>;
}

/** ログイン中のユーザー ID（session のキャッシュから読むので速い） */
export async function currentUserId(): Promise<string> {
  const { data } = await createClient().auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error("ログインしてください");
  return id;
}
