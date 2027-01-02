import { describe, expect, it } from "vitest";
import {
  accuracyBonus,
  applyPassiveResist,
  applyPassiveStats,
  breaksOf,
  chanceBonus,
  critBonus,
  damageTakenByOf,
  damageTakenRateOf,
  evasionOf,
  describePassive,
  expRateOf,
  modifiedMpCost,
  modifiedPower,
  pericaRateOf,
  recruitRateOf,
  dropRateOf,
  skillModsOf,
  hitSpecOf,
  multiActionOf,
  resolveStatusResist,
  rollCount,
  scaleEquipmentEffect,
  stepResist,
  stepResistDetail,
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

  it("ステータス: % のプラスは足し算、マイナスはそれぞれ掛ける（プラスで打ち消せない）", () => {
    const hp = (rows: PassiveRow[]) => applyPassiveStats({ ...stats, hp: 1000 }, rows).hp;
    const pct = (value: number) => row({ stat: "hp", mode: "percent", value });
    // −90%（メタルボディ）と +50%（鎧）→ ×1.5 × 0.1 = 150（足し算なら 600）
    expect(hp([pct(-90), pct(50)])).toBe(150);
    // プラスどうしは足し算: +20% と +20% → ×1.4
    expect(hp([pct(20), pct(20)])).toBe(1400);
    // マイナスどうしは掛け算: −50% と −50% → ×0.25
    expect(hp([pct(-50), pct(-50)])).toBe(250);
    // 固定値は最後に足す
    expect(hp([pct(-90), row({ stat: "hp", mode: "fixed", value: 30 })])).toBe(130);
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
    // 仲間になりやすくなる: 重ねると掛け算
    expect(recruitRateOf([])).toBe(1);
    expect(recruitRateOf([row({ effect_type: "recruit_rate", value: 50 })])).toBe(1.5);
    expect(recruitRateOf([row({ effect_type: "recruit_rate", value: 50 }), row({ effect_type: "recruit_rate", value: 100 })])).toBe(3);
    expect(recruitRateOf([row({ effect_type: "recruit_rate", value: -200 })])).toBe(0);
    expect(dropRateOf([row({ effect_type: "drop_rate", value: 50 }), row({ effect_type: "drop_rate", value: 100 })])).toBe(3);
    expect(describePassive(row({ effect_type: "drop_rate", value: 50 }))).toContain("×1.5");
    expect(pericaRateOf([])).toBe(1);
  });
});

describe("状態異常の耐性の段階変化", () => {
  const step = (id: number | null, value: number) => row({ effect_type: "status_resist_step", status_effect_id: id, value });

  it("段階ぶん上下する（上限は無効、下限は弱点）", () => {
    expect(stepResist("normal", 2)).toBe("adapt");
    expect(stepResist("adapt", 3)).toBe("immune");
    expect(stepResist("normal", -1)).toBe("weak");
    expect(stepResist("normal", -5)).toBe("weak");
  });

  it("無効を超えたぶんは、下がる段階を打ち消す（無効+1 に −2 → 適応）", () => {
    const r = applyPassiveResist({ "1": "immune" }, [step(1, 1), step(1, -2)], "status_resist");
    expect(r["1"]).toBe("adapt");
    const r2 = applyPassiveResist({ "1": "adapt" }, [step(1, 3), step(1, -2)], "status_resist");
    expect(r2["1"]).toBe("immune"); // 適応 +3 = 無効+2、−2 で無効
  });

  it("指定の耐性を反映してから動かす。空ならすべての状態異常", () => {
    const r = applyPassiveResist(
      { "1": "weak" },
      [row({ effect_type: "status_resist", status_effect_id: 2, level: "resist" }), step(null, 1)],
      "status_resist",
      [1, 2, 3],
    );
    expect(r).toEqual({ "1": "normal", "2": "adapt", "3": "resist" });
  });

  it("反射は上げてもそのまま。無効の 1 つ上として数える（1 段階下げると無効）。属性の耐性には効かない", () => {
    expect(stepResistDetail("reflect", 2)).toEqual({ level: "reflect", over: 2 });
    expect(stepResist("reflect", -1)).toBe("immune");
    expect(stepResist("absorb", -1)).toBe("immune");
    expect(stepResist("reflect", -2)).toBe("adapt");
    // 反射+1 に −1 → 反射、−2 → 無効、−3 → 適応
    const r = resolveStatusResist({ "1": "reflect" }, [step(1, 1), step(1, -1)], [1]);
    expect(r["1"]).toEqual({ level: "reflect", over: 0 });
    expect(resolveStatusResist({ "1": "reflect" }, [step(1, 1), step(1, -2)])["1"].level).toBe("immune");
    expect(resolveStatusResist({ "1": "reflect" }, [step(1, 1), step(1, -3)])["1"].level).toBe("adapt");
    expect(resolveStatusResist({ "1": "immune" }, [step(1, 3)])["1"]).toEqual({ level: "immune", over: 3 });
    expect(applyPassiveResist({ "1": "normal" }, [step(1, 2)], "element_resist")["1"]).toBe("normal");
  });
});

