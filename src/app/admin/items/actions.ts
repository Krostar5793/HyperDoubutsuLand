"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import type { Json } from "@/lib/supabase/database.types";

export type ItemEffectType = "none" | "recruit_boost" | "box_expand";

export type ItemPayload = {
  name: string;
  description: string;
  image_path: string | null;
  effect_type: ItemEffectType;
  effect_value: number | null;
  usable_in_battle: boolean;
  usable_in_field: boolean;
};

export type FusionRankPayload = { code: string; quantity: number };

function message(error: { message: string }) {
  if (error.message.includes("Items_effect_value_required")) return "効果のあるアイテムは、効果の値を 0 より大きくしてください";
  return error.message;
}

/** アイテムを保存する（id が null なら新しく作る） */
export async function saveItemAction(
  id: number | null,
  item: ItemPayload,
  fusionRanks: FusionRankPayload[],
): Promise<{ error?: string; id?: number }> {
  const { supabase, isAdmin } = await requireAdmin();
  if (!isAdmin) return { error: "管理者だけが編集できます" };
  if (!item.name.trim()) return { error: "名前を入れてください" };
  if (item.image_path !== null && !item.image_path.startsWith("items/")) return { error: "画像のパスが不正です" };

  const { data, error } = await supabase.rpc("save_item", {
    p_id: id as number,
    p_item: item as unknown as Json,
    p_fusion_ranks: fusionRanks as unknown as Json,
  });
  if (error) return { error: message(error) };
  revalidatePath("/", "layout");
  return { id: data };
}

/** アイテムを削除する */
export async function deleteItemAction(id: number): Promise<{ error?: string }> {
  const { supabase, isAdmin } = await requireAdmin();
  if (!isAdmin) return { error: "管理者だけが削除できます" };
  const { error } = await supabase.rpc("delete_item", { p_id: id });
  if (error) return { error: message(error) };
  revalidatePath("/", "layout");
  return {};
}
