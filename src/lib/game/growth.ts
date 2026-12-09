import { DEFAULT_RANK_TABLE, getRank, growthRateOf, type RankTable } from "./ranks";

/**
 * 育成（レベル・経験値・ステータス・リミットポイント（LP））の計算。
 *
 * ※ 同じ計算を DB 関数（grant_exp / allocate_limit_point）でも行っている。
 *   ここの定数や式を変えるときは、マイグレーションの SQL も合わせて変えること。
 */

export { RANKS, type Rank } from "./ranks";

export const GROWTH = {
  /** Lv1→2 の必要経験値の基準 */
  baseExp: 50,
  /** レベルごとの必要経験値の増加率（1.1 = 毎レベル1割増） */
  expGrowth: 1.1,
  /**
   * 図鑑（Monster_Species）の hp〜spd は「Lv50 の値（目標値）」。そこまでの伸び方:
   *   Lv1 の値   = lv1Flat + 目標値 × lv1Rate（目標値より大きくはならない）
   *   共通の伸び = Lv1 から min(目標値, common) まで、レベルに沿ってまっすぐ伸びる（全種族ほぼ同じペース）
   *   上乗せ     = 目標値 − common のぶん。((Lv−1)/49) ^ extraExponent で後半ほど大きく伸びる
   * 序盤は種族の差が小さく、育つほど個性（目標値の差）がはっきりする。
   * 例（攻撃）: 目標 300 → Lv1 9 / Lv10 62 / Lv30 181、目標 1000 → Lv1 20 / Lv10 95 / Lv30 430
   */
  statGrowth: {
    hp: { lv1Flat: 15, lv1Rate: 0.02, common: 400 },
    mp: { lv1Flat: 5, lv1Rate: 0.03, common: 100 },
    atk: { lv1Flat: 5, lv1Rate: 0.015, common: 300 },
    def: { lv1Flat: 5, lv1Rate: 0.015, common: 300 },
    int: { lv1Flat: 5, lv1Rate: 0.015, common: 300 },
    spd: { lv1Flat: 5, lv1Rate: 0.015, common: 300 },
  },
  /** 上乗せ（目標値 − common）の伸び方の指数。大きいほど後半に寄る */
  extraExponent: 2,
  /** 1 レベルごとに必ず伸びる最低量（序盤に伸びないレベルができないように） */
  minGrowthPerLevel: 1,
  /** 基礎ステータスの成長が止まるレベル */
  growthStopLevel: 50,
  /** 成長が止まった後、1レベルごとに得られる LP */
  limitPointsPerLevel: 5,
  /** LP を振るときの最初の消費量 */
  allocationBaseCost: 5,
  /** 何回振るごとに消費量が増えるか */
  allocationCostStepEvery: 10,
  /** 消費量の増え幅 */
  allocationCostStep: 5,
  /** 1回振ったときの上昇量 */
  allocationGain: { hp: 10, mp: 5, atk: 1, def: 1, int: 1, spd: 1 },
  /** 標準のレベル上限 */
  defaultLevelCap: 99,
} as const;

/** 図鑑の目標値（Lv50 の値）から Lv1 の値を出す（HP は 1 以上） */
export function lv1Of(stat: Stat, target: number): number {
  const { lv1Flat, lv1Rate } = GROWTH.statGrowth[stat];
  const v = Math.min(Math.floor(lv1Flat + target * lv1Rate), target);
  return stat === "hp" ? Math.max(1, v) : Math.max(0, v);
}

/** 闘技場で戦うときのレベル（全員この値に固定） */
export const ARENA_LEVEL = 50;

export const STATS = ["hp", "mp", "atk", "def", "int", "spd"] as const;
export type Stat = (typeof STATS)[number];
export type Stats = Record<Stat, number>;

/** 図鑑（Monster_Species）のうち育成に関係する列 */
export type SpeciesGrowthData = {
  rank: string | null;
} & Record<Stat, number | null>;

/** 所持モンスター（Player_Monsters）のうち育成に関係する列 */
export type MonsterGrowthData = {
  level: number;
  /** 現在のレベルで貯まっている経験値（レベルアップで 0 から数え直す） */
  exp: number;
  level_cap: number;
  limit_points: number;
} & Record<`alloc_${Stat}`, number>;

