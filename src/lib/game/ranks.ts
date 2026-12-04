/**
 * ランク。DB の Ranks テーブルと対応する（値の正は DB 側。ここは初期値）。
 */
export const RANKS = ["SS", "S", "A", "B", "C", "D", "E"] as const;
export type Rank = (typeof RANKS)[number];

export type RankData = {
  code: Rank;
  /** 必要経験値の係数 */
  exp_rate: number;
  /** 戦闘後に仲間になる確率（0〜1） */
  recruit_rate: number;
  /**
   * 成長倍率。Lv50 までに伸びる量にかける（低いランクほど大きくして、大器晩成にする）。
   * 初期値の差はそのままで、Lv50 ではランクの差が縮まる。昔の Ranks の行にはない（1）
   */
  growth_rate?: number;
};

export type RankTable = Record<Rank, RankData>;

export const DEFAULT_RANK_TABLE: RankTable = {
  SS: { code: "SS", exp_rate: 2.0, recruit_rate: 0.001, growth_rate: 0.85 },
  S: { code: "S", exp_rate: 1.8, recruit_rate: 0.005, growth_rate: 0.9 },
  A: { code: "A", exp_rate: 1.6, recruit_rate: 0.01, growth_rate: 0.95 },
  B: { code: "B", exp_rate: 1.4, recruit_rate: 0.02, growth_rate: 1.0 },
  C: { code: "C", exp_rate: 1.2, recruit_rate: 0.05, growth_rate: 1.1 },
  D: { code: "D", exp_rate: 1.0, recruit_rate: 0.1, growth_rate: 1.2 },
  E: { code: "E", exp_rate: 0.8, recruit_rate: 0.2, growth_rate: 1.3 },
};

/** DB から取得した Ranks の行を、code で引ける表にする */
export function toRankTable(rows: RankData[]): RankTable {
  const table = { ...DEFAULT_RANK_TABLE };
  for (const row of rows) {
    table[row.code] = {
      ...row,
      exp_rate: Number(row.exp_rate),
      recruit_rate: Number(row.recruit_rate),
      growth_rate: row.growth_rate === undefined || row.growth_rate === null ? table[row.code]?.growth_rate : Number(row.growth_rate),
    };
  }
  return table;
}

/** そのランクの成長倍率（ランクが空・不明なら 1） */
export function growthRateOf(rank: string | null, table: RankTable = DEFAULT_RANK_TABLE): number {
  if (rank === null || !(rank in table)) return 1;
  return Number(table[rank as Rank].growth_rate ?? 1);
}

export function getRank(rank: string | null, table: RankTable = DEFAULT_RANK_TABLE): RankData {
  if (rank === null || !(rank in table)) {
    throw new Error(`ランクが未設定または不正です: ${rank}`);
  }
  return table[rank as Rank];
}
