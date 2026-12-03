"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import type { Json } from "@/lib/supabase/database.types";

export type StatusEffectPayload = {
  name: string;
  description: string;
  effect_type: "stat_down";
  stat: "atk" | "def" | "int" | "spd";
  stages: number;
};

export type StatusResistancePayload = { species_id: number; level: string };

/** DB のエラーを、画面に出すメッセージにする */
function message(error: { code?: string; message: string }) {
  if (error.code === "23505") return "同じ名前の状態異常がすでにあります";
  if (error.message.includes("no_absorb")) return "状態異常への耐性に「吸収」は設定できません";
  return error.message;
}

/** 状態異常を保存する（id が null なら新しく作る） */
export async function saveStatusEffectAction(
  id: number | null,
  effect: StatusEffectPayload,
  resistances: StatusResistancePayload[],
): Promise<{ error?: string; id?: number }> {
  const { supabase, isAdmin } = await requireAdmin();
  if (!isAdmin) return { error: "管理者だけが編集できます" };
  if (!effect.name.trim()) return { error: "名前を入れてください" };

  const { data, error } = await supabase.rpc("save_status_effect", {
    p_id: id as number,
    p_effect: effect as unknown as Json,
    p_resistances: resistances as unknown as Json,
  });
  if (error) return { error: message(error) };
  revalidatePath("/admin", "layout");
  return { id: data };
}

/** 状態異常を削除する */
export async function deleteStatusEffectAction(id: number): Promise<{ error?: string }> {
  const { supabase, isAdmin } = await requireAdmin();
  if (!isAdmin) return { error: "管理者だけが削除できます" };
  const { error } = await supabase.rpc("delete_status_effect", { p_id: id });
  if (error) return { error: message(error) };
  revalidatePath("/admin", "layout");
  return {};
}
