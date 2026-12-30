import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";

export type SkillPayload = {
  name: string;
  description: string;
  category: "attack" | "heal" | "support" | "passive";
  attack_stat: string;
  defense_stat: string;
  power: number;
  mp_cost: number;
  target: "enemy" | "all_enemies" | "ally" | "all_allies" | "self" | "everyone";
  accuracy: number;
  element_id: number | null;
  slot_cost: number;
  /** ヒット数（最小〜最大）と、最小回数のあとに 1 回ずつ追加する確率（%） */
  hits_min: number;
  hits_max: number;
  hits_chance: number;
  /** true なら特技のヒット数だけを使う（パッシブの複数回ヒットと掛け算しない） */
  hits_only: boolean;
  /** 会心率（%）。null なら標準の 5% */
  crit_rate: number | null;
  /** 特技のタイプ（空ならタイプなし） */
  skill_type_id: number | null;
  /** 使ったあと、自分は倒れる（自爆） */
  self_faint: boolean;
  /** 使ったあと、自分の HP が最大 HP のこの % だけ増える（マイナスで減る）。null ならなし */
  self_hp_percent: number | null;
  /** 使ったあと自分にかかる効果の条件（いつも / 当たったとき / 外れたとき） */
  self_condition: "always" | "hit" | "miss";
  /** 吸収: 相手に与えたダメージのこの % だけ HP を回復する。null ならなし */
  drain_percent: number | null;
  /** 参照するステータスが from〜to のとき基礎ダメージ（回復量）が min〜max。空なら威力で計算 */
  stat_curve: { from: number; to: number; min: number; max: number }[];
  /** 相手がこの状態異常にかかっていれば、最終的なダメージに percent % をかける（攻撃のみ） */
  status_bonus: { status_effect_id: number; percent: number }[];
  /** HP・MP を参照するとき: null なら今の値（減ると弱くなる）、数字なら最大値 × その % */
  stat_ref_percent: number | null;
  /** 攻撃のみ: 身代わりを無視して、狙った相手に当たる */
  ignore_substitute: boolean;
  /** 行動の素早さの補正（%）。null なら補正なし（パッシブ特技・装備の補正が乗る） */
  speed_mod: number | null;
  /** 蘇生（回復で対象が味方 1 体・味方全体のとき）: 倒れた味方が生き返る確率（%）。null なら蘇生しない */
  revive_chance: number | null;
  /** 蘇生: 生き返ったときの HP（最大 HP の %） */
  revive_hp_percent: number;
  /** ダイス・スロット（null ならふつうの特技） */
  gamble_kind: "dice" | "slot" | null;
  slot_reels: number;
  slot_speed: number;
  slot_power_rate: number;
  slot_chance_rate: number;
};

/** 追加効果（to_self なら、使った本人にかける） */
export type SkillEffectPayload = { status_effect_id: number; chance: number; to_self?: boolean };
export type { PassivePayload } from "./PassiveEffectsEditor";
import type { PassivePayload } from "./PassiveEffectsEditor";
import type { BuffPayload } from "./BuffsEditor";
import type { GamblePayload, SlotSymbolRow } from "./GambleEditor";

/** 特技を保存する（id が null なら新しく作る）。戻り値の id で編集画面を開き直す */
export async function saveSkillAction(
  id: number | null,
  skill: SkillPayload,
  effects: SkillEffectPayload[],
  passives: PassivePayload[],
  buffs: BuffPayload[],
  gamble: GamblePayload,
): Promise<{ error?: string; id?: number }> {
  const supabase = createClient();
  if (!skill.name.trim()) return { error: "名前を入れてください" };

  const { data, error } = await supabase.rpc("save_skill", {
    p_skill_id: id as number,
    p_skill: skill as unknown as Json,
    p_effects: effects as unknown as Json,
    // パッシブ特技でなければ、パッシブの効果は空にする
    p_passives: (skill.category === "passive" ? passives : []) as unknown as Json,
    // ステータスアップ・デバフ解除（パッシブ特技なら空にする）
    p_buffs: (skill.category === "passive" ? [] : buffs) as unknown as Json,
    p_gamble: gamble as unknown as Json,
  });
  if (error) {
    if (error.message.includes("Skill_Passives_params")) return { error: "パッシブの効果に、足りない設定があります" };
    if (error.message.includes("Skill_Buffs_params")) return { error: "ステータスアップ・デバフ解除に、足りない設定があります" };
    return { error: error.message };
  }
  notifyChanged();
  return { id: data };
}

/** スロットの絵柄の一覧を保存する */
export async function saveSlotSymbolsAction(rows: (Omit<SlotSymbolRow, "id"> & { id: number | null })[]): Promise<{ error?: string }> {
  const supabase = createClient();
  const { error } = await supabase.rpc("save_slot_symbols", { p_symbols: rows as unknown as Json });
  if (error) return { error: error.message };
  notifyChanged();
  return {};
}

/** 特技を削除する */
export async function deleteSkillAction(id: number): Promise<{ error?: string }> {
  const supabase = createClient();
  const { error } = await supabase.rpc("delete_skill", { p_skill_id: id });
  if (error) return { error: error.message };
  notifyChanged();
  return {};
}

/** 図鑑の初期の特技を、並び順どおりに保存する */
export async function saveSpeciesSkillsAction(speciesId: number, skillIds: number[]): Promise<{ error?: string }> {
  const supabase = createClient();
  const { error } = await supabase.rpc("save_species_skills", { p_species_id: speciesId, p_skill_ids: skillIds });
  if (error) return { error: error.message };
  notifyChanged();
  return {};
}
