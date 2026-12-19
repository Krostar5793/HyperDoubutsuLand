"use client";

import { useActionState } from "react";
import { updateDisplayNameAction, updatePasswordAction, upgradeGuestAction, type AccountResult } from "./actions";

function Result({ state }: { state: AccountResult }) {
  if (state.error) return <p className="text-sm text-red-600">{state.error}</p>;
  if (state.ok) return <p className="text-sm text-emerald-700 dark:text-emerald-400">{state.ok}</p>;
  return null;
}

const input = "w-full rounded-md border border-black/20 bg-transparent px-3 py-2 dark:border-white/20";
const button = "rounded-md bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50";

export function DisplayNameForm({ current }: { current: string }) {
  const [state, action, pending] = useActionState(updateDisplayNameAction, {});
  return (
    <form action={action} className="space-y-2">
      <label className="block space-y-1">
        <span className="text-sm font-semibold">表示名</span>
        <input name="display_name" defaultValue={current} maxLength={20} required className={input} />
      </label>
      <button disabled={pending} className={button}>
        変える
      </button>
      <Result state={state} />
    </form>
  );
}

export function UpgradeGuestForm() {
  const [state, action, pending] = useActionState(upgradeGuestAction, {});
  return (
    <form action={action} className="space-y-2">
      <label className="block space-y-1">
        <span className="text-sm font-semibold">メールアドレス</span>
        <input name="email" type="email" autoComplete="username" required className={input} />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-semibold">パスワード（6 文字以上）</span>
        <input name="password" type="password" autoComplete="new-password" minLength={6} required className={input} />
      </label>
      <button disabled={pending} className={button}>
        登録してデータを残す
      </button>
      <Result state={state} />
    </form>
  );
}

export function PasswordForm({ email }: { email?: string }) {
  const [state, action, pending] = useActionState(updatePasswordAction, {});
  return (
    <form action={action} className="space-y-2">
      {/* パスワード管理アプリが、どのアカウントのパスワードを変えるのか分かるように（画面には出さない） */}
      {email && <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />}
      <label className="block space-y-1">
        <span className="text-sm font-semibold">新しいパスワード（6 文字以上）</span>
        <input name="password" type="password" autoComplete="new-password" minLength={6} required className={input} />
      </label>
      <button disabled={pending} className={button}>
        設定する
      </button>
      <Result state={state} />
    </form>
  );
}
