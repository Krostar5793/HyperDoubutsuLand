import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { loadAllLayouts } from "@/lib/ui/load";
import { UiEditor } from "./UiEditor";

export default async function UiEditorPage() {
  const { supabase, user } = await requireUser();
  const { data: profile } = await supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle();

  if (!profile?.is_admin) {
    return (
      <main className="p-8">
        <p>この画面は管理者だけが使えます。</p>
        <Link href="/" className="underline">
          ホームへ
        </Link>
      </main>
    );
  }

  const [layouts, { data: sample }] = await Promise.all([
    loadAllLayouts(supabase),
    // カードの見本に使う画像（図鑑で画像が登録されている種族があれば）
    supabase.from("Monster_Species").select("image_path").not("image_path", "is", null).limit(1).maybeSingle(),
  ]);
  return <UiEditor initialLayouts={layouts} sampleImage={sample?.image_path ?? null} />;
}
