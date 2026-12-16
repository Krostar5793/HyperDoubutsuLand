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
  /** 料理: 仲間になる確率 +% */
  dish_recruit_percent: number;
  /** タネ: 育つアイテム・育つ時間（分）・収穫できる個数の範囲 */
  seed_crop_item_id: number | null;
  seed_grow_minutes: number | null;
  seed_min_quantity: number | null;
  seed_max_quantity: number | null;
  seed_return_min: number;
  seed_return_max: number;
  /** タマゴ: 生まれるモンスター（種族を決めるか、ランクから抽選）・レベル・ふ化にかかる時間（分） */
  egg_rank: string | null;
  egg_level: number;
  egg_species_id: number | null;
  egg_hatch_minutes: number;
  /** 特技を覚える: 覚えさせる特技 */
  learn_skill_id: number | null;
};

export type IngredientPayload = { item_id: number; quantity: number };

export type FusionRankPayload = { code: string; quantity: number };

function message(error: { message: string }) {
  if (error.message.includes("Items_effect_value_required")) return "効果のあるアイテムは、効果の値を 0 より大きくしてください";
  if (error.message.includes("Items_percent_max")) return "割合で回復するときは 100% までにしてください";
  if (error.message.includes("Items_stat_up_required")) return "ステータスアップは、ステータス・段階・ターン数を入れてください";
  if (error.message.includes("Items_seed_quantity")) return "収穫できる個数は、最小 ≦ 最大にしてください";
  if (error.message.includes("Items_seed_return_range")) return "戻るタネの数は、最小 ≦ 最大にしてください";
  if (error.message.includes("Dish_Effects_params") || error.message.includes("Dish_Effects")) return "料理の効果の設定が足りません（値・対象などを確かめてください）";
  return error.message;
}

/** アイテムを保存する（id が null なら新しく作る） */
export async function saveItemAction(
  id: number | null,
  item: ItemPayload,
  fusionRanks: FusionRankPayload[],
  /** 料理の効果と材料（料理のときだけ） */
  dish?: { effects: unknown[]; ingredients: IngredientPayload[] },
): Promise<{ error?: string; id?: number }> {
  const supabase = createClient();
  if (!item.name.trim()) return { error: "名前を入れてください" };
  if (item.image_path !== null && !item.image_path.startsWith("items/")) return { error: "画像のパスが不正です" };

  const { data, error } = await supabase.rpc("save_item", {
    p_id: id as number,
    p_item: item as unknown as Json,
    p_fusion_ranks: fusionRanks as unknown as Json,
    ...(dish ? { p_dish_effects: dish.effects as unknown as Json, p_ingredients: dish.ingredients as unknown as Json } : {}),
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

/** マイハウスの預り所の設定（枠の数・時間） */
export type HouseSettingsPayload = { daycare_slots: number; daycare_minutes: number; hatchery_slots: number; species_egg_minutes: number; species_egg_image_path: string | null };
export async function saveHouseSettingsAction(v: HouseSettingsPayload): Promise<{ error?: string }> {
  const { error } = await createClient().rpc("save_house_settings", {
    p_daycare_slots: v.daycare_slots,
    p_daycare_minutes: v.daycare_minutes,
    p_hatchery_slots: v.hatchery_slots,
    p_species_egg_minutes: v.species_egg_minutes,
    p_species_egg_image_path: (v.species_egg_image_path ?? undefined) as string,
  });
  return error ? { error: error.message } : {};
}
