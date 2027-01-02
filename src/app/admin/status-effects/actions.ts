import { notifyChanged } from "@/lib/session";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";
import type { BuffPayload } from "../skills/BuffsEditor";

/** 状態異常の種類（計算は src/lib/game/battle.ts） */
export type StatusEffectType = "stat_down" | "confusion" | "poison" | "seal" | "paralysis" | "resist_down" | "sleep" | "charm" | "doom" | "endure" | "substitute" | "damage_taken" | "resist_up" | "type_seal" | "auto_revive" | "instant_death" | "destiny_bond" | "barrier";

/** 結界の種類（計算は src/lib/game/battle.ts） */
export type BarrierKind = "type_seal" | "damage_cap" | "crit" | "accuracy" | "reverse_heal" | "reverse_speed";

export type StatusEffectPayload = {
  name: string;
  description: string;
  effect_type: StatusEffectType;
  /** ステータスダウン: 下げるステータスと段階 */
  stat: "atk" | "def" | "int" | "spd";
  stages: number;
  /** 続くターン数（この間でランダム。混乱・ステータスダウンは使わない） */
  turns_min: number | null;
  turns_max: number | null;
  /** 毒: 最大 HP の % / 耐性低下: 下げる段階 / 被ダメージ増減: % */
  value: number | null;
  /** 混乱: ターンの終わりに治る確率 % / 眠り: ダメージで目が覚める確率 % */
  chance: number | null;
  /** 生き残る: 発動したときに自分にかかる状態異常（死亡カウントなど） */
  trigger_status_ids?: number[];
  /** 生き残る: 発動したときに自分にかかるステータスアップ・デバフ解除 */
  trigger_buffs?: BuffPayload[];
  /** 耐性あり（false: ガッツのようなバフ寄りのもの。耐性の画面に出さず、耐性も効かない） */
  has_resist: boolean;
  /** タイプ封印: 使えなくする特技のタイプ / 被ダメージ増減: 受ける攻撃の特技のタイプ（空ならすべて） */
  skill_type_id?: number | null;
  /** 被ダメージ増減: 受ける攻撃の属性（空ならすべて） */
  element_id?: number | null;
  /** 結界: 結界の種類（value はダメージ上限 / 会心率 %、skill_type_id は封印するタイプ） */
  barrier_kind?: BarrierKind | null;
};

export type StatusResistancePayload = { species_id: number; level: string };

/** DB のエラーを、画面に出すメッセージにする */
function message(error: { code?: string; message: string }) {
  if (error.code === "23505") return "同じ名前の状態異常がすでにあります";
  if (error.message.includes("no_absorb")) return "状態異常への耐性に「吸収」は設定できません";
  if (error.message.includes("Status_Effects_params")) return "設定が足りないか、範囲の外の値があります（被ダメージ増減は 0 以外、タイプ封印はタイプを選ぶ、結界はターン数と種類ごとの値を入れる）";
  return error.message;
}

/** 状態異常を保存する（id が null なら新しく作る） */
export async function saveStatusEffectAction(
  id: number | null,
  effect: StatusEffectPayload,
  resistances: StatusResistancePayload[],
): Promise<{ error?: string; id?: number }> {
  const supabase = createClient();
  if (!effect.name.trim()) return { error: "名前を入れてください" };

  const { data, error } = await supabase.rpc("save_status_effect", {
    p_id: id as number,
    p_effect: effect as unknown as Json,
    p_resistances: resistances as unknown as Json,
  });
  if (error) return { error: message(error) };
  notifyChanged();
  return { id: data };
}

/** 状態異常を削除する */
export async function deleteStatusEffectAction(id: number): Promise<{ error?: string }> {
  const supabase = createClient();
  const { error } = await supabase.rpc("delete_status_effect", { p_id: id });
  if (error) return { error: message(error) };
  notifyChanged();
  return {};
}