describe("複数回行動・複数回ヒット", () => {
  it("回数: 最小回数のあと、確率で 1 回ずつ追加（失敗したら終わり）", () => {
    const seq = (xs: number[]) => () => xs.shift() ?? 0.99;
    expect(rollCount({ min: 1, max: 3, chance: 50 }, seq([0.1, 0.1]))).toBe(3);
    expect(rollCount({ min: 1, max: 3, chance: 50 }, seq([0.1, 0.9, 0.1]))).toBe(2);
    expect(rollCount({ min: 2, max: 4, chance: 50 }, seq([0.9]))).toBe(2);
    expect(rollCount(null, () => 0)).toBe(1);
  });

  it("複数あれば大きい方を使う", () => {
    const r = multiActionOf([
      row({ effect_type: "multi_action", min_count: 1, max_count: 2, value: 80 }),
      row({ effect_type: "multi_action", min_count: 2, max_count: 3, value: 30 }),
    ]);
    expect(r).toEqual({ min: 2, max: 3, chance: 80 });
    expect(multiActionOf([])).toBeNull();
  });

  it("複数回ヒットの対象（「戦う」は すべて・攻撃 のときだけ）", () => {
    const mods = skillModsOf([row({ effect_type: "multi_hit", min_count: 2, max_count: 4, value: 50, target_category: "attack" })]);
    expect(hitSpecOf(mods, { id: 0, element_id: null, category: "attack" })).toEqual({ min: 2, max: 4, chance: 50 });
    expect(hitSpecOf(mods, fire)).toEqual({ min: 2, max: 4, chance: 50 });
    expect(hitSpecOf(mods, heal)).toBeNull();
    const fireOnly = skillModsOf([row({ effect_type: "multi_hit", min_count: 2, max_count: 2, value: 0, target_element_id: 1 })]);
    expect(hitSpecOf(fireOnly, { id: 0, element_id: null, category: "attack" })).toBeNull();
  });
});

describe("弱くするパッシブ（マイナスの値）", () => {
  it("消費 MP が増え、威力が下がる", () => {
    const mods = skillModsOf([
      row({ effect_type: "skill_mp", mode: "percent", value: -50 }),
      row({ effect_type: "skill_mp", mode: "fixed", value: -2 }),
      row({ effect_type: "skill_power", value: -30 }),
    ]);
    expect(modifiedMpCost(mods, fire)).toBe(17); // 10 × 150% + 2
    expect(modifiedPower(mods, fire)).toBe(105); // 150 × 70%
    expect(modifiedPower(skillModsOf([row({ effect_type: "skill_power", value: -150 })]), fire)).toBe(0);
  });
  it("説明", () => {
    expect(describePassive(row({ effect_type: "skill_mp", mode: "percent", value: -50 }))).toBe("すべての特技の消費 MP 50% 増");
    expect(describePassive(row({ effect_type: "skill_mp", mode: "fixed", value: -2 }))).toBe("すべての特技の消費 MP +2");
    expect(describePassive(row({ effect_type: "skill_power", value: -30 }))).toBe("すべての特技の威力 -30%");
  });
});

describe("「戦う」（通常攻撃）を対象にする", () => {
  const fight = { id: 0, element_id: null, category: "attack", power: 100 };
  it("威力の変化: 対象を「戦う」にしたときだけ効く（すべて・攻撃では効かない）", () => {
    expect(modifiedPower(skillModsOf([row({ effect_type: "skill_power", value: 50, target_category: "fight" })]), fight)).toBe(150);
    expect(modifiedPower(skillModsOf([row({ effect_type: "skill_power", value: 50, target_category: "fight" })]), fire)).toBe(150); // ひのこの威力 150 のまま
    expect(modifiedPower(skillModsOf([row({ effect_type: "skill_power", value: 50 })]), fight)).toBe(100);
    expect(describePassive(row({ effect_type: "skill_power", value: -20, target_category: "fight" }))).toBe("「戦う」（通常攻撃）の威力 -20%");
  });
  it("複数回ヒット: 対象を「戦う」にすると「戦う」だけ", () => {
    const mods = skillModsOf([row({ effect_type: "multi_hit", min_count: 2, max_count: 2, value: 0, target_category: "fight" })]);
    expect(hitSpecOf(mods, fight)).toEqual({ min: 2, max: 2, chance: 0 });
    expect(hitSpecOf(mods, fire)).toBeNull();
  });
});

