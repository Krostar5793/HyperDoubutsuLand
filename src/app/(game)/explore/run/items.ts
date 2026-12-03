import { battleItemEffect, describeItemEffect } from "@/lib/game/items";
import { currentUserId } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import type { BattleItem } from "./BattleView";

/** 探索のポーズ中に使えるアイテム */
export type ExploreItem = {
  id: number;
  name: string;
  quantity: number;
  description: string;
  /** 1 体を選んで使う回復アイテムか */
  pickMonster: boolean;
};

export type RunItems = { battle: BattleItem[]; explore: ExploreItem[] };

/** 探索中に使えるアイテム（戦闘用・ポーズ中用）を読み込む */
export async function loadRunItems(): Promise<RunItems> {
  const { data, error } = await createClient()
    .from("Player_Items")
    .select(
      "quantity, item:Items!inner(id, name, usable_in_battle, usable_in_explore, effect_type, effect_value, effect_mode, effect_target, effect_stat, effect_stages, effect_turns)",
    )
    .eq("owner_id", await currentUserId())
    .gt("quantity", 0)
    .order("item_id");
  if (error) throw new Error(error.message);
  const owned = data ?? [];
  return {
    battle: owned.flatMap((o) => {
      const effect = o.item.usable_in_battle ? battleItemEffect(o.item) : null;
      return effect ? [{ id: o.item.id, name: o.item.name, quantity: o.quantity, effect, description: describeItemEffect(o.item) }] : [];
    }),
    explore: owned
      .filter((o) => o.item.usable_in_explore)
      .map((o) => ({
        id: o.item.id,
        name: o.item.name,
        quantity: o.quantity,
        description: describeItemEffect(o.item),
        pickMonster: (o.item.effect_type === "heal_hp" || o.item.effect_type === "heal_mp") && o.item.effect_target !== "all",
      })),
  };
}
