import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { cachedMaster } from "@/lib/master-cache";
import { describePassive, scaleEquipmentEffect, type PassiveRow } from "./passives";

/** 装備はモンスター 1 体につき 1 つまで身に着けられる（種類の区別はない） */

/** 強化値の上限 */
export const MAX_PLUS = 10;

/** 「木の剣+3」のような名前 */
export const equipmentName = (name: string, plus: number) => (plus > 0 ? `${name}+${plus}` : name);


type Client = SupabaseClient<Database>;
export type PassiveNames = NonNullable<Parameters<typeof describePassive>[1]>;

/** 効果の説明に使う名前（属性・状態異常・特技・耐性段階） */
export async function loadPassiveNames(supabase: Client): Promise<PassiveNames> {
  // 画面を移るたびに読み直さないよう、しばらく覚えておく（読めなかったときは空の名前で続ける）
  return cachedMaster("passive-names", () => fetchPassiveNames(supabase)).catch(() => ({
    elements: {},
    statusEffects: {},
    skills: {},
    levels: {},
    skillTypes: {},
  }));
}

async function fetchPassiveNames(supabase: Client): Promise<PassiveNames> {
  const [elements, statusEffects, skills, levels, skillTypes] = await Promise.all([
    supabase.from("Elements").select("id, name"),
    supabase.from("Status_Effects").select("id, name"),
    supabase.from("Skills").select("id, name"),
    supabase.from("Resistance_Levels").select("code, name"),
    supabase.from("Skill_Types").select("id, name"),
  ]);
  for (const r of [elements, statusEffects, skills, levels, skillTypes]) if (r.error) throw new Error(r.error.message);
  return {
    elements: Object.fromEntries((elements.data ?? []).map((e) => [e.id, e.name])),
    statusEffects: Object.fromEntries((statusEffects.data ?? []).map((e) => [e.id, e.name])),
    skills: Object.fromEntries((skills.data ?? []).map((e) => [e.id, e.name ?? ""])),
    levels: Object.fromEntries((levels.data ?? []).map((l) => [l.code, l.name])),
    skillTypes: Object.fromEntries((skillTypes.data ?? []).map((t) => [t.id, t.name])),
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
