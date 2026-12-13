import { describe, expect, it } from "vitest";
import { describeFighterEffects } from "./fighter-effects";

describe("その他の効果（パッシブ特技・装備）の説明", () => {
  const names = { skills: { 2: "ひのこ" }, elements: { 1: "火" }, statusEffects: { 5: "眠り", 9: "ガッツ" }, skillTypes: { 3: "斬撃" } };

  it("特技の強化・複数回ヒット・複数回行動などを文にする（消費 MP は出さない）", () => {
    const lines = describeFighterEffects(
      {
        skillMods: [
          { kind: "hits", mode: "percent", value: 50, min: 2, max: 3, category: "attack" },
          { kind: "power", mode: "percent", value: 30, elementId: 1 },
          { kind: "mp", mode: "fixed", value: 1, elementId: 1 },
          { kind: "crit", mode: "percent", value: 10, skillId: 2 },
        ],
        multiAction: { min: 1, max: 2, chance: 40 },
        evasion: 10,
        actionSpeed: -20,
        damageTaken: 0.7,
        endure: 9,
      },
      names,
    );
    expect(lines).toEqual([
      "攻撃の特技と「戦う」が 2〜3 回ヒット（追加の確率 50%）",
      "火属性の特技の威力 +30%",
      "「ひのこ」の会心率 +10%",
      "1 ターンに 1〜2 回行動（追加の確率 40%）",
      "回避率 +10",
      "行動の素早さ -20%",
      "受けるダメージ 30% 減",
      "死に至るダメージを受けても HP 1 で生き残る（ガッツ。戦闘ごとに 1 回）",
    ]);
  });

  it("状態異常の付与・カウンター", () => {
    const lines = describeFighterEffects(
      {
        statusTriggers: [
          { when: "attack", statusId: 5, chance: 30, typeId: null },
          { when: "counter", statusId: 5, chance: 20, typeId: 3 },
        ],
        counters: [{ typeId: null, mode: "range", power: 0, min: 50, max: 150, chance: 40 }],
      },
      names,
    );
    expect(lines).toEqual([
      "攻撃（「戦う」も含む）が当たると、相手を 30% で眠りにする",
      "斬撃タイプの特技で攻撃されると、攻撃してきた相手を 20% で眠りにする",
      "攻撃（「戦う」も含む）を受けたら、40% の確率で攻撃してきた相手に反撃（威力 50〜150（ランダム））",
    ]);
  });

  it("効果がなければ空", () => {
    expect(describeFighterEffects({ damageTaken: 1, evasion: 0, multiAction: null })).toEqual([]);
  });
});
