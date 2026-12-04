import { describe, expect, it } from "vitest";
import {
  applyPassiveResist,
  applyPassiveStats,
  chanceBonus,
  expRateOf,
  modifiedMpCost,
  modifiedPower,
  pericaRateOf,
  skillModsOf,
  type PassiveRow,
} from "./passives";

const row = (o: Partial<PassiveRow>): PassiveRow => ({
  skill_id: 1,
  effect_type: "stat",
  stat: null,
  mode: "percent",
  value: null,
  element_id: null,
  status_effect_id: null,
  level: null,
  target_skill_id: null,
  target_element_id: null,
  target_category: null,
  ...o,
});
const stats = { hp: 100, mp: 40, atk: 50, def: 30, int: 20, spd: 10 };
const fire = { id: 5, element_id: 1, category: "attack", mp_cost: 10, power: 150 };
const heal = { id: 6, element_id: null, category: "heal", mp_cost: 8, power: 100 };

describe("パッシブ特技", () => {
  it("ステータス: % と固定値を足し合わせる。マイナスもあり、HP は 1 未満にならない", () => {
    const r = applyPassiveStats(stats, [
      row({ stat: "atk", mode: "percent", value: 20 }),
      row({ stat: "atk", mode: "fixed", value: 5 }),
      row({ stat: "spd", mode: "percent", value: -50 }),
      row({ stat: "hp", mode: "fixed", value: -500 }),
    ]);
    expect(r).toEqual({ hp: 1, mp: 40, atk: 65, def: 30, int: 20, spd: 5 });
  });

  it("耐性: 種族の耐性を上書きし、パッシブどうしでは強い方", () => {
    const r = applyPassiveResist(
      { "1": "weak", "2": "resist" },
      [
        row({ effect_type: "element_resist", element_id: 1, level: "resist" }),
        row({ effect_type: "element_resist", element_id: 1, level: "immune" }),
        row({ effect_type: "element_resist", element_id: 3, level: "weak" }),
        row({ effect_type: "status_resist", status_effect_id: 9, level: "immune" }),
      ],
      "element_resist",
    );
    expect(r).toEqual({ "1": "immune", "2": "resist", "3": "weak" });
  });

  it("特技の強化: 対象（特技・属性・種類・すべて）に合うものだけ効く", () => {
    const mods = skillModsOf([
      row({ effect_type: "skill_mp", mode: "percent", value: 50, target_element_id: 1 }),
      row({ effect_type: "skill_mp", mode: "fixed", value: 2 }),
      row({ effect_type: "skill_power", value: 30, target_skill_id: 5 }),
      row({ effect_type: "skill_power", value: 10, target_category: "heal" }),
      row({ effect_type: "skill_chance", value: 20, target_category: "attack" }),
    ]);
    expect(modifiedMpCost(mods, fire)).toBe(3); // 10 × 50% − 2
    expect(modifiedMpCost(mods, heal)).toBe(6); // 8 − 2
    expect(modifiedPower(mods, fire)).toBe(195);
    expect(modifiedPower(mods, heal)).toBe(110);
    expect(chanceBonus(mods, fire)).toBe(20);
    expect(chanceBonus(mods, heal)).toBe(0);
    // 「戦う」には効かない
    expect(modifiedMpCost(mods, { ...fire, id: 0 })).toBe(10);
  });

  it("経験値・ペリーカの倍率（% を足し算）", () => {
    expect(expRateOf([row({ effect_type: "exp_rate", value: 50 }), row({ effect_type: "exp_rate", value: 25 })])).toBe(1.75);
    expect(pericaRateOf([row({ effect_type: "perica_rate", value: 30 })])).toBe(1.3);
    expect(pericaRateOf([])).toBe(1);
  });
});
