"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";

export type AreaPayload = {
  area: {
    name: string;
    description: string;
    clear_currency_code: string;
    clear_amount: number;
    min_enemies: number;
    max_enemies: number;
    is_active: boolean;
    is_tutorial: boolean;
    sort_order: number;
  };
  squares: { monster_rate: number; item_rate: number; chest_rate: number; choice_rate: number }[];
  encounters: { species_id: number; weight: number; min_level: number; max_level: number }[];
  loot: {
    source: "field" | "chest";
    item_id: number | null;
    currency_code: string | null;
    weight: number;
    min_quantity: number;
    max_quantity: number;
  }[];
  bosses: { species_id: number; level: number }[];
};

/** エリアをまとめて保存する。id が null なら新しく作る */
export async function saveAreaAction(id: number | null, payload: AreaPayload): Promise<{ id?: number; error?: string }> {
  const { supabase, isAdmin } = await requireAdmin();
  if (!isAdmin) return { error: "管理者だけが編集できます" };
  const { data, error } = await supabase.rpc("save_area", {
    p_area_id: id as number,
    p_area: payload.area as never,
    p_squares: payload.squares as never,
    p_encounters: payload.encounters as never,
    p_loot: payload.loot as never,
    p_bosses: payload.bosses as never,
  });
  revalidatePath("/", "layout");
  if (error) return { error: error.message };
  return { id: data as number };
}

export async function createAreaAction() {
  const { supabase, isAdmin } = await requireAdmin();
  if (!isAdmin) throw new Error("管理者だけが作成できます");
  const { data, error } = await supabase.rpc("save_area", {
    p_area_id: null as unknown as number,
    p_area: { name: "新しいエリア", is_active: false } as never,
    p_squares: [{ monster_rate: 50, item_rate: 20, chest_rate: 10, choice_rate: 0 }] as never,
    p_encounters: [] as never,
    p_loot: [] as never,
    p_bosses: [] as never,
  });
  if (error) throw new Error(error.message);
  redirect(`/admin/areas/${data}`);
}

export async function deleteAreaAction(id: number): Promise<{ error?: string }> {
  const { supabase, isAdmin } = await requireAdmin();
  if (!isAdmin) return { error: "管理者だけが削除できます" };
  const { error } = await supabase.rpc("delete_area", { p_area_id: id });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  redirect("/admin/areas");
}
