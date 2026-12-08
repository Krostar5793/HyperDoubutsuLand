"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

const input = "w-full rounded-md border border-black/20 bg-transparent px-3 py-2 dark:border-white/20";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<{ error: { message: string } | null }>, prefix = "") => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const { error } = await fn();
    setBusy(false);
    if (error) return setError(prefix + error.message);
    router.replace("/");
  };
  const auth = () => createClient().auth;

  /**
   * 新規登録。確認メールのリンクは、いま開いているサイト（のトップ）に戻るようにする
   * （指定しないと Supabase の「Site URL」（初期値は localhost:3000）に戻ってしまう）。
   * メールの確認が必要な設定なら、確認メールを送ったことを知らせる
   */
  const signUp = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const { data, error } = await auth().signUp({
      email,
      password,
      options: { emailRedirectTo: `${window.location.origin}/` },
    });
    setBusy(false);
    if (error) return setError(error.message);
    if (!data.session) {
      return setNotice(`${email} に確認メールを送りました。メールのリンクを開くと登録が終わります（この端末・このブラウザで開いてください）。`);
    }
    router.replace("/");
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(() => auth().signInWithPassword({ email, password }));
        }}
        className="w-full max-w-sm space-y-4 rounded-xl border border-black/10 p-6 shadow-sm dark:border-white/15"
      >
        <h1 className="text-2xl font-bold">ハイパーどうぶつランド</h1>
        <p className="text-sm opacity-70">トレーナーとしてログインしてください</p>

        <label className="block space-y-1">
          <span className="text-sm">メールアドレス</span>
          <input name="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        </label>
        <label className="block space-y-1">
          <span className="text-sm">パスワード</span>
          <input
            name="password"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={input}
          />
        </label>

        {error && <p className="text-sm text-red-600">{error}</p>}
        {notice && <p className="rounded-md bg-emerald-50 p-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{notice}</p>}

        <div className="flex gap-2">
          <button disabled={busy} className="flex-1 rounded-md bg-emerald-600 px-3 py-2 font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
            ログイン
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={(e) => {
              const form = e.currentTarget.form!;
              if (!form.reportValidity()) return;
              signUp();
            }}
            className="flex-1 rounded-md border border-emerald-600 px-3 py-2 font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
          >
            新規登録
          </button>
        </div>

        <div className="space-y-2 border-t border-black/10 pt-4 dark:border-white/15">
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => auth().signInAnonymously(), "ゲストで始められませんでした: ")}
            className="w-full rounded-md bg-neutral-700 px-3 py-2 font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
          >
            登録せずにゲストで遊ぶ
          </button>
          <p className="text-xs opacity-70">
            ゲストのデータは、このブラウザにだけ保存されます。あとからメールアドレスを登録すると、そのまま引き継げます。
          </p>
        </div>
      </form>
    </main>
  );
}