describe("装備の強化値", () => {
  it("数値の効果だけ、強化値 1 ごとに growth % 伸びる", () => {
    expect(scaleEquipmentEffect(row({ effect_type: "stat", stat: "atk", mode: "fixed", value: 10 }), 3, 10).value).toBe(13);
    expect(scaleEquipmentEffect(row({ effect_type: "skill_power", value: 20 }), 10, 5).value).toBe(30);
    expect(scaleEquipmentEffect(row({ effect_type: "status_resist_step", value: 1 }), 5, 10).value).toBe(1);
    // マイナス（デメリット）は伸ばさない
    expect(scaleEquipmentEffect(row({ effect_type: "stat", stat: "spd", value: -10 }), 10, 10).value).toBe(-10);
    expect(scaleEquipmentEffect(row({ effect_type: "skill_mp", mode: "fixed", value: -2 }), 10, 10).value).toBe(-2);
    expect(scaleEquipmentEffect(row({ effect_type: "stat", stat: "atk", value: 10 }), 0, 10).value).toBe(10);
  });
});

describe("被ダメージ減少", () => {
  it("掛け算で重ね、マイナスは受けるダメージが増える", () => {
    expect(damageTakenRateOf([])).toBe(1);
    expect(damageTakenRateOf([row({ effect_type: "damage_taken", value: 30 }), row({ effect_type: "damage_taken", value: 30 })])).toBe(0.49);
    expect(damageTakenRateOf([row({ effect_type: "damage_taken", value: -20 })])).toBe(1.2);
    expect(damageTakenRateOf([row({ effect_type: "damage_taken", value: 150 })])).toBe(0);
  });
  it("属性・タイプを指定したものは、いつもの倍率に入れず、受けた攻撃で決まる別の一覧にする", () => {
    const list = [
      row({ effect_type: "damage_taken", value: 30 }),
      row({ effect_type: "damage_taken", value: 50, element_id: 1 }),
      row({ effect_type: "damage_taken", value: -20, skill_type_id: 3 }),
    ];
    expect(damageTakenRateOf(list)).toBe(0.7);
    expect(damageTakenByOf(list)).toEqual([
      { elementId: 1, typeId: null, rate: 0.5 },
      { elementId: null, typeId: 3, rate: 1.2 },
    ]);
    expect(describePassive({ ...list[1], skill_id: 0 }, { elements: { "1": "炎" } })).toBe("炎属性の攻撃で受けるダメージ 50% 減");
  });
});

