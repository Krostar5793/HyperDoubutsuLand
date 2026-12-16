/** 特技の種類・対象の表示名（管理画面などで使う） */
export const SKILL_CATEGORY_LABELS = {
  attack: "攻撃",
  heal: "回復",
  support: "効果のみ",
  passive: "パッシブ",
} as const;

export const SKILL_TARGET_LABELS = {
  enemy: "敵1体",
  all_enemies: "敵全体",
  ally: "味方1体",
  all_allies: "味方全体",
  everyone: "敵味方全体",
  self: "自分",
} as const;
