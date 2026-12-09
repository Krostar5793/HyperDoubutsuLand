import { DEFAULT_RANK_TABLE } from "./ranks";
import { describe, expect, it } from "vitest";
import {
  allocationCost,
  expToNext,
  gainExp,
  statsAt,
  type SpeciesGrowthData,
} from "./growth";

const noAlloc = { alloc_hp: 0, alloc_mp: 0, alloc_atk: 0, alloc_def: 0, alloc_int: 0, alloc_spd: 0 };
const sp = (over: Partial<SpeciesGrowthData> = {}): SpeciesGrowthData => ({
  // 成長倍率 1 倍のランク（B）を基準にする
  rank: "B", hp: 10, mp: 10, atk: 5, def: 5, int: 5, spd: 5, ...over,
});

describe("expToNext", () => {
  it("50 × 1.1^(Lv-1) × ランク係数（切り捨て）", () => {
    expect(expToNext(1, "SS")).toBe(100);
    expect(expToNext(1, "E")).toBe(40);
    expect(expToNext(1, "D")).toBe(50);
    expect(expToNext(2, "D")).toBe(55);
    expect(expToNext(49, "SS")).toBe(9701);
    expect(expToNext(49, "E")).toBe(3880);
  });
  it("ランクが未設定ならエラー", () => {
    expect(() => expToNext(1, null)).toThrow();
    expect(() => expToNext(1, "Z")).toThrow();
  });
});

describe("statsAt", () => {
  const tgt = (over: Partial<SpeciesGrowthData> = {}) => sp({ hp: 600, mp: 150, atk: 300, def: 300, int: 300, spd: 300, ...over });
  it("Lv50 で図鑑の値（目標値）ちょうどになる", () => {
    expect(statsAt(tgt(), { level: 50, ...noAlloc })).toEqual({ hp: 600, mp: 150, atk: 300, def: 300, int: 300, spd: 300 });
    expect(statsAt(tgt({ atk: 1000 }), { level: 50, ...noAlloc }).atk).toBe(1000);
  });
  it("Lv1 は 固定値 + 目標値 × 割合（攻撃なら 5 + 目標値 × 0.015）", () => {
    expect(statsAt(tgt(), { level: 1, ...noAlloc })).toEqual({ hp: 27, mp: 9, atk: 9, def: 9, int: 9, spd: 9 });
    expect(statsAt(tgt({ atk: 1000 }), { level: 1, ...noAlloc }).atk).toBe(20);
  });
  it("序盤は種族の差が小さく、育つほど目標値の差に近づく（攻撃 300 と 1000）", () => {
    const ratio = (level: number) =>
      statsAt(tgt({ atk: 1000 }), { level, ...noAlloc }).atk / statsAt(tgt(), { level, ...noAlloc }).atk;
    expect(ratio(10)).toBeLessThan(1.6);
    expect(ratio(20)).toBeLessThan(2);
    expect(ratio(30)).toBeLessThan(2.5);
    expect(ratio(50)).toBeCloseTo(3.33, 1);
    // 途中の値（目標 300 はまっすぐ、1000 は後半ほど伸びる）
    expect([10, 30].map((level) => statsAt(tgt({ atk: 1000 }), { level, ...noAlloc }).atk)).toEqual([95, 430]);
    expect([10, 30].map((level) => statsAt(tgt(), { level, ...noAlloc }).atk)).toEqual([62, 181]);
  });
  it("毎レベル伸びる（目標値が小さくても）", () => {
    for (const species of [tgt(), tgt({ atk: 1000, mp: 0 }), sp({ hp: 1, mp: 0, atk: 1, def: 1, int: 1, spd: 1 })]) {
      let prev = statsAt(species, { level: 1, ...noAlloc });
      for (let level = 2; level <= 50; level++) {
        const now = statsAt(species, { level, ...noAlloc });
        for (const k of ["hp", "mp", "atk"] as const) expect(now[k]).toBeGreaterThan(prev[k]);
        prev = now;
      }
    }
  });
  it("ランクの成長倍率は一律 1（ランクで伸びは変わらない）", () => {
    const lv = (rank: string | null) => statsAt(tgt({ rank }), { level: 50, ...noAlloc }).atk;
    expect([lv("E"), lv("SS"), lv(null)]).toEqual([300, 300, 300]);
  });
  it("ランクの成長倍率・合成のボーナスは Lv1 からの伸びにかかる", () => {
    const table = { ...DEFAULT_RANK_TABLE, E: { ...DEFAULT_RANK_TABLE.E, growth_rate: 1.2 } };
    expect(statsAt(tgt({ rank: "E" }), { level: 1, ...noAlloc }, table).atk).toBe(9);
    expect(statsAt(tgt({ rank: "E" }), { level: 50, ...noAlloc }, table).atk).toBe(9 + Math.floor(291 * 1.2));
    expect(statsAt(tgt(), { level: 50, ...noAlloc, growth_bonus: { atk: 0.1 }, stat_bonus: { atk: 5 } }).atk).toBe(9 + 320 + 5);
  });
  it("Lv50 で成長が止まる", () => {
    expect(statsAt(tgt(), { level: 99, ...noAlloc })).toEqual(statsAt(tgt(), { level: 50, ...noAlloc }));
  });
  it("LP: HP は 1回 +10、MP は +5、その他は +1", () => {
    const s = statsAt(tgt(), { level: 1, ...noAlloc, alloc_hp: 2, alloc_mp: 2, alloc_atk: 3 });
    expect(s).toMatchObject({ hp: 47, mp: 19, atk: 12 });
  });
});

describe("allocationCost", () => {
  it("10回ごとに 5 増える", () => {
    expect(allocationCost(0)).toBe(5);
    expect(allocationCost(9)).toBe(5);
    expect(allocationCost(10)).toBe(10);
    expect(allocationCost(19)).toBe(10);
    expect(allocationCost(20)).toBe(15);
  });
});

describe("gainExp", () => {
  const m = { level: 1, exp: 0, level_cap: 99, limit_points: 0 };
  it("足りなければレベルは上がらない", () => {
    expect(gainExp(m, "D", 49)).toMatchObject({ level: 1, exp: 49, levelsGained: 0 });
  });
  it("一度に複数レベル上がり、余りは持ち越す", () => {
    // D: Lv1→2 = 50, Lv2→3 = 55
    expect(gainExp(m, "D", 110)).toMatchObject({ level: 3, exp: 5, levelsGained: 2 });
  });
  it("Lv51 以降は 1レベルごとに 5 LP", () => {
    const r = gainExp({ ...m, level: 49 }, "E", 1_000_000);
    expect(r.level).toBeGreaterThan(52);
    expect(r.limit_points).toBe((r.level - 50) * 5);
  });
  it("上限に達したら残りは捨てる", () => {
    const r = gainExp({ ...m, level: 98 }, "E", 10_000_000);
    expect(r).toMatchObject({ level: 99, exp: 0, levelsGained: 1 });
    expect(r.overflow).toBe(10_000_000 - expToNext(98, "E"));
    expect(gainExp({ ...m, level: 99 }, "E", 100)).toMatchObject({ level: 99, exp: 0, overflow: 100 });
  });
  it("上限を変えられる", () => {
    expect(gainExp({ ...m, level_cap: 3 }, "D", 10_000).level).toBe(3);
  });
});
