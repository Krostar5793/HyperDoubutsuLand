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

/** 特技の説明に出す、攻撃の特技が参照するステータス（攻撃の特技でなければ null） */
export function skillStatText(k: {
  category: string;
  attack_stat?: string | null;
  defense_stat?: string | null;
  stat_ref_percent?: number | null;
  stat_curve?: unknown;
}): string | null {
  if (k.category !== "attack" || !k.attack_stat) return null;
  const label = (s: string) => SKILL_STAT_LABELS[s as keyof typeof SKILL_STAT_LABELS] ?? s;
  const p = k.stat_ref_percent == null ? null : Number(k.stat_ref_percent);
  const own =
    (k.attack_stat === "hp" || k.attack_stat === "mp") && p != null && p > 0
      ? `最大${label(k.attack_stat)}の${p}%`
      : k.attack_stat === "hp" || k.attack_stat === "mp"
        ? `今の${label(k.attack_stat)}`
        : label(k.attack_stat);
  // 区間（stat_curve）の特技は、相手のステータスを引かない
  if (Array.isArray(k.stat_curve) && k.stat_curve.length > 0) return `参照: ${own}`;
  const def = k.defense_stat === "hp" || k.defense_stat === "mp" ? `今の${label(k.defense_stat)}` : label(k.defense_stat ?? "def");
  return `参照: ${own} → 相手の${def}`;
}

export const SLOT_LABEL = (slot: number | null, inStorage = false) => {
  if (inStorage) return "保管庫";
  if (slot === null) return "控え";
  return slot <= 4 ? `バトル ${slot}` : `スタンバイ ${slot - 4}`;
};
