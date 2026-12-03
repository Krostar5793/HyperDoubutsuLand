"use client";

import Link from "next/link";
import { useLoad, useSession } from "@/lib/session";
import { LogoutButton } from "./LogoutButton";

/** 画面上部のステータスバー（名前・所持金・ログアウト。管理者には UI エディタへのリンク） */
export function StatusBar() {
  const { user } = useSession();
  const { data } = useLoad(async (supabase) => {
    const [{ data: profile }, { data: money }] = await Promise.all([
      supabase.from("profiles").select("display_name, is_admin").eq("id", user.id).maybeSingle(),
      supabase.from("Player_Currencies").select("amount").eq("owner_id", user.id).eq("currency_code", "perica").maybeSingle(),
    ]);
    return { profile, money };
  });
  const profile = data?.profile;
  return (
    <div className="flex h-full items-center justify-between gap-4 border-b border-black/10 bg-white/85 px-6 dark:border-white/15 dark:bg-neutral-900/85">
      <Link href="/" className="text-2xl font-bold">
        ハイパーどうぶつランド
      </Link>
      <div className="flex items-center gap-4 text-base">
        <span className="rounded-full bg-amber-100 px-4 py-1 font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
          {(data?.money?.amount ?? 0).toLocaleString()} P
        </span>
        <Link href="/account" className="opacity-70 hover:underline" title="アカウント">
          {profile?.display_name ?? user.email}
        </Link>
        {user.is_anonymous && (
          <Link href="/account" className="rounded-full bg-sky-100 px-3 py-1 text-sm font-semibold text-sky-900 dark:bg-sky-900/40 dark:text-sky-200">
            ゲスト（登録してデータを残す）
          </Link>
        )}
        {profile?.is_admin && !user.is_anonymous && (
          <Link href="/admin/ui" className="rounded-md border border-current px-3 py-1 text-sm">
            UIエディタ
          </Link>
        )}
        <LogoutButton guest={!!user.is_anonymous} />
      </div>
    </div>
  );
}
