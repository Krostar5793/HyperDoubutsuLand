"use client";

/** ログアウト。ゲストはログアウトすると戻れなくなるので、確認を出す */
export function LogoutButton({ guest }: { guest: boolean }) {
  return (
    <form
      action="/auth/signout"
      method="post"
      onSubmit={(e) => {
        if (
          guest &&
          !confirm("ゲストのままログアウトすると、このデータには二度と戻れません。先に「アカウント」からメールアドレスを登録するのがおすすめです。ログアウトしますか？")
        ) {
          e.preventDefault();
        }
      }}
    >
      <button className="text-sm underline opacity-70 hover:opacity-100">ログアウト</button>
    </form>
  );
}
