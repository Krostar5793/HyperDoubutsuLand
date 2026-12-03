import { AdminNav } from "@/components/admin/AdminNav";
import { AdminOnly } from "@/components/admin/AdminOnly";
import { requireAdmin } from "@/lib/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { ItemEditor, type EditorItem } from "./ItemEditor";

/** アイテムエディタ（管理者のみ）: アイテムの作成・編集・削除 */
export default async function ItemsAdminPage() {
  const { supabase, isAdmin } = await requireAdmin();
  if (!isAdmin) return <AdminOnly />;

  const [{ data: items }, { data: loot }, { data: ranks }, { data: owned }] = await Promise.all([
    supabase.from("Items").select("*").order("id"),
    supabase.from("Area_Loot").select("item_id, source, Areas(name)").not("item_id", "is", null),
    supabase.from("Ranks").select("code, sort_order, fusion_item_id, fusion_item_quantity").order("sort_order"),
    // 所持数の集計は全プレイヤーぶんなので、管理用のクライアントで読む（RLS では自分のぶんしか読めない）
    createAdminClient().from("Player_Items").select("item_id, quantity").gt("quantity", 0),
  ]);

  const list: EditorItem[] = (items ?? []).map((i) => {
    const holders = (owned ?? []).filter((o) => o.item_id === i.id);
    return {
      id: i.id,
      name: i.name,
      description: i.description ?? "",
      image_path: i.image_path,
      effect_type: i.effect_type as EditorItem["effect_type"],
      effect_value: i.effect_value === null ? null : Number(i.effect_value),
      usable_in_battle: i.usable_in_battle,
      usable_in_field: i.usable_in_field,
      fusionRanks: (ranks ?? [])
        .filter((r) => r.fusion_item_id === i.id)
        .map((r) => ({ code: r.code, quantity: r.fusion_item_quantity })),
      foundIn: (loot ?? [])
        .filter((l) => l.item_id === i.id)
        .map((l) => `${l.Areas?.name ?? "?"}（${l.source === "chest" ? "宝箱" : "落とし物"}）`),
      holders: holders.length,
      total: holders.reduce((sum, o) => sum + o.quantity, 0),
    };
  });

  return (
    <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
        <AdminNav current="items" />
        <p className="text-sm opacity-70">アイテムの中身を編集します。どこで手に入るかは「エリア」の落とし物・宝箱で設定します。</p>
      </header>
      <ItemEditor
        items={list}
        ranks={(ranks ?? []).map((r) => ({ code: r.code, itemId: r.fusion_item_id }))}
      />
    </div>
  );
}
