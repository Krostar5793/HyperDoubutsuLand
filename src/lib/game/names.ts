import type { Stat } from "./growth";

export const STAT_LABELS: Record<Stat, string> = {
  hp: "HP",
  mp: "MP",
  atk: "攻撃",
  def: "防御",
  int: "賢さ",
  spd: "素早さ",
};

/** 特技が参照できるステータス（レベルも） */
export const SKILL_STAT_LABELS: Record<Stat | "level", string> = { ...STAT_LABELS, level: "レベル" };

/** 特技の説明に出す、攻撃・回復の特技が参照する使う側のステータス（それ以外の特技なら null） */
export function skillStatText(k: { category: string; attack_stat?: string | null; stat_ref_percent?: number | null }): string | null {
  if ((k.category !== "attack" && k.category !== "heal") || !k.attack_stat) return null;
  const label = SKILL_STAT_LABELS[k.attack_stat as keyof typeof SKILL_STAT_LABELS] ?? k.attack_stat;
  const p = k.stat_ref_percent == null ? null : Number(k.stat_ref_percent);
  if (k.attack_stat === "hp" || k.attack_stat === "mp") return p != null && p > 0 ? `参照: 最大${label}の${p}%` : `参照: 今の${label}`;
  return `参照: ${label}`;
}

export const SLOT_LABEL = (slot: number | null, inStorage = false) => {
  if (inStorage) return "保管庫";
  if (slot === null) return "控え";
  return slot <= 4 ? `バトル ${slot}` : `スタンバイ ${slot - 4}`;
};
