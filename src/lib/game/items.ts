import type { DownStat, ItemEffect } from "./battle";

/**
 * アイテムの効果（DB の Items の行 → ゲームで使う形）。画面とサーバーの両方で使う
 */

export type ItemEffectType = "none" | "recruit_boost" | "box_expand" | "heal_hp" | "heal_mp" | "stat_up" | "cure" | "exp_boost" | "dish" | "seed" | "farm_expand" | "explore_skip" | "egg" | "skill_learn";

export type ItemRow = {
  effect_type: string;
  effect_value: number | string | null;
  effect_mode: string;
  effect_target: string;
  effect_stat: string | null;
  effect_stages: number | null;
  effect_turns: number | null;
  /** 料理: 仲間になる確率 +% */
  dish_recruit_percent?: number | string | null;
  /** タネ: 育つ時間（分）と、収穫できる個数の範囲 */
  seed_grow_minutes?: number | null;
  seed_min_quantity?: number | null;
  seed_max_quantity?: number | null;
  seed_return_min?: number | null;
  seed_return_max?: number | null;
  /** タマゴ: 生まれるモンスターのランク（またはその種族）・レベル・ふ化にかかる時間（分） */
  egg_rank?: string | null;
  egg_level?: number | null;
  egg_species_id?: number | null;
  egg_species?: { name: string } | null;
  egg_hatch_minutes?: number | null;
  /** 特技を覚える: 覚えさせる特技 */
  learn_skill_id?: number | null;
  learn_skill?: { name: string | null } | null;
};

/** 育つ時間の表示（90 → 1 時間 30 分） */
export function formatMinutes(min: number): string {
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  return [d && `${d} 日`, h && `${h} 時間`, m && `${m} 分`].filter(Boolean).join(" ") || "0 分";
}

/** 戦闘で使うときの効果（戦闘で使えない効果なら null） */
export function battleItemEffect(row: ItemRow): ItemEffect | null {
  const value = Number(row.effect_value ?? 0);
  const target = row.effect_target === "all" ? "all" : "one";
  switch (row.effect_type) {
    case "recruit_boost":
      return { kind: "recruit_boost", multiplier: value };
    case "heal_hp":
    case "heal_mp":
      return { kind: row.effect_type, amount: value, mode: row.effect_mode === "percent" ? "percent" : "fixed", target };
    case "stat_up":
      if (!row.effect_stat || !row.effect_stages || !row.effect_turns) return null;
      return { kind: "stat_up", stat: row.effect_stat as DownStat, stages: row.effect_stages, turns: row.effect_turns, target };
    case "cure":
      return { kind: "cure", target };
    default:
      return null;
  }
}

/** HP・MP を回復する量（最大値と、固定値 / 割合から） */
export function healAmount(max: number, value: number, mode: string) {
  return mode === "percent" ? Math.floor((max * value) / 100) : Math.floor(value);
}

const STAT_LABEL: Record<string, string> = { atk: "攻撃", def: "防御", int: "賢さ", spd: "素早さ" };

/** 効果の説明（画面に出す短い文） */
export function describeItemEffect(row: ItemRow): string {
  const v = Number(row.effect_value ?? 0);
  const who = row.effect_target === "all" ? "味方全員" : "味方 1 体";
  switch (row.effect_type as ItemEffectType) {
    case "recruit_boost":
      return `敵 1 体の仲間になる確率を ${v} 倍にする（その戦闘の間）`;
    case "box_expand":
      return `控えの上限を ${v} 増やす`;
    case "heal_hp":
    case "heal_mp": {
      const what = row.effect_type === "heal_hp" ? "HP" : "MP";
      return `${who}の ${what} を ${row.effect_mode === "percent" ? `最大 ${what} の ${v}%` : v} 回復する`;
    }
    case "stat_up":
      return `${who}の${STAT_LABEL[row.effect_stat ?? ""] ?? "？"}を ${row.effect_stages} 段階上げる（${row.effect_turns} ターン）`;
    case "cure":
      return `${who}のステータスダウンを治す`;
    case "exp_boost":
      return `この探索の間、戦闘で得る経験値が ${v} 倍になる`;
    case "dish": {
      const recruit = Number(row.dish_recruit_percent ?? 0);
      return `料理。編成画面でセットすると探索に持っていける（探索 1 回で 1 個）${recruit > 0 ? `。仲間になる確率 +${recruit}%` : ""}`;
    }
    case "seed": {
      const min = row.seed_min_quantity ?? 1;
      const max = Math.max(min, row.seed_max_quantity ?? min);
      const rmin = row.seed_return_min ?? 0;
      const rmax = Math.max(rmin, row.seed_return_max ?? rmin);
      const back = rmax > 0 ? `（タネも ${rmin === rmax ? rmin : `${rmin}〜${rmax}`} 個戻る）` : "";
      return `マイハウスの農園に植えるタネ。${row.seed_grow_minutes ? formatMinutes(row.seed_grow_minutes) : "？"}で育ち、${min === max ? min : `${min}〜${max}`} 個収穫できる${back}`;
    }
    case "farm_expand":
      return `マイハウスの農園の区画を ${v} 増やす`;
    case "egg": {
      const time = formatMinutes(row.egg_hatch_minutes ?? 60);
      if (row.egg_species_id) return `マイハウスの預り所に置くと、${time}でふ化して ${row.egg_species?.name ?? "決まった種族のモンスター"} が生まれる（Lv${row.egg_level ?? 1}）`;
      return row.egg_rank
        ? `マイハウスの預り所に置くと、${time}でふ化して、ランク ${row.egg_rank} の通常合成で生まれるモンスターの中から 1 匹が生まれる（Lv${row.egg_level ?? 1}）`
        : "モンスターのタマゴ（生まれるモンスターが未設定）";
    }
    case "skill_learn":
      return row.learn_skill_id
        ? `モンスターに「${row.learn_skill?.name ?? "？"}」を覚えさせる（アイテム画面の「覚えさせる」から。枠が足りなければ特技を忘れさせる）`
        : "特技を覚えるアイテム（特技が未設定）";
    case "explore_skip":
      return "クリアしたことのあるエリアを、探索の画面の「スキップ」で一気に終わらせる（1 回で 1 枚。戦闘はすべて勝ちになる）";
    default:
      return "効果なし";
  }
}
