import Link from "next/link";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminOnly } from "@/components/admin/AdminOnly";
import { requireAdmin } from "@/lib/admin";
import { createAreaAction } from "./actions";

/** エリアの一覧（管理者のみ） */
export default async function AreasPage() {
  const { supabase, isAdmin } = await requireAdmin();
  if (!isAdmin) return <AdminOnly />;

  const { data: areas } = await supabase
    .from("Areas")
    .select("id, name, is_active, is_tutorial, clear_amount, squares:Area_Squares(count), bosses:Area_Bosses(count)")
    .order("sort_order")
    .order("id");

  return (
    <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <header className="flex items-center justify-between gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
        <AdminNav current="areas" />
        <form action={createAreaAction}>
          <button className="rounded bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white">＋ 新しいエリア</button>
        </form>
      </header>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3 p-4">
        {(areas ?? []).map((a) => (
          <li key={a.id}>
            <Link href={`/admin/areas/${a.id}`} className="block rounded-xl bg-white p-4 shadow-sm hover:ring-2 hover:ring-emerald-500 dark:bg-neutral-950">
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold">{a.name}</span>
                {a.is_tutorial && <span className="rounded-full bg-sky-100 px-2 text-xs text-sky-800">チュートリアル</span>}
                {!a.is_active && !a.is_tutorial && <span className="rounded-full bg-neutral-200 px-2 text-xs text-neutral-700">非公開</span>}
              </div>
              <div className="mt-1 text-sm opacity-70">
                {a.squares?.[0]?.count ?? 0} マス / ボス {a.bosses?.[0]?.count ?? 0} 体 / クリア報酬 {a.clear_amount.toLocaleString()} P
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
