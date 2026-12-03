"use client";

import { AdminNav } from "@/components/admin/AdminNav";
import { Loaded, useLoad } from "@/lib/session";
import { loadStatusIcons } from "@/lib/ui/status-icons";
import { ChestIconEditor } from "./ChestIconEditor";
import { ItemEditor, type EditorItem } from "./ItemEditor";

/** アイテムエディタ（管理者のみ）: アイテムの作成・編集・削除 */
export default function ItemsAdminPage() {
  // 読み込んだデータから画面を組み立てる（保存のあとに読み直しても、エディタの中の状態は消えない）
  const state = useLoad(async (supabase) => {
    const [{ data: items }, { data: loot }, { data: ranks }, { data: owned }, icons] = await Promise.all([
      supabase.from("Items").select("*").order("id"),
      supabase.from("Area_Loot").select("item_id, source, Areas(name)").not("item_id", "is", null),
      supabase.from("Ranks").select("code, sort_order, fusion_item_id, fusion_item_quantity").order("sort_order"),
      // 所持数の集計は全プレイヤーぶん（RLS では自分のぶんしか読めないので、管理者用の DB 関数で集計する）
      supabase.rpc("item_holder_stats"),
      loadStatusIcons(supabase).catch(() => ({})),
    ]);

    const list: EditorItem[] = (items ?? []).map((i) => {
      const stat = (owned ?? []).find((o) => o.item_id === i.id);
      return {
        id: i.id,
        name: i.name,
        description: i.description ?? "",
        image_path: i.image_path,
        effect_type: i.effect_type as EditorItem["effect_type"],
        effect_value: i.effect_value === null ? null : Number(i.effect_value),
        effect_mode: i.effect_mode === "percent" ? "percent" : "fixed",
        effect_target: i.effect_target === "all" ? "all" : "one",
        effect_stat: i.effect_stat as EditorItem["effect_stat"],
        effect_stages: i.effect_stages,
        effect_turns: i.effect_turns,
        usable_in_battle: i.usable_in_battle,
        usable_in_field: i.usable_in_field,
        usable_in_explore: i.usable_in_explore,
        fusionRanks: (ranks ?? [])
          .filter((r) => r.fusion_item_id === i.id)
          .map((r) => ({ code: r.code, quantity: r.fusion_item_quantity })),
        foundIn: (loot ?? [])
          .filter((l) => l.item_id === i.id)
          .map((l) => `${l.Areas?.name ?? "?"}（${l.source === "chest" ? "宝箱" : "落とし物"}）`),
        holders: Number(stat?.holders ?? 0),
        total: Number(stat?.total ?? 0),
      };
    });

    return (
      <div className="min-h-screen bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
        <header className="flex items-center gap-4 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
          <AdminNav current="items" />
          <p className="text-sm opacity-70">アイテムの中身を編集します。どこで手に入るかは「エリア」の落とし物・宝箱で設定します。</p>
        </header>
        <div className="px-4 pt-4">
          <ChestIconEditor initial={icons} />
        </div>
        <ItemEditor
          items={list}
          ranks={(ranks ?? []).map((r) => ({ code: r.code, itemId: r.fusion_item_id }))}
        />
      </div>
    );
  });
  return <Loaded state={state}>{(page) => page}</Loaded>;
}