describe("回避率・会心率の効果", () => {
  it("回避率は掛け算で重ねる。会心率は対象を選べ、すべて・攻撃なら「戦う」にも効く", () => {
    // 1 − 0.8 × 0.8 = 36%
    expect(evasionOf([row({ effect_type: "evasion", value: 20 }), row({ effect_type: "evasion", value: 20 })])).toBe(36);
    // 1 − 0.5 × 0.5 × 0.5 = 87.5%（足し算なら 150%）
    expect(evasionOf([50, 50, 50].map((value) => row({ effect_type: "evasion", value })))).toBe(87.5);
    expect(evasionOf([row({ effect_type: "evasion", value: 10 })])).toBe(10);
    // マイナス（当たりやすくなる）: 1 − 0.8 × 1.1 = 12%
    expect(evasionOf([row({ effect_type: "evasion", value: 20 }), row({ effect_type: "evasion", value: -10 })])).toBe(12);
    expect(evasionOf([])).toBe(0);
    const all = skillModsOf([row({ effect_type: "crit_rate", value: 20 })]);
    expect(critBonus(all, { id: 0, element_id: null, category: "attack" })).toBe(20);
    expect(critBonus(all, fire)).toBe(20);
    const fireOnly = skillModsOf([row({ effect_type: "crit_rate", value: 20, target_element_id: 1 })]);
    expect(critBonus(fireOnly, { id: 0, element_id: null, category: "attack" })).toBe(0);
    expect(describePassive(row({ effect_type: "crit_rate", value: 20 }))).toBe("すべての特技と「戦う」の会心率 +20%");
    expect(describePassive(row({ effect_type: "evasion", value: 10 }))).toBe("攻撃の回避率 +10%");
  });

  it("特技のタイプを対象にできる（「戦う」はタイプなしなので含まない）", () => {
    const mods = skillModsOf([row({ effect_type: "skill_power", value: 30, skill_type_id: 2 }), row({ effect_type: "skill_mp", mode: "fixed", value: 2, skill_type_id: 2 })]);
    const punch = { ...fire, element_id: null, typeId: 2 };
    expect(modifiedPower(mods, punch)).toBe(Math.round(150 * 1.3));
    expect(modifiedPower(mods, { ...punch, typeId: 1 })).toBe(150);
    expect(modifiedPower(mods, fire)).toBe(150);
    expect(modifiedMpCost(mods, punch)).toBe(8);
    expect(modifiedPower(mods, { id: 0, element_id: null, category: "attack", power: 100 })).toBe(100);
    expect(describePassive(row({ effect_type: "skill_power", value: 30, skill_type_id: 2 }), { skillTypes: { 2: "打撃" } })).toBe("打撃タイプの特技の威力 +30%");
  });

  it("命中率: 対象を選べ、すべて・攻撃なら「戦う」にも効く", () => {
    const all = skillModsOf([row({ effect_type: "accuracy", value: 15 }), row({ effect_type: "accuracy", value: -5, target_element_id: 1 })]);
    expect(accuracyBonus(all, { id: 0, element_id: null, category: "attack" })).toBe(15);
    expect(accuracyBonus(all, fire)).toBe(10);
    expect(describePassive(row({ effect_type: "accuracy", value: 15 }))).toBe("すべての特技と「戦う」の命中率 +15%");
  });
});

describe("特技のタイプへの耐性（パッシブ・装備）", () => {
  it("指定した耐性にする（一番強いもの）。説明", () => {
    const r = applyPassiveResist(
      { "1": "weak" },
      [row({ effect_type: "type_resist", skill_type_id: 1, level: "resist" }), row({ effect_type: "type_resist", skill_type_id: 1, level: "adapt" })],
      "type_resist",
    );
    expect(r).toEqual({ "1": "adapt" });
    expect(describePassive(row({ effect_type: "type_resist", skill_type_id: 1, level: "resist" }), { skillTypes: { 1: "打撃" }, levels: { resist: "耐性" } })).toBe("打撃タイプに「耐性」");
  });
});

describe("耐性の指定: 対象が空ならすべて", () => {
  it("属性・状態異常・タイプのすべてを指定にできる。個別の指定と重なったら強いほう", () => {
    const el = applyPassiveResist(
      { "1": "weak", "2": "normal", "3": "reflect" },
      [row({ effect_type: "element_resist", element_id: null, level: "resist" }), row({ effect_type: "element_resist", element_id: 2, level: "immune" })],
      "element_resist",
      [1, 2, 3],
    );
    expect(el).toEqual({ "1": "resist", "2": "immune", "3": "resist" });
    const st = applyPassiveResist({}, [row({ effect_type: "status_resist", status_effect_id: null, level: "immune" })], "status_resist", [10, 11]);
    expect(st).toEqual({ "10": "immune", "11": "immune" });
    // すべてを指定してから段階を足す
    const ty = applyPassiveResist(
      {},
      [row({ effect_type: "type_resist", skill_type_id: null, level: "resist" }), row({ effect_type: "type_resist_step", skill_type_id: 1, value: 1 })],
      "type_resist",
      [1, 2],
    );
    expect(ty).toEqual({ "1": "adapt", "2": "resist" });
    expect(describePassive(row({ effect_type: "element_resist", element_id: null, level: "resist" }))).toContain("すべての属性");
  });
});

