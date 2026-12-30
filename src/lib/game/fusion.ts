import { GROWTH, STATS, statsAt, type Stat, type StatBonusMap } from "./growth";
import { RANKS, type Rank } from "./ranks";

/**
 * 合成のルール（サーバー側で検証・計算に使う。画面の表示にも使う）
 *
 *   ・親は Lv10 以上の 2 体（同じ種族どうしも可）
 *   ・親と同じ種族は、いつでも候補（属性・ランク・fusion_selectable に関係なく。育て直せるように）
 *   ・子の候補: 属性が親のどちらかと同じ（属性なしの親がいれば属性なしも）で、
 *              ランクが親の低い方とちょうど同じもの（Monster_Species.fusion_selectable = true のもの）
 *   ・親が同じランクで、レベル合計が Ranks.fusion_rankup_level_sum 以上なら、1 つ上のランクも候補
 *   ・特別な組み合わせ（Fusion_Recipes）なら、その子も候補（fusion_selectable に関係なく）
 *   ・4体合成（Fusion_Quad_Recipes）: 2 体それぞれの両親（祖父母）の組み合わせが合えば、その子も候補。
 *     両親の順番も、2 体の順番も問わない。両親は合成で生まれたときに記録される（それ以外の個体は両親なし）
 *   ・子の特技: 両親の特技から選ぶ。使用枠（Skills.slot_cost）の合計が子の枠の数まで
 *   ・成長ボーナス: 両親の 攻撃・防御・賢さ・素早さ のうち最も高い項目の、Lv50 までの成長量を 2 割増
 *   ・LP ボーナス: 両親が LP で上げた分の 3 割を、子のステータスに足す
 *   ・ボーナスは親から子へ引き継がない（毎回、その時点の親から計算する）
 */

export const FUSION = {
  minParentLevel: 10,
  /** 成長ボーナスの割合 */
  growthBonusRate: 0.2,
  /** 成長ボーナスの対象を比べるステータス（HP・MP は除く） */
  growthBonusStats: ["atk", "def", "int", "spd"] as Stat[],
  /** LP で上げた分のうち、子に足す割合 */
  limitPointBonusRate: 0.3,
} as const;

export type FusionSpecies = {
  id: number;
  name: string;
  rank: string | null;
  element_id: number | null;
  fusion_selectable: boolean;
  /** 統計の計算用（初期値） */
  hp: number | null;
  mp: number | null;
  atk: number | null;
  def: number | null;
  int: number | null;
  spd: number | null;
};

export type FusionParent = {
  id: string;
  level: number;
  species: FusionSpecies;
  alloc_hp: number;
  alloc_mp: number;
  alloc_atk: number;
  alloc_def: number;
  alloc_int: number;
  alloc_spd: number;
  growth_bonus?: unknown;
  stat_bonus?: unknown;
  /** 両親の種族（合成で生まれた個体のみ） */
  parent_a_species_id?: number | null;
  parent_b_species_id?: number | null;
  /** その個体が今使える特技（個体の特技があればそれ、なければ図鑑の特技） */
  skillIds: number[];
  /** ロックしている（合成の親に使えない） */
  locked?: boolean;
};

export type FusionRecipe = { parent_a_species_id: number; parent_b_species_id: number; child_species_id: number };
/** 4体合成: 「両親が a1・a2 の個体」＋「両親が b1・b2 の個体」→ 子 */
export type QuadRecipe = {
  a1_species_id: number;
  a2_species_id: number;
  b1_species_id: number;
  b2_species_id: number;
  child_species_id: number;
};
export type RankRule = { code: string; fusion_rankup_level_sum: number | null };

export type FusionCandidate = {
  speciesId: number;
  /** normal: 通常 / rankup: ランクアップ / recipe: 特別な組み合わせ / quad: 4体合成 */
  kind: "normal" | "rankup" | "recipe" | "quad";
};

const rankIndex = (r: string | null) => (r === null ? -1 : RANKS.indexOf(r as Rank));

/** 親 2 体の合成で生まれる候補 */
export function fusionCandidates(
  a: FusionParent,
  b: FusionParent,
  allSpecies: FusionSpecies[],
  recipes: FusionRecipe[],
  rankRules: RankRule[],
  quadRecipes: QuadRecipe[] = [],
): FusionCandidate[] {
  const ia = rankIndex(a.species.rank);
  const ib = rankIndex(b.species.rank);
  if (ia < 0 || ib < 0) return [];
  // RANKS は SS → E の順なので、インデックスが大きいほど低いランク
  const lower = Math.max(ia, ib);
  const elements = new Set([a.species.element_id, b.species.element_id]);

  const result = new Map<number, FusionCandidate>();
  const add = (s: FusionSpecies, kind: FusionCandidate["kind"]) => {
    if (!result.has(s.id)) result.set(s.id, { speciesId: s.id, kind });
  };

  // 親と同じ種族は、いつでも候補（属性・ランクに関係なく）
  for (const p of [a.species, b.species]) {
    const s = allSpecies.find((x) => x.id === p.id);
    if (s) add(s, "normal");
  }

  // 通常の候補にできるか（fusion_selectable が false でも、親と同じ種族なら）
  const selectable = (s: FusionSpecies) => s.fusion_selectable || s.id === a.species.id || s.id === b.species.id;
  for (const s of allSpecies) {
    if (selectable(s) && elements.has(s.element_id) && rankIndex(s.rank) === lower) add(s, "normal");
  }

  // ランクアップ: 同じランクで、レベル合計が基準以上
  const rule = rankRules.find((r) => r.code === a.species.rank);
  if (ia === ib && lower > 0 && rule?.fusion_rankup_level_sum && a.level + b.level >= rule.fusion_rankup_level_sum) {
    for (const s of allSpecies) {
      if (selectable(s) && elements.has(s.element_id) && rankIndex(s.rank) === lower - 1) add(s, "rankup");
    }
  }

  // 特別な組み合わせ（親の順番は問わない）
  const pair = [a.species.id, b.species.id].sort((x, y) => x - y).join("-");
  for (const r of recipes) {
    if ([r.parent_a_species_id, r.parent_b_species_id].sort((x, y) => x - y).join("-") === pair) {
      const s = allSpecies.find((x) => x.id === r.child_species_id);
      if (s) result.set(s.id, { speciesId: s.id, kind: "recipe" });
    }
  }

  // 4体合成（祖父母の組み合わせ。両親の順番も 2 体の順番も問わない）
  const pa = parentsKey(a);
  const pb = parentsKey(b);
  if (pa && pb) {
    const mine = [pa, pb].sort().join("|");
    for (const r of quadRecipes) {
      const key = [pairKey(r.a1_species_id, r.a2_species_id), pairKey(r.b1_species_id, r.b2_species_id)].sort().join("|");
      if (key !== mine) continue;
      const s = allSpecies.find((x) => x.id === r.child_species_id);
      if (s) result.set(s.id, { speciesId: s.id, kind: "quad" });
    }
  }

  return [...result.values()];
}