/** level → level+1 に必要な経験値（ランク係数は Ranks.exp_rate） */
export function expToNext(
  level: number,
  rank: string | null,
  ranks: RankTable = DEFAULT_RANK_TABLE,
): number {
  return Math.floor(
    GROWTH.baseExp * Math.pow(GROWTH.expGrowth, level - 1) * getRank(rank, ranks).exp_rate,
  );
}

/** 合成で付くボーナス。DB では jsonb（{ "atk": 0.2 } など）で持つ */
export type StatBonusMap = Partial<Record<Stat, number>>;

/** DB の jsonb を StatBonusMap として読む（不正な値は無視） */
export function toBonusMap(value: unknown): StatBonusMap {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: StatBonusMap = {};
  for (const stat of STATS) {
    const v = Number((value as Record<string, unknown>)[stat]);
    if (Number.isFinite(v) && v !== 0) result[stat] = v;
  }
  return result;
}

/**
 * 指定レベルのステータス（LP を振った分・合成のボーナスを含む）
 *   growth_bonus: Lv50 までの成長量を何割増やすか（0.2 なら 2 割増）
 *   stat_bonus  : ステータスに足す値
 *   ranks       : ランクの表（成長倍率 growth_rate を使う。省略すると初期値）
 */
export function statsAt(
  species: SpeciesGrowthData,
  monster: Pick<MonsterGrowthData, "level"> &
    Record<`alloc_${Stat}`, number> & { growth_bonus?: unknown; stat_bonus?: unknown },
  ranks: RankTable = DEFAULT_RANK_TABLE,
): Stats {
  const rankRate = growthRateOf(species.rank, ranks);
  const growthBonus = toBonusMap(monster.growth_bonus);
  const statBonus = toBonusMap(monster.stat_bonus);
  const grownLevels = Math.min(monster.level, GROWTH.growthStopLevel) - 1;
  const result = {} as Stats;
  const t = grownLevels / (GROWTH.growthStopLevel - 1);
  for (const stat of STATS) {
    const target = species[stat] ?? 0;
    const lv1 = lv1Of(stat, target);
    const commonEnd = Math.max(lv1, Math.min(target, GROWTH.statGrowth[stat].common));
    // 共通の伸び（まっすぐ）＋ 上乗せ（後半ほど大きい）。ランクの成長倍率・合成のボーナスは伸びの量にかける。切り捨ては最後に 1 回
    const total =
      ((commonEnd - lv1) * t + Math.max(0, target - commonEnd) * Math.pow(t, GROWTH.extraExponent)) *
      rankRate *
      (1 + (growthBonus[stat] ?? 0));
    const growth = Math.max(Math.floor(total + 1e-9), GROWTH.minGrowthPerLevel * grownLevels);
    const bonus = monster[`alloc_${stat}`] * GROWTH.allocationGain[stat] + Math.floor(statBonus[stat] ?? 0);
    result[stat] = lv1 + growth + bonus;
  }
  return result;
}

/** そのステータスに次の 1 回を振るのに必要な LP */
export function allocationCost(timesAllocated: number): number {
  return (
    GROWTH.allocationBaseCost +
    GROWTH.allocationCostStep *
      Math.floor(timesAllocated / GROWTH.allocationCostStepEvery)
  );
}

/** このレベルに上がったときに得られる LP */
export function limitPointsForReaching(level: number): number {
  return level > GROWTH.growthStopLevel ? GROWTH.limitPointsPerLevel : 0;
}

export type ExpGainResult = {
  level: number;
  exp: number;
  limit_points: number;
  levelsGained: number;
  /** 上限に達して捨てられた経験値 */
  overflow: number;
};

/**
 * 経験値を加える。上限レベルに達したら、それ以上の経験値は捨てる。
 */
export function gainExp(
  monster: Pick<MonsterGrowthData, "level" | "exp" | "level_cap" | "limit_points">,
  rank: string | null,
  amount: number,
  ranks: RankTable = DEFAULT_RANK_TABLE,
): ExpGainResult {
  let { level, exp, limit_points } = monster;
  let rest = exp + amount;
  let levelsGained = 0;

  while (level < monster.level_cap) {
    const need = expToNext(level, rank, ranks);
    if (rest < need) break;
    rest -= need;
    level += 1;
    levelsGained += 1;
    limit_points += limitPointsForReaching(level);
  }

  let overflow = 0;
  if (level >= monster.level_cap) {
    overflow = rest;
    rest = 0;
  }
  exp = rest;
  return { level, exp, limit_points, levelsGained, overflow };
}