describe("属性・特技のタイプへの耐性（段階）", () => {
  it("属性: 指定を反映してから段階を足す。空ならすべての属性", () => {
    const r = applyPassiveResist(
      { "1": "normal", "2": "weak", "3": "reflect" },
      [
        row({ effect_type: "element_resist", element_id: 1, level: "resist" }),
        row({ effect_type: "element_resist_step", element_id: 1, value: 1 }),
        row({ effect_type: "element_resist_step", element_id: null, value: -1 }),
      ],
      "element_resist",
      [1, 2, 3],
    );
    // 1: 耐性 → +1 −1 = 耐性 / 2: 弱点 −1 → 弱点（下限）/ 3: 反射（無効の 1 つ上）−1 → 無効
    expect(r).toEqual({ "1": "resist", "2": "weak", "3": "immune" });
  });

  it("タイプ: 無効を超えたぶんは下がる段階を打ち消す。説明", () => {
    const r = applyPassiveResist(
      { "1": "adapt" },
      [row({ effect_type: "type_resist_step", skill_type_id: 1, value: 3 }), row({ effect_type: "type_resist_step", skill_type_id: null, value: -1 })],
      "type_resist",
      [1, 2],
    );
    // 1: 適応 +3 −1 = +2 → 無効（超えたぶんで打ち消す）/ 2: 普通 −1 → 弱点
    expect(r).toEqual({ "1": "immune", "2": "weak" });
    expect(describePassive(row({ effect_type: "type_resist_step", skill_type_id: 1, value: -2 }), { skillTypes: { 1: "打撃" } })).toBe("打撃タイプへの耐性 -2段階");
    expect(describePassive(row({ effect_type: "element_resist_step", element_id: null, value: 1 }))).toBe("すべての属性への耐性 +1段階");
  });

  it("ほかの種類の段階は効かない", () => {
    expect(applyPassiveResist({ "1": "normal" }, [row({ effect_type: "status_resist_step", status_effect_id: 1, value: 2 })], "element_resist", [1])).toEqual({ "1": "normal" });
  });
});

describe("状態異常の相手へのダメージ（status_damage）", () => {
  it("かかっている状態異常の % を足し合わせ、対象を絞れる", async () => {
    const { statusDamageRate } = await import("./passives");
    const mods = skillModsOf([
      row({ effect_type: "status_damage", status_effect_id: 30, value: 50 }),
      row({ effect_type: "status_damage", status_effect_id: 31, value: 30 }),
      row({ effect_type: "status_damage", status_effect_id: 30, value: 20, target_category: "heal" }),
    ]);
    const fire = { id: 1, element_id: 1, category: "attack" };
    expect(statusDamageRate(mods, fire, {})).toBe(1);
    expect(statusDamageRate(mods, fire, { "30": {}, "31": {} })).toBe(1.8);
    expect(statusDamageRate(mods, { id: 0, element_id: null, category: "attack" }, { "30": {} })).toBe(1.5);
    expect(describePassive(row({ effect_type: "status_damage", status_effect_id: 30, value: 50 }), { statusEffects: { "30": "眠り" } })).toBe(
      "眠りの相手へのすべての特技と「戦う」のダメージ +50%",
    );
  });
});

describe("攻撃で状態異常・反撃で状態異常", () => {
  it("statusTriggersOf と説明", async () => {
    const { statusTriggersOf } = await import("./passives");
    const rows = [
      row({ effect_type: "attack_status", status_effect_id: 40, value: 30, skill_type_id: 1 }),
      row({ effect_type: "counter_status", status_effect_id: 40, value: 150, skill_type_id: null }),
    ];
    expect(statusTriggersOf(rows)).toEqual([
      { when: "attack", statusId: 40, chance: 30, typeId: 1 },
      { when: "counter", statusId: 40, chance: 100, typeId: null },
    ]);
    const names = { statusEffects: { "40": "毒" }, skillTypes: { "1": "打撃" } };
    expect(describePassive(rows[0], names)).toBe("打撃タイプの特技が当たった相手に 30% で毒");
    expect(describePassive({ ...rows[1], value: 20 }, names)).toBe("攻撃（「戦う」も含む）で攻撃してきた相手に 20% で毒");
  });
});

describe("○○ブレイク", () => {
  it("段階（整数）で集め、空の対象はすべて。0 以下は無視", () => {
    expect(
      breaksOf([
        row({ effect_type: "element_break", element_id: 1, value: 2 }),
        row({ effect_type: "status_break", status_effect_id: null, value: 1.7 }),
        row({ effect_type: "type_break", skill_type_id: 3, value: 1 }),
        row({ effect_type: "element_break", element_id: 2, value: 0 }),
      ]),
    ).toEqual([
      { kind: "element", id: 1, stages: 2 },
      { kind: "status", id: null, stages: 1 },
      { kind: "type", id: 3, stages: 1 },
    ]);
  });
  it("説明", () => {
    expect(describePassive(row({ effect_type: "element_break", element_id: 1, value: 2 }), { elements: { "1": "炎" } })).toContain("炎属性ブレイク");
    expect(describePassive(row({ effect_type: "type_break", value: 1 }), {})).toContain("すべてのタイプブレイク");
  });
});
