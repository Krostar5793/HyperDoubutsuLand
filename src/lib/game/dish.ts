import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { PassiveRow } from "./passives";

/**
 * 料理（マイハウス）。編成画面でセットすると、探索を始めるときに 1 個消費して、その探索の間ずっと効く。
 *   effects       : 味方全員にかかる効果（パッシブ特技・装備と同じ形。ステータス・耐性・経験値・ペリーカなど）
 *   recruitPercent: 敵が仲間になる確率 +%（50 なら 1.5 倍。ボスには効かない）
 * 画面とサーバーの両方で使う
 */
export type Dish = { id: number; name: string; effects: PassiveRow[]; recruitPercent: number };

type Client = SupabaseClient<Database>;

const EFFECT_COLUMNS =
  "effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance";

/** 料理の定義を読む（料理でなければ null） */
export async function loadDish(supabase: Client, itemId: number | null | undefined): Promise<Dish | null> {
  if (!itemId) return null;
  const [item, effects] = await Promise.all([
    supabase.from("Items").select("id, name, effect_type, dish_recruit_percent").eq("id", itemId).maybeSingle(),
    supabase.from("Dish_Effects").select(EFFECT_COLUMNS).eq("item_id", itemId).order("sort_order"),
  ]);
  if (item.error) throw new Error(item.error.message);
  if (effects.error) throw new Error(effects.error.message);
  if (!item.data || item.data.effect_type !== "dish") return null;
  return {
    id: item.data.id,
    name: item.data.name,
    effects: (effects.data ?? []).map((e) => ({ ...e, skill_id: 0 })) as PassiveRow[],
    recruitPercent: Number(item.data.dish_recruit_percent ?? 0),
  };
}

/** 探索に持っていった料理（なければ null） */
export async function loadExpeditionDish(supabase: Client, expeditionId: string | null | undefined): Promise<Dish | null> {
  if (!expeditionId) return null;
  const { data, error } = await supabase.from("Expeditions").select("dish_item_id").eq("id", expeditionId).maybeSingle();
  if (error) throw new Error(error.message);
  return loadDish(supabase, data?.dish_item_id);
}

/** 仲間になる確率の倍率（+50% → 1.5） */
export const dishRecruitMultiplier = (dish: Pick<Dish, "recruitPercent"> | null | undefined) =>
  dish && dish.recruitPercent > 0 ? 1 + dish.recruitPercent / 100 : 1;
