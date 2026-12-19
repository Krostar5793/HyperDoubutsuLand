"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { authErrorJa } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

const input = "w-full rounded-md border border-black/20 bg-transparent px-3 py-2 dark:border-white/20";

/** メールを送り直せるまでの秒数（続けて送ると、前のメールのリンクが使えなくなる。送れる回数にも上限がある） */
const RESEND_WAIT = 60;

type Mode = "login" | "signup" | "reset";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // ログインと新規登録を分ける（パスワード管理アプリが、保存済みのパスワードを入れるか、新しいパスワードを作るかを判断できるように）
  const [mode, setModeState] = useState<Mode>("login");
  /** 確認メール・再設定メールを送ったアドレスと種類（同じアドレスでは、もう一度「登録する」を押せなくする） */
  const [sent, setSent] = useState<{ email: string; kind: "signup" | "reset" } | null>(null);
  /** 送り直せるまでの残り秒数 */
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // /login?mode=reset（再設定の画面から戻ってきたとき）
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("mode");
    if (m === "reset" || m === "signup") setModeState(m);
  }, []);

  const setMode = (m: Mode) => {
    setModeState(m);
    setError(null);
    setNotice(null);
  };

  const auth = () => createClient().auth;
  const home = () => `${window.location.origin}/`;
  const startCooldown = (to: string, kind: "signup" | "reset") => {
    setSent({ email: to, kind });
    setCooldown(RESEND_WAIT);
  };
  /** 確認メールを送ったあと、同じアドレスでもう一度「登録する」は押させない（押すと前のメールのリンクが使えなくなる） */
  const waitingSignup = mode === "signup" && sent?.kind === "signup" && sent.email === email.trim();

  const begin = () => {
    setBusy(true);
    setError(null);
    setNotice(null);
  };

  const login = async () => {
    begin();
    const { error } = await auth().signInWithPassword({ email, password });
    setBusy(false);
    if (error) return setError(authErrorJa(error.message));
    router.replace("/");
  };

  /**
   * 新規登録。確認メールのリンクは、いま開いているサイト（のトップ）に戻るようにする
   * （指定しないと Supabase の「Site URL」（初期値は localhost:3000）に戻ってしまう）。
   * メールの確認が必要な設定なら、確認メールを送ったことを知らせる
   */
  const signUp = async () => {
    if (waitingSignup) return;
    begin();
    const to = email.trim();
    const { data, error } = await auth().signUp({ email: to, password, options: { emailRedirectTo: home() } });
    setBusy(false);
    if (error) {
      // メールの確認がいらない設定では、登録済みのアドレスはエラーで返る
      if (/already (been )?registered/i.test(error.message)) setModeState("login");
      return setError(authErrorJa(error.message));
    }
    // 確認済みのアドレスで登録し直すと、Supabase はメールを送らず、identities が空のユーザーを返す
    if (data.user && (data.user.identities ?? []).length === 0) {
      setModeState("login");
      return setError("このメールアドレスはすでに登録されています。ログインしてください。パスワードを忘れたときは、下の「パスワードを忘れた」から再設定できます。");
    }
    if (!data.session) {
      startCooldown(to, "signup");
      return setNotice(
        `${to} に確認メールを送りました。メールのリンクを開くと登録が終わります（この端末・このブラウザで開いてください）。届くまで数分かかることがあります。迷惑メールのフォルダも見てください。`,
      );
    }
    router.replace("/");
  };

  /** 確認メールを送り直す（前に送ったメールのリンクは使えなくなる） */
  const resendSignup = async () => {
    if (!sent || cooldown > 0) return;
    begin();
    const { error } = await auth().resend({ type: "signup", email: sent.email, options: { emailRedirectTo: home() } });
    setBusy(false);
    if (error) return setError(authErrorJa(error.message));
    startCooldown(sent.email, "signup");
    setNotice(`${sent.email} に確認メールを送り直しました。前のメールのリンクは使えなくなるので、新しいメールのリンクを開いてください。`);
  };

  /** パスワードの再設定メールを送る。リンクを開くと、新しいパスワードを決める画面（/reset-password）に来る */
  const sendReset = async () => {
    const to = email.trim();
    if (sent?.kind === "reset" && sent.email === to && cooldown > 0) return;
    begin();
    const { error } = await auth().resetPasswordForEmail(to, { redirectTo: `${window.location.origin}/reset-password` });
    setBusy(false);
    if (error) return setError(authErrorJa(error.message));
    startCooldown(to, "reset");
    // 登録されていないアドレスでも同じように返る（登録の有無を教えない）
    setNotice(
      `${to} が登録されていれば、パスワードを再設定するメールを送りました。メールのリンクを、この端末・このブラウザで開いてください。届かないときは、メールアドレスが合っているか、迷惑メールのフォルダも確かめてください。`,
    );
  };

  const resetWaiting = mode === "reset" && sent?.kind === "reset" && sent.email === email.trim() && cooldown > 0;

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (mode === "signup") void signUp();
          else if (mode === "reset") void sendReset();
          else void login();
        }}
        className="w-full max-w-sm space-y-4 rounded-xl border border-black/10 p-6 shadow-sm dark:border-white/15"
      >
        <h1 className="text-2xl font-bold">ハイパーどうぶつランド</h1>
        <p className="text-sm opacity-70">
          {mode === "reset" ? "登録したメールアドレスに、パスワードを再設定するメールを送ります" : "トレーナーとしてログインしてください"}
        </p>

        {mode !== "reset" && (
          <div className="grid grid-cols-2 rounded-lg bg-black/5 p-1 text-sm dark:bg-white/10" role="tablist">
            {(
              [
                ["login", "ログイン"],
                ["signup", "新規登録"],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={`rounded-md py-1.5 font-medium ${mode === m ? "bg-white shadow-sm dark:bg-neutral-800" : "opacity-60"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <label className="block space-y-1">
          <span className="text-sm">メールアドレス</span>
          <input id="email" name="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        </label>
        {mode !== "reset" && (
          <label className="block space-y-1">
            <span className="text-sm">パスワード{mode === "signup" && "（6 文字以上）"}</span>
            <input
              // ログインと新規登録で別の欄として扱わせる（入れ替わったときに、前の候補が残らないように）
              key={mode}
              id={mode === "signup" ? "new-password" : "current-password"}
              name="password"
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={input}
            />
          </label>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}
        {notice && <p className="rounded-md bg-emerald-50 p-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{notice}</p>}

        {waitingSignup ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={resendSignup}
              disabled={busy || cooldown > 0}
              className="w-full rounded-md border border-emerald-600 px-3 py-2 font-medium text-emerald-700 disabled:opacity-50 dark:text-emerald-300"
            >
              {cooldown > 0 ? `確認メールを送り直す（あと ${cooldown} 秒）` : "確認メールを送り直す"}
            </button>
            <p className="text-xs opacity-70">
              送り直すと、前のメールのリンクは使えなくなります。メールが届かないときは、すでに登録済みかもしれません。その場合は「ログイン」か「パスワードを忘れた」を試してください。
            </p>
          </div>
        ) : (
          <button
            disabled={busy || resetWaiting}
            className="w-full rounded-md bg-emerald-600 px-3 py-2 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {mode === "signup" ? "登録する" : mode === "reset" ? (resetWaiting ? `再設定のメールを送る（あと ${cooldown} 秒）` : "再設定のメールを送る") : "ログイン"}
          </button>
        )}

        {mode === "login" && (
          <button type="button" onClick={() => setMode("reset")} className="block w-full text-center text-sm text-emerald-700 underline dark:text-emerald-300">
            パスワードを忘れた
          </button>
        )}
        {mode === "reset" && (
          <button type="button" onClick={() => setMode("login")} className="block w-full text-center text-sm text-emerald-700 underline dark:text-emerald-300">
            ← ログインに戻る
          </button>
        )}

        {mode !== "reset" && (
          <div className="space-y-2 border-t border-black/10 pt-4 dark:border-white/15">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                begin();
                const { error } = await auth().signInAnonymously();
                setBusy(false);
                if (error) return setError("ゲストで始められませんでした: " + authErrorJa(error.message));
                router.replace("/");
              }}
              className="w-full rounded-md bg-neutral-700 px-3 py-2 font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
            >
              登録せずにゲストで遊ぶ
            </button>
            <p className="text-xs opacity-70">
              ゲストのデータは、このブラウザにだけ保存されます。あとからメールアドレスを登録すると、そのまま引き継げます。
            </p>
          </div>
        )}
      </form>
    </main>
  );
}
