import { describe, expect, it } from "vitest";
import { applySizeRates, groupSize, sizeOf, type SizeRule } from "./size";

const rule = (size: number, o: Partial<SizeRule> = {}): SizeRule => ({
  size, skill_slots: 5, hp_rate: 1, mp_rate: 1, atk_rate: 1, def_rate: 1, int_rate: 1, spd_rate: 1, ...o,
});
const stats = { hp: 100, mp: 30, atk: 50, def: 40, int: 21, spd: 33 };

describe("サイズ", () => {
  it("サイズごと・ステータスごとの倍率をかける（切り捨て）。登録がなければそのまま", () => {
    const rules = [rule(2, { hp_rate: 1.5, spd_rate: 0.9, int_rate: 1.1 })];
    expect(applySizeRates(stats, 2, rules)).toEqual({ hp: 150, mp: 30, atk: 50, def: 40, int: 23, spd: 29 });
    expect(applySizeRates(stats, 3, rules)).toEqual(stats);
    expect(applySizeRates({ ...stats, hp: 1 }, 2, [rule(2, { hp_rate: 0.1 })]).hp).toBe(1);
  });

  it("サイズの合計はバトル・スタンバイ別々。空のサイズは 1", () => {
    const party = [
      { slot: 1, size: 3 },
      { slot: 4, size: 1 },
      { slot: 5, size: 2 },
      { slot: null, size: 4 },
    ];
    expect(groupSize(party, true)).toBe(4);
    expect(groupSize(party, false)).toBe(2);
    expect(sizeOf({ size: null })).toBe(1);
  });
});
