import { describe, expect, it } from "vitest";
import { rollDrops, type SpeciesDrop } from "./drops";

const drops: SpeciesDrop[] = [
  { species_id: 1, item_id: 10, chance: 50, min_quantity: 1, max_quantity: 3 },
  { species_id: 1, item_id: 11, chance: 100, min_quantity: 2, max_quantity: 2 },
  { species_id: 2, item_id: 10, chance: 100, min_quantity: 1, max_quantity: 1 },
];

describe("rollDrops", () => {
  it("敵 1 体ごと・候補ごとに確率で判定し、同じアイテムはまとめる", () => {
    const seq = [0.1, 0.99, 0.5, 0.0];
    let i = 0;
    const got = rollDrops(
      [
        { speciesId: 1, name: "スライム" },
        { speciesId: 2, name: "リス" },
      ],
      drops,
      () => seq[i++] ?? 0,
    );
    // スライム: 10 が当たり（0.1*100 < 50）→ 個数 1+floor(0.99*3)=3。11 は必ず → 2。リス: 10 → 1
    expect(got).toEqual([
      { item_id: 10, quantity: 4, from: ["スライム", "リス"], speciesIds: [1, 2], rare: false },
      { item_id: 11, quantity: 2, from: ["スライム"], speciesIds: [1], rare: false },
    ]);
  });
  it("確率に外れると落とさない。候補のない種族は何も落とさない", () => {
    expect(rollDrops([{ speciesId: 1, name: "スライム" }], drops.slice(0, 1), () => 0.6)).toEqual([]);
    expect(rollDrops([{ speciesId: 3, name: "カメ" }], drops, () => 0)).toEqual([]);
  });
  it("レアドロップとして落とすと rare が付く", () => {
    const got = rollDrops([{ speciesId: 1, name: "スライム" }], [{ species_id: 1, item_id: 12, chance: 100, min_quantity: 1, max_quantity: 1, rarity: "rare" }], () => 0);
    expect(got).toEqual([{ item_id: 12, quantity: 1, from: ["スライム"], speciesIds: [1], rare: true }]);
  });
  it("ドロップ率アップの倍率を確率にかける（100 % まで）", () => {
    const one = [{ speciesId: 1, name: "スライム" }];
    // 50 % × 1.5 = 75 %: 0.7 なら当たる、0.8 なら外れる
    expect(rollDrops(one, drops.slice(0, 1), () => 0.7, 1.5)).toHaveLength(1);
    expect(rollDrops(one, drops.slice(0, 1), () => 0.8, 1.5)).toEqual([]);
    // 上限は 100 %
    expect(rollDrops(one, drops.slice(0, 1), () => 0.999, 10)).toHaveLength(1);
  });
});
