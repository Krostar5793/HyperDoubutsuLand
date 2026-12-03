"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** ログアウト。ゲストはログアウトすると戻れなくなるので、確認を出す */
export function LogoutButton({ guest }: { guest: boolean }) {
  const router = useRouter();
  return (
    <button
      onClick={async () => {
        if (
          guest &&
          !confirm("ゲストのままログアウトすると、このデータには二度と戻れません。先に「アカウント」からメールアドレスを登録するのがおすすめです。ログアウトしますか？")
        ) {
          return;
        }
        await createClient().auth.signOut();
        router.replace("/login");
      }}
      className="text-sm underline opacity-70 hover:opacity-100"
    >
      ログアウト
    </button>
  );
}
