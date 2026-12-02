import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { SpeciesImages } from "./SpeciesImages";

/** 図鑑の画像（管理者のみ）: 種族ごとに画像をアップロードすると image_path に入る */
export default async function SpeciesImagesPage() {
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

  const { data: species } = await supabase.from("Monster_Species").select("id, name, rank, image_path").order("id");

  return (
    <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
        <Link href="/admin/ui" className="text-sm underline">
          ← UIエディタ
        </Link>
        <h1 className="font-bold">図鑑の画像</h1>
        <p className="text-sm opacity-70">
          画像を選ぶ（またはドラッグ＆ドロップする）と、Storage の Images/monsters/ にアップロードして、図鑑の image_path に設定します。
          カードの中のアイコンの位置・大きさは、UIエディタの「カード: …」で調整できます。
        </p>
      </header>
      <SpeciesImages species={species ?? []} />
    </div>
  );
}
