import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";

export type { ItemEffectType } from "@/lib/game/items";
import type { ItemEffectType } from "@/lib/game/items";

export type ItemPayload = {
  name: string;
  description: string;
  image_path: string | null;
  effect_type: ItemEffectType;
  effect_value: number | null;
  /** 回復: fixed（固定値）/ percent（最大値の %） */
  effect_mode: "fixed" | "percent";
  /** 回復・ステータスアップ・状態異常の解除: one（1 体）/ all（味方全員） */
  effect_target: "one" | "all";
  /** ステータスアップ: ステータス・段階（1〜4）・続くターン数 */
  effect_stat: "atk" | "def" | "int" | "spd" | null;
  effect_stages: number | null;
  effect_turns: number | null;
  usable_in_battle: boolean;
  usable_in_field: boolean;
  usable_in_explore: boolean;
};

export type FusionRankPayload = { code: string; quantity: number };

function message(error: { message: string }) {
  if (error.message.includes("Items_effect_value_required")) return "効果のあるアイテムは、効果の値を 0 より大きくしてください";
  if (error.message.includes("Items_percent_max")) return "割合で回復するときは 100% までにしてください";
  if (error.message.includes("Items_stat_up_required")) return "ステータスアップは、ステータス・段階・ターン数を入れてください";
  return error.message;
}

/** アイテムを保存する（id が null なら新しく作る） */
export async function saveItemAction(
  id: number | null,
  item: ItemPayload,
  fusionRanks: FusionRankPayload[],
): Promise<{ error?: string; id?: number }> {
  const supabase = createClient();
  if (!item.name.trim()) return { error: "名前を入れてください" };
  if (item.image_path !== null && !item.image_path.startsWith("items/")) return { error: "画像のパスが不正です" };

  const { data, error } = await supabase.rpc("save_item", {
    p_id: id as number,
    p_item: item as unknown as Json,
    p_fusion_ranks: fusionRanks as unknown as Json,
  });
  if (error) return { error: message(error) };
  notifyChanged();
  return { id: data };
}

/** アイテムを削除する */
export async function deleteItemAction(id: number): Promise<{ error?: string }> {
  const supabase = createClient();
  const { error } = await supabase.rpc("delete_item", { p_id: id });
  if (error) return { error: message(error) };
  notifyChanged();
  return {};
}
