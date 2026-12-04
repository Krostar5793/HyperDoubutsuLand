import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { describePassive, scaleEquipmentEffect, type PassiveRow } from "./passives";

/** 装備の種類（Equipments.slot）。モンスター 1 体につき、種類ごとに 1 つまで身に着けられる */
export const EQUIPMENT_SLOTS = { weapon: "武器", armor: "防具", accessory: "アクセサリ" } as const;
export type EquipmentSlot = keyof typeof EQUIPMENT_SLOTS;

/** 強化値の上限 */
export const MAX_PLUS = 10;

/** 「木の剣+3」のような名前 */
export const equipmentName = (name: string, plus: number) => (plus > 0 ? `${name}+${plus}` : name);


type Client = SupabaseClient<Database>;
export type PassiveNames = NonNullable<Parameters<typeof describePassive>[1]>;

/** 効果の説明に使う名前（属性・状態異常・特技・耐性段階） */
export async function loadPassiveNames(supabase: Client): Promise<PassiveNames> {
  const [elements, statusEffects, skills, levels] = await Promise.all([
    supabase.from("Elements").select("id, name"),
    supabase.from("Status_Effects").select("id, name"),
    supabase.from("Skills").select("id, name"),
    supabase.from("Resistance_Levels").select("code, name"),
  ]);
  return {
    elements: Object.fromEntries((elements.data ?? []).map((e) => [e.id, e.name])),
    statusEffects: Object.fromEntries((statusEffects.data ?? []).map((e) => [e.id, e.name])),
    skills: Object.fromEntries((skills.data ?? []).map((e) => [e.id, e.name ?? ""])),
    levels: Object.fromEntries((levels.data ?? []).map((l) => [l.code, l.name])),
  };
}

/** 装備の効果の説明（強化値ぶん伸ばした値） */
export function describeEquipmentEffects(
  effects: Omit<PassiveRow, "skill_id">[],
  plus: number,
  growth: number,
  names: PassiveNames,
): string {
  return effects.map((p) => describePassive(scaleEquipmentEffect({ ...p, skill_id: 0 }, plus, growth), names)).join(" / ") || "効果なし";
}

/** 装備の売値（強化値 1 ごとに 5 割増し。DB の shop_sell_equipment と同じ） */
export const equipmentSellPrice = (sellPrice: number, plus: number) => Math.floor(sellPrice * (1 + plus * 0.5));
