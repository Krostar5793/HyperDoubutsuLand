/** アカウントの操作（ブラウザから Supabase Auth と DB を直接使う） */
import { currentUserId, notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";

export type AccountResult = { ok?: string; error?: string };

export async function updateDisplayNameAction(_: AccountResult, formData: FormData): Promise<AccountResult> {
  const name = String(formData.get("display_name") ?? "").trim();
  if (!name || name.length > 20) return { error: "表示名は 1〜20 文字で入れてください" };
  const { error } = await createClient()
    .from("profiles")
    .update({ display_name: name, updated_at: new Date().toISOString() })
    .eq("id", await currentUserId());
  if (error) return { error: error.message };
  notifyChanged();
  return { ok: "表示名を変えました" };
}

/**
 * ゲストを、メールアドレスとパスワードで遊べるアカウントにする（データはそのまま）。
 * メールアドレスの確認が必要な設定のときは、確認メールのリンクを開くと登録が終わる
 */
export async function upgradeGuestAction(_: AccountResult, formData: FormData): Promise<AccountResult> {
  const supabase = createClient();
  const { data: me } = await supabase.auth.getUser();
  if (!me.user?.is_anonymous) return { error: "すでに登録済みのアカウントです" };
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email) return { error: "メールアドレスを入れてください" };
  if (password.length < 6) return { error: "パスワードは 6 文字以上にしてください" };

  // まずメールアドレスとパスワードをまとめて設定する
  const both = await supabase.auth.updateUser({ email, password });
  if (!both.error) {
    notifyChanged();
    return both.data.user && !both.data.user.is_anonymous
      ? { ok: "登録しました。これからはこのメールアドレスとパスワードでログインできます" }
      : { ok: "確認メールを送りました。メールのリンクを開くと登録が終わります" };
  }

  // メールアドレスの確認が必要な設定では、パスワードは確認のあとでないと設定できない
  const onlyEmail = await supabase.auth.updateUser({ email });
  if (onlyEmail.error) return { error: onlyEmail.error.message };
  return { ok: "確認メールを送りました。メールのリンクを開いたあと、この画面でパスワードを設定してください" };
}

/** パスワードを設定・変更する（登録済みのアカウント） */
export async function updatePasswordAction(_: AccountResult, formData: FormData): Promise<AccountResult> {
  const supabase = createClient();
  const { data: me } = await supabase.auth.getUser();
  if (me.user?.is_anonymous) return { error: "先にメールアドレスを登録してください" };
  const password = String(formData.get("password") ?? "");
  if (password.length < 6) return { error: "パスワードは 6 文字以上にしてください" };
  const { error } = await supabase.auth.updateUser({ password });
  return error ? { error: error.message } : { ok: "パスワードを設定しました" };
}
