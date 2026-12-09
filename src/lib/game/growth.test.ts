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
  it("Lv1 は図鑑の初期値", () => {
    expect(statsAt(sp(), { level: 1, ...noAlloc })).toEqual({ hp: 10, mp: 10, atk: 5, def: 5, int: 5, spd: 5 });
  });
  it("Lv50 の目安: HP 10〜50 → 約500〜1200、MP 10〜50 → 約90〜700、その他 5〜30 → 約190〜590", () => {
    const low = statsAt(sp(), { level: 50, ...noAlloc });
    expect(low).toEqual({ hp: 493, mp: 89, atk: 192, def: 192, int: 192, spd: 192 });
    const high = statsAt(sp({ hp: 50, mp: 50, atk: 30, def: 30, int: 30, spd: 30 }), { level: 50, ...noAlloc });
    expect(high).toEqual({ hp: 1183, mp: 696, atk: 592, def: 592, int: 592, spd: 592 });
  });
  it("初期値が基準値（HP 20・MP 15・その他 13）なら、伸びは初期値に比例したときと同じ。高いほど比例以上に伸びる", () => {
    const mid = statsAt(sp({ hp: 20, mp: 15, atk: 13 }), { level: 50, ...noAlloc });
    // (3 + 13 × 0.22) × 49 = 287.1
    expect(mid.atk).toBe(13 + 287);
    // 初期値 30 は 13 の約 2.3 倍だが、Lv50 は約 2 倍（比例なら 500 で約 1.67 倍）
    expect(statsAt(sp({ atk: 30 }), { level: 50, ...noAlloc }).atk).toBe(592);
  });
  it("序盤はなだらかに伸びる（Lv2 で 1.3 倍以下）", () => {
    const lv1 = statsAt(sp(), { level: 1, ...noAlloc });
    const lv2 = statsAt(sp(), { level: 2, ...noAlloc });
    for (const k of ["hp", "mp", "atk"] as const) expect(lv2[k] / lv1[k]).toBeLessThanOrEqual(1.3);
  });
  it("初期値が小さくても毎レベル伸びる", () => {
    let prev = statsAt(sp(), { level: 1, ...noAlloc });
    for (let level = 2; level <= 50; level++) {
      const now = statsAt(sp(), { level, ...noAlloc });
      for (const k of ["hp", "mp", "atk"] as const) expect(now[k]).toBeGreaterThan(prev[k]);
      prev = now;
    }
  });
  it("atk〜spd の合計: 初期値合計 35 → 約970、95 → 約1900", () => {
    const sum = (s: ReturnType<typeof statsAt>) => s.atk + s.def + s.int + s.spd;
    expect(sum(statsAt(sp({ atk: 5, def: 5, int: 10, spd: 15 }), { level: 50, ...noAlloc }))).toBe(970);
    expect(sum(statsAt(sp({ atk: 30, def: 30, int: 20, spd: 15 }), { level: 50, ...noAlloc }))).toBeGreaterThan(1850);
  });
  it("初期値ではランクの成長倍率は一律 1（ランクで伸びは変わらない）", () => {
    const lv = (rank: string) => statsAt(sp({ rank }), { level: 50, ...noAlloc }).atk;
    expect(lv("E")).toBe(192);
    expect(lv("SS")).toBe(192);
    expect(statsAt(sp({ rank: null }), { level: 50, ...noAlloc }).atk).toBe(192);
  });
  it("ランクの成長倍率を変えると、成長量にかかる（初期値はそのまま）", () => {
    const table = { ...DEFAULT_RANK_TABLE, E: { ...DEFAULT_RANK_TABLE.E, growth_rate: 1.3 } };
    expect(statsAt(sp({ rank: "E" }), { level: 1, ...noAlloc }, table).atk).toBe(5);
    expect(statsAt(sp({ rank: "E" }), { level: 50, ...noAlloc }, table).atk).toBe(248); // 成長量 187 × 1.3
  });
  it("Lv50 で成長が止まる", () => {
    expect(statsAt(sp(), { level: 99, ...noAlloc })).toEqual(statsAt(sp(), { level: 50, ...noAlloc }));
  });
  it("LP: HP は 1回 +10、MP は +5、その他は +1", () => {
    const s = statsAt(sp(), { level: 1, ...noAlloc, alloc_hp: 2, alloc_mp: 2, alloc_atk: 3 });
    expect(s).toMatchObject({ hp: 30, mp: 20, atk: 8 });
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
