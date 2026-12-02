import { GameScreen } from "@/components/stage/GameScreen";
import { requireUser } from "@/lib/auth";
import { DisplayNameForm, PasswordForm, UpgradeGuestForm } from "./AccountForms";

async function AccountContent() {
  const { supabase, user } = await requireUser();
  const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle();

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-2xl font-bold">アカウント</h1>

      <section className="space-y-1">
        <div className="text-sm opacity-70">アカウントの種類</div>
        {user.is_anonymous ? (
          <p>
            <span className="rounded-full bg-sky-100 px-3 py-1 font-semibold text-sky-900 dark:bg-sky-900/40 dark:text-sky-200">ゲスト</span>
            <span className="ml-2 text-sm">データはこのブラウザにだけ結び付いています。</span>
          </p>
        ) : (
          <p>
            登録済み（{user.email}）
            {user.new_email && <span className="ml-2 text-sm opacity-70">確認待ち: {user.new_email}</span>}
          </p>
        )}
      </section>

      <section className="rounded-xl border border-black/10 p-4 dark:border-white/15">
        <DisplayNameForm current={profile?.display_name ?? ""} />
      </section>

      {user.is_anonymous ? (
        <section className="space-y-2 rounded-xl border-2 border-sky-500 p-4">
          <h2 className="font-bold">メールアドレスを登録してデータを残す</h2>
          <p className="text-sm opacity-80">
            ゲストのままだと、ブラウザのデータを消したり、ログアウトしたり、別の端末に変えたりすると、このデータに戻れなくなります。
            登録すると、今のモンスターやアイテムをそのまま引き継げます。
          </p>
          {user.new_email && <p className="text-sm">確認メールを {user.new_email} に送ってあります。リンクを開くと登録が終わります。</p>}
          <UpgradeGuestForm />
        </section>
      ) : (
        <section className="rounded-xl border border-black/10 p-4 dark:border-white/15">
          <PasswordForm />
        </section>
      )}
    </div>
  );
}

export default async function AccountPage() {
  return <GameScreen screen="account" main={<AccountContent />} />;
}
