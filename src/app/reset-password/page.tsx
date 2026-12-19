"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { authErrorJa } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

const input = "w-full rounded-md border border-black/20 bg-transparent px-3 py-2 dark:border-white/20";

/**
 * パスワードの再設定（再設定メールのリンクから来る画面）。
 * リンクの code は、Supabase のクライアントが読み込むときにセッションに変える（申し込んだのと同じブラウザでだけできる）
 */
export default function ResetPasswordPage() {
  const router = useRouter();
  // 再設定のリンクから来たか（読み込むと URL から code が消えるので、最初に覚えておく）
  const [fromLink] = useState(() => {
    if (typeof window === "undefined") return false;
    const q = new URLSearchParams(window.location.search);
    return q.has("code") || q.has("recovered") || window.location.hash.includes("type=recovery");
  });
  const [linkError] = useState(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search + "&" + window.location.hash.replace(/^#/, ""));
    return params.get("error_code") ?? params.get("error_description") ?? params.get("error");
  });
  const [state, setState] = useState<"checking" | "ready" | "invalid" | "done">("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const auth = createClient().auth;
    let alive = true;
    const ready = (mail: string | undefined) => {
      if (!alive) return;
      setEmail(mail ?? "");
      setState("ready");
    };
    const { data } = auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && session) ready(session.user.email);
    });
    void (async () => {
      // 読み込み（code をセッションに変える）が終わるのを待つ
      const { data: s } = await auth.getSession();
      if (!alive) return;
      if (fromLink && !linkError && s.session && !s.session.user.is_anonymous) ready(s.session.user.email);
      else setState((cur) => (cur === "checking" ? "invalid" : cur));
    })();
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, [fromLink, linkError]);

  const submit = async () => {
    if (password !== confirm) return setError("確認のパスワードが一致しません。");
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(authErrorJa(error.message));
    setState("done");
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-4 rounded-xl border border-black/10 p-6 shadow-sm dark:border-white/15">
        <h1 className="text-2xl font-bold">パスワードの再設定</h1>
        {state === "checking" && <p className="text-sm opacity-70">確認しています…</p>}

        {state === "invalid" && (
          <div className="space-y-3 text-sm">
            <p className="text-red-600">
              {linkError?.includes("expired")
                ? "再設定のリンクの有効期限が切れています。"
                : "再設定のリンクを確かめられませんでした。"}
            </p>
            <p className="opacity-80">
              次のどれかが考えられます。もう一度、再設定のメールを申し込んでください。
            </p>
            <ul className="list-disc space-y-1 pl-5 opacity-80">
              <li>申し込んだのとは別のブラウザ・アプリでリンクを開いた（メールアプリの中のブラウザなど）。申し込んだブラウザで開いてください</li>
              <li>あとから送ったメールがある（新しいメールのリンクだけが使えます）</li>
              <li>リンクを一度開いた、または時間が経ちすぎた</li>
            </ul>
            <Link href="/login?mode=reset" className="block rounded-md bg-emerald-600 px-3 py-2 text-center font-medium text-white">
              再設定のメールを申し込む
            </Link>
          </div>
        )}

        {state === "ready" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="space-y-4"
          >
            <p className="text-sm opacity-80">{email ? `${email} の` : ""}新しいパスワードを決めてください。</p>
            {/* パスワード管理アプリが、どのアカウントのパスワードか分かるように */}
            <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
            <label className="block space-y-1">
              <span className="text-sm">新しいパスワード（6 文字以上）</span>
              <input
                name="new-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={input}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm">もう一度（確認）</span>
              <input
                name="confirm-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className={input}
              />
            </label>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button disabled={busy} className="w-full rounded-md bg-emerald-600 px-3 py-2 font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
              パスワードを変える
            </button>
          </form>
        )}

        {state === "done" && (
          <div className="space-y-3">
            <p className="rounded-md bg-emerald-50 p-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
              パスワードを変えました。次からは新しいパスワードでログインできます。
            </p>
            <button onClick={() => router.replace("/")} className="w-full rounded-md bg-emerald-600 px-3 py-2 font-medium text-white">
              ゲームへ
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