const pairKey = (x: number, y: number) => `${Math.min(x, y)}-${Math.max(x, y)}`;

/**
 * 合成で使われた特別な組み合わせ（2体・4体）の id。図鑑で「合成したことのある組み合わせ」として記録する
 */
export function usedRecipeIds(
  a: FusionParent,
  b: FusionParent,
  childSpeciesId: number,
  recipes: (FusionRecipe & { id: number })[],
  quadRecipes: (QuadRecipe & { id: number })[],
): { recipeIds: number[]; quadIds: number[] } {
  const pair = pairKey(a.species.id, b.species.id);
  const recipeIds = recipes
    .filter((r) => r.child_species_id === childSpeciesId && pairKey(r.parent_a_species_id, r.parent_b_species_id) === pair)
    .map((r) => r.id);
  const pa = parentsKey(a);
  const pb = parentsKey(b);
  const mine = pa && pb ? [pa, pb].sort().join("|") : null;
  const quadIds = mine
    ? quadRecipes
        .filter(
          (r) =>
            r.child_species_id === childSpeciesId &&
            [pairKey(r.a1_species_id, r.a2_species_id), pairKey(r.b1_species_id, r.b2_species_id)].sort().join("|") === mine,
        )
        .map((r) => r.id)
    : [];
  return { recipeIds, quadIds };
}
/** 個体の両親の組み合わせ（両親が記録されていなければ null） */
const parentsKey = (p: FusionParent) =>
  p.parent_a_species_id != null && p.parent_b_species_id != null ? pairKey(p.parent_a_species_id, p.parent_b_species_id) : null;

/** 合成できる親か（レベルと、同じ個体でないか） */
export function checkParents(a: FusionParent, b: FusionParent): string | null {
  if (a.id === b.id) return "同じモンスターどうしは合成できません";
  if (a.locked || b.locked) return "ロックしているモンスターは合成に使えません（モンスターの詳細でロックを外してください）";
  if (a.level < FUSION.minParentLevel || b.level < FUSION.minParentLevel) {
    return `合成できるのは Lv${FUSION.minParentLevel} 以上のモンスターです`;
  }
  return null;
}

/** 子に付くボーナス */
export function fusionBonuses(a: FusionParent, b: FusionParent): { growth_bonus: StatBonusMap; stat_bonus: StatBonusMap; bestStat: Stat } {
  // 成長ボーナス: 両親の同じ項目を足した値が最も高い項目（同じ値なら 攻撃→防御→賢さ→素早さ の順）
  const sa = statsAt(a.species, a);
  const sb = statsAt(b.species, b);
  let bestStat: Stat = FUSION.growthBonusStats[0];
  let best = -Infinity;
  for (const stat of FUSION.growthBonusStats) {
    const total = sa[stat] + sb[stat];
    if (total > best) {
      best = total;
      bestStat = stat;
    }
  }

  // LP ボーナス: 両親が LP で上げた分の 3 割
  const stat_bonus: StatBonusMap = {};
  for (const stat of STATS) {
    const gained = (a[`alloc_${stat}`] + b[`alloc_${stat}`]) * GROWTH.allocationGain[stat];
    const v = Math.floor(gained * FUSION.limitPointBonusRate);
    if (v > 0) stat_bonus[stat] = v;
  }

  return { growth_bonus: { [bestStat]: FUSION.growthBonusRate }, stat_bonus, bestStat };
}

/** 子の特技の選び方が正しいか（両親の特技の中から・重複なし・使用枠が枠の数まで） */
export function checkSkillChoice(
  chosen: number[],
  a: FusionParent,
  b: FusionParent,
  slotCost: (skillId: number) => number,
  slots: number,
  /** 生まれる子の初期の特技（図鑑の特技）。両親の特技と同じように選べる */
  childDefaults: number[] = [],
): string | null {
  const allowed = new Set([...a.skillIds, ...b.skillIds, ...childDefaults]);
  if (new Set(chosen).size !== chosen.length) return "同じ特技を 2 つは選べません";
  if (chosen.some((id) => !allowed.has(id))) return "両親も生まれる子も持っていない特技は選べません";
  const used = chosen.reduce((sum, id) => sum + slotCost(id), 0);
  if (used > slots) return `特技の枠が足りません（使用 ${used} / 枠 ${slots}）`;
  return null;
}
